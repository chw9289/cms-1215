'use strict';
// Pure-ish helpers for the Claude Code token-report hook.
// Built-ins only: no npm dependencies.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000; // UTC+8, no daylight saving
const ERROR_BODY_MAX = 500;
const REQUEST_TIMEOUT_MS = 15000;
const MAIN_AGENT = 'main';
const UNKNOWN_AGENT = 'unknown';
const AGENT_TYPE_MAX = 100;
// What PUT /api/token-usage-reports accepts (TokenUsageReportsController): one bad entry rejects the whole report.
const MAX_ENTRIES = 100;
const MAX_AGE_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

// ---------- reading the logs ----------

/** UTC ISO timestamp -> 'yyyy-MM-dd' in Taipei time, or null if unparseable. */
function taipeiDate(timestamp) {
  const ms = Date.parse(timestamp);
  if (Number.isNaN(ms)) return null;
  return new Date(ms + TAIPEI_OFFSET_MS).toISOString().slice(0, 10);
}

function count(n) {
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

/** Fresh accumulator shared across the main transcript and its subagent logs. */
function newState() {
  return { seen: new Set(), buckets: new Map(), cwd: null };
}

/**
 * Adds every counted response in `lines` (strings) to `state`, under `agentType`. Bad lines are ignored.
 * A response already counted (same message.id, in any file of the session) is not counted again.
 */
function addLines(state, lines, agentType = MAIN_AGENT) {
  for (const line of lines) {
    if (!line || !line.trim()) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (!entry || typeof entry !== 'object') continue;
    if (!state.cwd && typeof entry.cwd === 'string' && entry.cwd) state.cwd = entry.cwd;
    if (entry.type !== 'assistant') continue;
    const msg = entry.message;
    if (!msg || typeof msg !== 'object') continue;
    const usage = msg.usage;
    if (!usage || typeof usage !== 'object') continue;
    const model = msg.model;
    if (typeof model !== 'string' || !model || model === '<synthetic>') continue;
    const date = taipeiDate(entry.timestamp);
    if (!date) continue;

    // Each response is written 2-3 times with identical usage: count it once.
    if (msg.id) {
      if (state.seen.has(msg.id)) continue;
      state.seen.add(msg.id);
    }

    const modelName = usage.speed === 'fast' ? `${model}-fast` : model;
    let write5m;
    let write1h;
    const cc = usage.cache_creation;
    if (cc && typeof cc === 'object') {
      write5m = count(cc.ephemeral_5m_input_tokens);
      write1h = count(cc.ephemeral_1h_input_tokens);
    } else {
      // No breakdown: treat every cache write as the 5-minute kind.
      write5m = count(usage.cache_creation_input_tokens);
      write1h = 0;
    }

    const key = `${date}\u0000${modelName}\u0000${agentType}`;
    let b = state.buckets.get(key);
    if (!b) {
      b = {
        usageDate: date,
        model: modelName,
        agentType,
        inputTokens: 0,
        cacheWrite5mTokens: 0,
        cacheWrite1hTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
      };
      state.buckets.set(key, b);
    }
    b.inputTokens += count(usage.input_tokens);
    b.cacheWrite5mTokens += write5m;
    b.cacheWrite1hTokens += write1h;
    b.cacheReadTokens += count(usage.cache_read_input_tokens);
    b.outputTokens += count(usage.output_tokens);
  }
  return state;
}

function compareAgentTypes(a, b) {
  if (a === b) return 0;
  if (a === MAIN_AGENT) return -1;
  if (b === MAIN_AGENT) return 1;
  return a < b ? -1 : 1;
}

function compareBuckets(a, b) {
  if (a.usageDate !== b.usageDate) return a.usageDate < b.usageDate ? -1 : 1;
  if (a.model !== b.model) return a.model < b.model ? -1 : 1;
  return compareAgentTypes(a.agentType, b.agentType);
}

/** Buckets from a state, all-zero ones dropped, sorted by date, model, then agent type (main first). */
function bucketsOf(state) {
  return [...state.buckets.values()]
    .filter(
      (b) =>
        b.inputTokens + b.cacheWrite5mTokens + b.cacheWrite1hTokens + b.cacheReadTokens + b.outputTokens > 0,
    )
    .sort(compareBuckets);
}

/** Pure: lines of one or more logs -> buckets, all under `agentType` (default main). */
function parseTranscriptLines(lines, agentType = MAIN_AGENT) {
  return bucketsOf(addLines(newState(), lines, agentType));
}

/**
 * Agent type of a log file. A subagent log (`subagents/agent-<id>.jsonl`) takes `agentType` from its sibling
 * `agent-<id>.meta.json`, or 'unknown' when that file is missing, unreadable or has none. Any other file is 'main'.
 */
function agentTypeFor(file) {
  const name = path.basename(file);
  if (path.basename(path.dirname(file)) !== 'subagents' || !name.startsWith('agent-') || !name.endsWith('.jsonl')) {
    return MAIN_AGENT;
  }
  const metaPath = path.join(path.dirname(file), `${name.slice(0, -'.jsonl'.length)}.meta.json`);
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    const type = meta && typeof meta.agentType === 'string' ? meta.agentType.trim() : '';
    if (type) return type.slice(0, AGENT_TYPE_MAX);
  } catch {
    // missing or unparsable meta file
  }
  return UNKNOWN_AGENT;
}

function readLines(file) {
  try {
    return fs.readFileSync(file, 'utf8').split(/\r?\n/);
  } catch {
    return [];
  }
}

/** Reads the given log files (missing ones skipped), deduping by message.id across all of them. */
function summarizeFiles(files) {
  const state = newState();
  for (const f of files) addLines(state, readLines(f), agentTypeFor(f));
  return { buckets: bucketsOf(state), cwd: state.cwd };
}

function summarize(files) {
  return summarizeFiles(files).buckets;
}

/** The main transcript plus `<dir>/<sessionId>/subagents/agent-*.jsonl`. */
function sessionFiles(transcriptPath) {
  const files = [transcriptPath];
  const sessionDir = path.join(path.dirname(transcriptPath), path.basename(transcriptPath, '.jsonl'));
  const subDir = path.join(sessionDir, 'subagents');
  let names = [];
  try {
    names = fs.readdirSync(subDir);
  } catch {
    // no subagents
  }
  for (const n of names.sort()) {
    if (n.startsWith('agent-') && n.endsWith('.jsonl')) files.push(path.join(subDir, n));
  }
  return files;
}

// ---------- project ----------

/** git remote URL -> 'owner/repo' (or the full path after the host for nested groups). */
function normalizeRemote(url) {
  if (typeof url !== 'string') return null;
  let s = url.trim();
  if (!s) return null;
  s = s.replace(/[\\/]+$/, '');
  s = s.replace(/\.git$/i, '');
  s = s.replace(/[\\/]+$/, '');
  let p;
  const proto = /^[a-z][a-z0-9+.-]*:\/\/[^/]*\/(.*)$/i.exec(s);
  if (proto) {
    p = proto[1]; // https://host/owner/repo, ssh://git@host:22/owner/repo
  } else {
    const scp = /^(?:[^@/]+@)?[^:/]+:(.*)$/.exec(s);
    p = scp ? scp[1] : s; // git@host:owner/repo
  }
  p = p.replace(/^\/+/, '').replace(/\/+$/, '');
  return p || null;
}

function projectFor(cwd) {
  if (!cwd) return 'unknown';
  try {
    const url = execFileSync('git', ['-C', cwd, 'remote', 'get-url', 'origin'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000,
      windowsHide: true,
    });
    const name = normalizeRemote(url);
    if (name) return name;
  } catch {
    // not a git repo, no origin, or git missing
  }
  return path.basename(path.resolve(cwd)) || 'unknown';
}

// ---------- report ----------

/** -> { sessionId, project, usage } ; usage is [] when nothing to send. */
function buildReport(sessionId, transcriptPath, cwd) {
  const { buckets, cwd: logCwd } = summarizeFiles(sessionFiles(transcriptPath));
  const project = projectFor(cwd || logCwd);
  return { sessionId, project, usage: buckets };
}

/**
 * PUT the report. Resolves { status, body } for any HTTP response;
 * rejects on network errors / timeouts.
 */
async function sendReport(apiUrl, apiKey, sessionId, body) {
  const url = `${apiUrl.replace(/\/+$/, '')}/api/token-usage-reports/${encodeURIComponent(sessionId)}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Api-Key': apiKey },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  let text = '';
  try {
    text = await res.text();
  } catch {
    // ignore
  }
  return { status: res.status, body: text };
}

// ---------- pending queue / errors.log ----------

function claudeDir() {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
}

function reportHome() {
  return process.env.TOKEN_REPORT_HOME || path.join(claudeDir(), 'token-report');
}

function pendingPath() {
  return path.join(reportHome(), 'pending.json');
}

function errorsPath() {
  return path.join(reportHome(), 'errors.log');
}

function readPending() {
  try {
    const data = JSON.parse(fs.readFileSync(pendingPath(), 'utf8'));
    return Array.isArray(data) ? data.filter((e) => e && typeof e.sessionId === 'string') : [];
  } catch {
    return [];
  }
}

function writePending(entries) {
  fs.mkdirSync(reportHome(), { recursive: true });
  const tmp = `${pendingPath()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(entries, null, 2));
  fs.renameSync(tmp, pendingPath());
}

/** Adds or replaces the entry for entry.sessionId (no duplicates). */
function addPending(entries, entry) {
  return [...entries.filter((e) => e.sessionId !== entry.sessionId), entry];
}

function appendError(sessionId, status, body) {
  fs.mkdirSync(reportHome(), { recursive: true });
  let text = String(body ?? '').replace(/\s+/g, ' ').trim();
  if (text.length > ERROR_BODY_MAX) text = `${text.slice(0, ERROR_BODY_MAX)}...`;
  fs.appendFileSync(errorsPath(), `${new Date().toISOString()}\t${sessionId}\t${status}\t${text}\n`);
}

/** 'yyyy-MM-dd' plus `days` (may be negative). */
function addDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Pure: the buckets the API will accept, so one long session never gets its whole report refused. Leaves out buckets
 * dated more than 90 days before `today` (Taipei 'yyyy-MM-dd'), then keeps the most recent 100. Since a report
 * replaces the session's stored rows, what is left out is lost; `dropped` counts it so the caller can log it.
 * -> { usage (same order as given), dropped }
 */
function fitToApi(usage, today) {
  const earliest = addDays(today, -MAX_AGE_DAYS);
  const recent = usage.filter((b) => b.usageDate >= earliest);
  const kept = new Set(
    recent
      .map((b, i) => ({ b, i }))
      .sort((x, y) => (x.b.usageDate === y.b.usageDate ? x.i - y.i : x.b.usageDate > y.b.usageDate ? -1 : 1))
      .slice(0, MAX_ENTRIES)
      .map((x) => x.b),
  );
  const fitted = usage.filter((b) => kept.has(b));
  return { usage: fitted, dropped: usage.length - fitted.length };
}

/** Today in Taipei, 'yyyy-MM-dd'. TOKEN_REPORT_TODAY overrides it, so tests do not depend on the calendar. */
function taipeiToday() {
  return process.env.TOKEN_REPORT_TODAY || taipeiDate(new Date().toISOString());
}

/**
 * Builds and sends one session.
 * -> 'sent' | 'empty' | 'rejected' (4xx, logged) | 'failed' (network / 5xx / other, retry later)
 */
async function processSession(apiUrl, apiKey, { sessionId, transcriptPath, cwd }) {
  const report = buildReport(sessionId, transcriptPath, cwd);
  const { usage, dropped } = fitToApi(report.usage, taipeiToday());
  if (usage.length === 0) return { outcome: 'empty', status: null, report };
  if (dropped > 0) {
    appendError(sessionId, 'trimmed', `${dropped} of ${report.usage.length} usage entries left out: older than `
      + `${MAX_AGE_DAYS} days or past the ${MAX_ENTRIES}-entry limit of one report; the rest are sent`);
  }
  try {
    const res = await sendReport(apiUrl, apiKey, sessionId, { project: report.project, usage });
    if (res.status >= 200 && res.status < 300) return { outcome: 'sent', status: res.status, report };
    if (res.status >= 400 && res.status < 500) {
      appendError(sessionId, res.status, res.body);
      return { outcome: 'rejected', status: res.status, report };
    }
    return { outcome: 'failed', status: res.status, report };
  } catch (err) {
    return { outcome: 'failed', status: null, error: err, report };
  }
}

module.exports = {
  taipeiDate,
  parseTranscriptLines,
  agentTypeFor,
  summarize,
  sessionFiles,
  normalizeRemote,
  projectFor,
  buildReport,
  fitToApi,
  sendReport,
  claudeDir,
  reportHome,
  pendingPath,
  errorsPath,
  readPending,
  writePending,
  addPending,
  appendError,
  processSession,
};
