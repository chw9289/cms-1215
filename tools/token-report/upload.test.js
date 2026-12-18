'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const lib = require('./lib');
const { run } = require('./upload');

const FIXTURES = path.join(__dirname, 'fixtures', 'project-a');
const SESS1 = path.join(FIXTURES, 'sess-1.jsonl');
const EMPTY = path.join(FIXTURES, 'empty-session.jsonl');
// The fixtures are dated 2026-12-16/17: pin today so they stay inside the API's 90-day window whenever tests run.
const TODAY = '2026-12-18';
const KEY = 'cms_test-key';

/** Local stub API. `respond(req)` returns { status, body }. */
async function stubServer(t, respond) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const entry = { method: req.method, url: req.url, headers: req.headers, body };
      requests.push(entry);
      const { status, body: out = '' } = respond(entry);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(out);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  return { url: `http://127.0.0.1:${server.address().port}`, requests };
}

function tempHome(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-home-'));
  process.env.TOKEN_REPORT_HOME = dir;
  process.env.TOKEN_REPORT_TODAY = TODAY;
  t.after(() => {
    delete process.env.TOKEN_REPORT_HOME;
    delete process.env.TOKEN_REPORT_TODAY;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

const readPending = (home) => JSON.parse(fs.readFileSync(path.join(home, 'pending.json'), 'utf8'));

test('204: sends PUT with X-Api-Key, encoded session id and {project, usage}', async (t) => {
  const home = tempHome(t);
  const api = await stubServer(t, () => ({ status: 204 }));
  const results = await run({ apiUrl: `${api.url}/`, apiKey: KEY, sessionId: 'sess 1/x', transcriptPath: SESS1, cwd: 'C:/no/such/project-a' });

  assert.equal(results[0].outcome, 'sent');
  assert.equal(api.requests.length, 1);
  const req = api.requests[0];
  assert.equal(req.method, 'PUT');
  assert.equal(req.url, '/api/token-usage-reports/sess%201%2Fx');
  assert.equal(req.headers['x-api-key'], KEY);
  assert.match(req.headers['content-type'], /application\/json/);
  const body = JSON.parse(req.body);
  assert.deepEqual(Object.keys(body).sort(), ['project', 'usage']);
  assert.equal(body.project, 'project-a');
  assert.equal(body.usage.length, 5);
  assert.deepEqual(Object.keys(body.usage[0]).sort(), [
    'agentType',
    'cacheReadTokens',
    'cacheWrite1hTokens',
    'cacheWrite5mTokens',
    'inputTokens',
    'model',
    'outputTokens',
    'usageDate',
  ]);
  assert.equal(fs.existsSync(path.join(home, 'pending.json')), false);
  assert.equal(fs.existsSync(path.join(home, 'errors.log')), false);
});

test('500: queued in pending.json once, no duplicates on repeat', async (t) => {
  const home = tempHome(t);
  const api = await stubServer(t, () => ({ status: 500, body: 'boom' }));
  const args = { apiUrl: api.url, apiKey: KEY, sessionId: 'sess-1', transcriptPath: SESS1, cwd: 'C:/x/project-a' };
  assert.equal((await run(args))[0].outcome, 'failed');
  await run(args);
  assert.deepEqual(readPending(home), [{ sessionId: 'sess-1', transcriptPath: SESS1, cwd: 'C:/x/project-a' }]);
  assert.equal(fs.existsSync(path.join(home, 'errors.log')), false);
});

test('network error: queued', async (t) => {
  const home = tempHome(t);
  const api = await stubServer(t, () => ({ status: 204 }));
  const deadUrl = api.url.replace(/:\d+$/, ':1');
  assert.equal((await run({ apiUrl: deadUrl, apiKey: KEY, sessionId: 'sess-1', transcriptPath: SESS1 }))[0].outcome, 'failed');
  assert.equal(readPending(home)[0].sessionId, 'sess-1');
});

test('400: written to errors.log and not queued', async (t) => {
  const home = tempHome(t);
  const longBody = JSON.stringify({ errors: { model: ['模型 x 於 2026-12-17 沒有設定價格'] }, pad: 'p'.repeat(2000) });
  const api = await stubServer(t, () => ({ status: 400, body: longBody }));
  const results = await run({ apiUrl: api.url, apiKey: KEY, sessionId: 'sess-1', transcriptPath: SESS1 });
  assert.equal(results[0].outcome, 'rejected');
  const log = fs.readFileSync(path.join(home, 'errors.log'), 'utf8');
  const fields = log.trim().split('\t');
  assert.equal(fields.length, 4);
  assert.ok(!Number.isNaN(Date.parse(fields[0])));
  assert.equal(fields[1], 'sess-1');
  assert.equal(fields[2], '400');
  assert.match(fields[3], /沒有設定價格/);
  assert.ok(fields[3].length < 600, 'body truncated');
  assert.equal(fs.existsSync(path.join(home, 'pending.json')), false);
});

test('pending entries are retried first and removed on success or 4xx', async (t) => {
  const home = tempHome(t);
  lib.writePending([
    { sessionId: 'old-ok', transcriptPath: SESS1, cwd: null },
    { sessionId: 'old-bad', transcriptPath: SESS1, cwd: null },
    { sessionId: 'old-down', transcriptPath: SESS1, cwd: null },
    { sessionId: 'old-gone', transcriptPath: path.join(FIXTURES, 'deleted.jsonl'), cwd: null },
  ]);
  const status = { 'old-ok': 204, 'old-bad': 401, 'old-down': 503, 'sess-1': 204 };
  const api = await stubServer(t, (req) => ({ status: status[decodeURIComponent(req.url.split('/').pop())] }));
  const results = await run({ apiUrl: api.url, apiKey: KEY, sessionId: 'sess-1', transcriptPath: SESS1 });

  assert.deepEqual(
    api.requests.map((r) => r.url.split('/').pop()),
    ['old-ok', 'old-bad', 'old-down', 'sess-1'],
  );
  assert.deepEqual(
    results.map((r) => [r.sessionId, r.outcome]),
    [
      ['old-ok', 'sent'],
      ['old-bad', 'rejected'],
      ['old-down', 'failed'],
      ['old-gone', 'empty'],
      ['sess-1', 'sent'],
    ],
  );
  assert.deepEqual(readPending(home).map((e) => e.sessionId), ['old-down']);
  assert.match(fs.readFileSync(path.join(home, 'errors.log'), 'utf8'), /old-bad\t401/);
});

test('current session already pending is sent once and removed on success', async (t) => {
  const home = tempHome(t);
  lib.writePending([{ sessionId: 'sess-1', transcriptPath: SESS1, cwd: null }]);
  const api = await stubServer(t, () => ({ status: 204 }));
  await run({ apiUrl: api.url, apiKey: KEY, sessionId: 'sess-1', transcriptPath: SESS1 });
  assert.equal(api.requests.length, 1);
  assert.deepEqual(readPending(home), []);
});

test('a session with no buckets is not sent', async (t) => {
  tempHome(t);
  const api = await stubServer(t, () => ({ status: 204 }));
  const results = await run({ apiUrl: api.url, apiKey: KEY, sessionId: 'empty-session', transcriptPath: EMPTY });
  assert.equal(results[0].outcome, 'empty');
  assert.equal(api.requests.length, 0);
});

// ---------- hook.js ----------

function runHook(env, stdin) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [path.join(__dirname, 'hook.js')], {
      env,
      stdio: ['pipe', 'ignore', 'ignore'],
    });
    child.on('exit', (code) => resolve({ code, ms: Date.now() - started }));
    child.stdin.end(stdin);
  });
}

function baseEnv(home) {
  const env = { ...process.env, TOKEN_REPORT_HOME: home, TOKEN_REPORT_TODAY: TODAY };
  delete env.CMS_API_URL;
  delete env.CMS_API_KEY;
  return env;
}

const hookInput = JSON.stringify({
  session_id: 'sess-1',
  transcript_path: SESS1,
  cwd: 'C:/no/such/project-a',
  hook_event_name: 'SessionEnd',
  reason: 'exit',
});

test('hook: exits 0 and does nothing when config is missing', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-hook-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const api = await stubServer(t, () => ({ status: 204 }));
  const { code } = await runHook({ ...baseEnv(home), CMS_API_URL: api.url }, hookInput);
  assert.equal(code, 0);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(api.requests.length, 0);
});

test('hook: exits 0 on garbage stdin', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-hook-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const { code } = await runHook({ ...baseEnv(home), CMS_API_URL: 'http://127.0.0.1:1', CMS_API_KEY: KEY }, 'not json');
  assert.equal(code, 0);
});

test('hook: exits 0 at once and the detached upload reaches the API', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-hook-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const api = await stubServer(t, () => ({ status: 204 }));
  const { code, ms } = await runHook({ ...baseEnv(home), CMS_API_URL: api.url, CMS_API_KEY: KEY }, hookInput);
  assert.equal(code, 0);
  assert.ok(ms < 1500, `hook took ${ms} ms`);
  for (let i = 0; i < 100 && api.requests.length === 0; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(api.requests.length, 1);
  assert.equal(api.requests[0].url, '/api/token-usage-reports/sess-1');
  assert.equal(api.requests[0].headers['x-api-key'], KEY);
});

test('a session the API would refuse as a whole is trimmed, sent, and the trim logged', async (t) => {
  const home = tempHome(t);
  process.env.TOKEN_REPORT_TODAY = '2027-03-17'; // 2026-12-16 is now 91 days old, 2026-12-17 is 90
  const api = await stubServer(t, () => ({ status: 204 }));
  const results = await run({ apiUrl: api.url, apiKey: KEY, sessionId: 'sess-1', transcriptPath: SESS1, cwd: 'C:/no/such/project-a' });

  assert.equal(results[0].outcome, 'sent');
  const sent = JSON.parse(api.requests[0].body).usage;
  assert.ok(sent.length > 0);
  assert.ok(sent.every((b) => b.usageDate === '2026-12-17'));
  const log = fs.readFileSync(path.join(home, 'errors.log'), 'utf8');
  assert.match(log, /\tsess-1\ttrimmed\t\d+ of \d+ usage entries left out/);
});
