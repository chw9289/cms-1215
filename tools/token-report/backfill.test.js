'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseArgs, findSessions } = require('./backfill');

test('parseArgs defaults and flags', () => {
  assert.deepEqual(parseArgs([]), { days: 30, dryRun: false });
  assert.deepEqual(parseArgs(['--days', '2', '--dry-run']), { days: 2, dryRun: true });
  assert.deepEqual(parseArgs(['--days=7']), { days: 7, dryRun: false });
  assert.throws(() => parseArgs(['--days', 'x']));
  assert.throws(() => parseArgs(['--bogus']));
});

test('findSessions lists top-level session logs modified within N days', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-projects-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const proj = path.join(root, 'C--work-a');
  fs.mkdirSync(path.join(proj, 'new', 'subagents'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'new.jsonl'), '');
  fs.writeFileSync(path.join(proj, 'old.jsonl'), '');
  fs.writeFileSync(path.join(proj, 'new', 'subagents', 'agent-1.jsonl'), '');
  const old = new Date(Date.now() - 10 * 24 * 3600 * 1000);
  fs.utimesSync(path.join(proj, 'old.jsonl'), old, old);

  assert.deepEqual(findSessions(root, 5).map((s) => s.sessionId), ['new']);
  assert.deepEqual(findSessions(root, 30).map((s) => s.sessionId), ['old', 'new']);
  assert.deepEqual(findSessions(path.join(root, 'missing'), 30), []);
});
