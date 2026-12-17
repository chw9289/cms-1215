'use strict';
// Re-sends every local Claude Code session whose log was modified in the last N days.
//   node backfill.js [--days 30] [--dry-run]
// Safe to repeat: a report replaces what the CMS stored for that session.

const fs = require('fs');
const path = require('path');
const lib = require('./lib');

function parseArgs(argv) {
  const opts = { days: 30, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--days') opts.days = Number(argv[++i]);
    else if (a.startsWith('--days=')) opts.days = Number(a.slice(7));
    else if (a === '--help' || a === '-h') opts.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  if (!Number.isFinite(opts.days) || opts.days <= 0) throw new Error('--days must be a positive number');
  return opts;
}

/** Every <projectsDir>/<project>/<sessionId>.jsonl modified within `days`, oldest first. */
function findSessions(projectsDir, days, now = Date.now()) {
  const cutoff = now - days * 24 * 60 * 60 * 1000;
  const found = [];
  let dirs = [];
  try {
    dirs = fs.readdirSync(projectsDir, { withFileTypes: true }).filter((d) => d.isDirectory());
  } catch {
    return found;
  }
  for (const d of dirs) {
    const dir = path.join(projectsDir, d.name);
    let files = [];
    try {
      files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl'));
    } catch {
      continue;
    }
    for (const f of files) {
      const full = path.join(dir, f);
      try {
        const st = fs.statSync(full);
        if (st.isFile() && st.mtimeMs >= cutoff) {
          found.push({ sessionId: path.basename(f, '.jsonl'), transcriptPath: full, mtimeMs: st.mtimeMs });
        }
      } catch {
        // vanished
      }
    }
  }
  return found.sort((a, b) => a.mtimeMs - b.mtimeMs);
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
  if (opts.help) {
    console.log('Usage: node backfill.js [--days 30] [--dry-run]');
    return;
  }
  const apiUrl = process.env.CMS_API_URL;
  const apiKey = process.env.CMS_API_KEY;
  if (!opts.dryRun && (!apiUrl || !apiKey)) {
    console.error('CMS_API_URL and CMS_API_KEY must be set (see tools/token-report/README.md).');
    process.exit(2);
  }

  const projectsDir = path.join(lib.claudeDir(), 'projects');
  const sessions = findSessions(projectsDir, opts.days);
  const totals = {};
  for (const s of sessions) {
    let outcome;
    let status = '';
    if (opts.dryRun) {
      const report = lib.buildReport(s.sessionId, s.transcriptPath, null);
      outcome = report.usage.length === 0 ? 'empty' : 'dry-run';
      if (report.usage.length > 0) console.log(JSON.stringify(report));
      else console.log(`${s.sessionId}\tempty`);
    } else {
      const r = await lib.processSession(apiUrl, apiKey, { sessionId: s.sessionId, transcriptPath: s.transcriptPath });
      outcome = r.outcome;
      status = r.status ?? (r.error ? r.error.message : '');
      console.log(`${s.sessionId}\t${outcome}${status !== '' ? `\t${status}` : ''}`);
    }
    totals[outcome] = (totals[outcome] || 0) + 1;
  }
  const parts = Object.entries(totals).map(([k, v]) => `${k} ${v}`);
  console.log(`Total: ${sessions.length} session(s)${parts.length ? ` (${parts.join(', ')})` : ''}`);
}

module.exports = { parseArgs, findSessions };

if (require.main === module) main();
