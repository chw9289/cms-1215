'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const lib = require('./lib');

const FIXTURES = path.join(__dirname, 'fixtures', 'project-a');
const SESS1 = path.join(FIXTURES, 'sess-1.jsonl');

function line(id, model, timestamp, usage) {
  return JSON.stringify({ type: 'assistant', timestamp, message: { id, model, usage } });
}
const u = (input, w5, w1, read, out, extra = {}) => ({
  input_tokens: input,
  cache_creation_input_tokens: w5 + w1,
  cache_read_input_tokens: read,
  output_tokens: out,
  cache_creation: { ephemeral_5m_input_tokens: w5, ephemeral_1h_input_tokens: w1 },
  ...extra,
});

test('taipeiDate splits at 16:00 UTC', () => {
  assert.equal(lib.taipeiDate('2026-12-16T15:59:59.999Z'), '2026-12-16');
  assert.equal(lib.taipeiDate('2026-12-16T16:00:00.000Z'), '2026-12-17');
  assert.equal(lib.taipeiDate('nope'), null);
});

test('each message.id counts once', () => {
  const l = line('m1', 'claude-opus-5-5', '2026-12-17T01:00:00Z', u(1, 2, 3, 4, 5));
  assert.deepEqual(lib.parseTranscriptLines([l, l, l]), [
    {
      usageDate: '2026-12-17',
      model: 'claude-opus-5-5',
      agentType: 'main',
      inputTokens: 1,
      cacheWrite5mTokens: 2,
      cacheWrite1hTokens: 3,
      cacheReadTokens: 4,
      outputTokens: 5,
    },
  ]);
});

test('<synthetic> is skipped', () => {
  const l = line('m1', '<synthetic>', '2026-12-17T01:00:00Z', u(1, 0, 0, 0, 1));
  assert.deepEqual(lib.parseTranscriptLines([l]), []);
});

test('fast speed gets -fast suffix, standard does not', () => {
  const b = lib.parseTranscriptLines([
    line('a', 'claude-opus-5-5', '2026-12-17T01:00:00Z', u(1, 0, 0, 0, 1, { speed: 'fast' })),
    line('b', 'claude-opus-5-5', '2026-12-17T01:00:00Z', u(2, 0, 0, 0, 2, { speed: 'standard' })),
  ]);
  assert.deepEqual(
    b.map((x) => [x.model, x.inputTokens]),
    [
      ['claude-opus-5-5', 2],
      ['claude-opus-5-5-fast', 1],
    ],
  );
});

test('a session crossing Taipei midnight gives two dates', () => {
  const b = lib.parseTranscriptLines([
    line('a', 'm', '2026-12-16T15:59:59Z', u(1, 0, 0, 0, 0)),
    line('b', 'm', '2026-12-16T16:00:00Z', u(2, 0, 0, 0, 0)),
  ]);
  assert.deepEqual(
    b.map((x) => [x.usageDate, x.inputTokens]),
    [
      ['2026-12-16', 1],
      ['2026-12-17', 2],
    ],
  );
});

test('missing cache_creation puts all cache writes in the 5m bucket', () => {
  const l = JSON.stringify({
    type: 'assistant',
    timestamp: '2026-12-17T01:00:00Z',
    message: { id: 'x', model: 'm', usage: { input_tokens: 1, cache_creation_input_tokens: 40, output_tokens: 1 } },
  });
  const [b] = lib.parseTranscriptLines([l]);
  assert.equal(b.cacheWrite5mTokens, 40);
  assert.equal(b.cacheWrite1hTokens, 0);
  assert.equal(b.cacheReadTokens, 0);
});

test('all-zero buckets are dropped', () => {
  assert.deepEqual(lib.parseTranscriptLines([line('z', 'm', '2026-12-17T01:00:00Z', u(0, 0, 0, 0, 0))]), []);
});

test('unparseable lines, non-assistant lines and unknown fields are ignored', () => {
  const b = lib.parseTranscriptLines([
    'not json',
    '',
    'null',
    '[1]',
    JSON.stringify({ type: 'user', message: { content: 'x' } }),
    JSON.stringify({ type: 'assistant', timestamp: '2026-12-17T01:00:00Z', message: { id: 'n', model: 'm' } }),
    JSON.stringify({
      type: 'assistant',
      newTopLevel: { a: 1 },
      timestamp: '2026-12-17T01:00:00Z',
      message: { id: 'k', model: 'm', extra: true, usage: { ...u(1, 0, 0, 0, 1), iterations: [], brandNew: 5 } },
    }),
  ]);
  assert.equal(b.length, 1);
  assert.equal(b[0].inputTokens, 1);
});

test('sessionFiles finds subagent agent-*.jsonl only', () => {
  const files = lib.sessionFiles(SESS1).map((f) => path.relative(FIXTURES, f).replace(/\\/g, '/'));
  assert.deepEqual(files, ['sess-1.jsonl', 'sess-1/subagents/agent-a1.jsonl']);
  assert.deepEqual(lib.sessionFiles(path.join(FIXTURES, 'empty-session.jsonl')).length, 1);
});

test('summarize fixture: main + subagent, deduped across files', () => {
  assert.deepEqual(lib.summarize(lib.sessionFiles(SESS1)), [
    { usageDate: '2026-12-16', model: 'claude-opus-5-5', agentType: 'main', inputTokens: 10, cacheWrite5mTokens: 100, cacheWrite1hTokens: 200, cacheReadTokens: 1000, outputTokens: 50 },
    { usageDate: '2026-12-17', model: 'claude-haiku-4-5', agentType: 'general-purpose', inputTokens: 20, cacheWrite5mTokens: 60, cacheWrite1hTokens: 0, cacheReadTokens: 70, outputTokens: 30 },
    { usageDate: '2026-12-17', model: 'claude-opus-5-5', agentType: 'main', inputTokens: 1, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, cacheReadTokens: 500, outputTokens: 5 },
    { usageDate: '2026-12-17', model: 'claude-opus-5-5-fast', agentType: 'main', inputTokens: 3, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, cacheReadTokens: 0, outputTokens: 7 },
    { usageDate: '2026-12-17', model: 'claude-sonnet-4-6', agentType: 'main', inputTokens: 2, cacheWrite5mTokens: 40, cacheWrite1hTokens: 0, cacheReadTokens: 0, outputTokens: 4 },
  ]);
});

const SESS_AGENTS = path.join(FIXTURES, 'sess-agents.jsonl');
const SUB = path.join(FIXTURES, 'sess-agents', 'subagents');

test('agentTypeFor: main transcript is main, subagents take agentType from their meta file', () => {
  assert.equal(lib.agentTypeFor(SESS_AGENTS), 'main');
  assert.equal(lib.agentTypeFor(path.join(SUB, 'agent-x1.jsonl')), 'Explore');
  assert.equal(lib.agentTypeFor(path.join(SUB, 'agent-h1.jsonl')), 'Plan', 'trimmed');
  assert.equal(lib.agentTypeFor(path.join(SUB, 'agent-z1.jsonl')), 'my-custom-agent');
});

test('agentTypeFor: forked-skill agent uses its agentType, not the skill name', () => {
  assert.equal(lib.agentTypeFor(path.join(SUB, 'agent-f1.jsonl')), 'general-purpose');
});

test('agentTypeFor: missing, unparsable or blank meta gives unknown', () => {
  assert.equal(lib.agentTypeFor(path.join(SUB, 'agent-n1.jsonl')), 'unknown');
  assert.equal(lib.agentTypeFor(path.join(SUB, 'agent-n2.jsonl')), 'unknown');
  assert.equal(lib.agentTypeFor(path.join(SUB, 'agent-n3.jsonl')), 'unknown');
});

test('agentTypeFor: an over-long agentType is cut to 100 characters', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-agent-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sub = path.join(dir, 'subagents');
  fs.mkdirSync(sub);
  fs.writeFileSync(path.join(sub, 'agent-l.meta.json'), JSON.stringify({ agentType: 'x'.repeat(150) }));
  assert.equal(lib.agentTypeFor(path.join(sub, 'agent-l.jsonl')), 'x'.repeat(100));
});

test('summarize fixture: one bucket per date + model + agent type, main first', () => {
  const b = lib.summarize(lib.sessionFiles(SESS_AGENTS));
  assert.deepEqual(
    b.map((x) => [x.usageDate, x.model, x.agentType, x.inputTokens]),
    [
      ['2026-12-17', 'claude-haiku-4-5', 'Plan', 7],
      ['2026-12-17', 'claude-opus-5-5', 'main', 1],
      ['2026-12-17', 'claude-opus-5-5', 'Explore', 15], // two Explore runs summed, repeated lines counted once
      ['2026-12-17', 'claude-opus-5-5', 'general-purpose', 100], // forked skill
      ['2026-12-17', 'claude-opus-5-5', 'my-custom-agent', 2], // nested subagent under its own type
      ['2026-12-17', 'claude-opus-5-5', 'unknown', 13], // missing + unparsable + blank meta
      ['2026-12-18', 'claude-haiku-4-5', 'Plan', 8], // crossed Taipei midnight
    ],
  );
});

test('parseTranscriptLines puts every bucket under the given agent type', () => {
  const l = line('m1', 'm', '2026-12-17T01:00:00Z', u(1, 0, 0, 0, 1));
  assert.equal(lib.parseTranscriptLines([l], 'Explore')[0].agentType, 'Explore');
  assert.equal(lib.parseTranscriptLines([l])[0].agentType, 'main');
});

test('buildReport sends agentType on every usage entry', () => {
  const r = lib.buildReport('sess-agents', SESS_AGENTS, null);
  assert.equal(r.usage.length, 7);
  assert.ok(r.usage.every((e) => typeof e.agentType === 'string' && e.agentType.length > 0));
});

test('summarize of missing files is empty', () => {
  assert.deepEqual(lib.summarize([path.join(FIXTURES, 'does-not-exist.jsonl')]), []);
});

test('normalizeRemote', () => {
  const cases = [
    ['https://github.com/chw9289/cms-1215.git', 'chw9289/cms-1215'],
    ['https://github.com/chw9289/cms-1215', 'chw9289/cms-1215'],
    ['https://github.com/chw9289/cms-1215/', 'chw9289/cms-1215'],
    ['https://github.com/chw9289/cms-1215.git/', 'chw9289/cms-1215'],
    ['https://user:token@github.com/o/r.git', 'o/r'],
    ['http://gitlab.local:8080/o/r.git', 'o/r'],
    ['git@github.com:chw9289/cms-1215.git', 'chw9289/cms-1215'],
    ['git@github.com:chw9289/cms-1215', 'chw9289/cms-1215'],
    ['ssh://git@github.com/o/r.git', 'o/r'],
    ['ssh://git@host:2222/o/r.git', 'o/r'],
    ['https://dev.azure.com/org/proj/_git/repo', 'org/proj/_git/repo'],
    ['git@github.com:o/r.git\n', 'o/r'],
    ['', null],
    [undefined, null],
  ];
  for (const [input, expected] of cases) assert.equal(lib.normalizeRemote(input), expected, String(input));
});

test('projectFor uses the origin remote of a git repo', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-git-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q', dir]);
  execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', 'git@github.com:acme/widgets.git']);
  assert.equal(lib.projectFor(dir), 'acme/widgets');
});

test('projectFor falls back to the folder name without a git remote', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-plain-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(lib.projectFor(dir), path.basename(dir));
  assert.equal(lib.projectFor('C:/no/such/place/project-x'), 'project-x');
});

test('buildReport takes cwd from the log when none is given', () => {
  const r = lib.buildReport('sess-1', SESS1, null);
  assert.equal(r.project, 'project-a');
  assert.equal(r.usage.length, 5);
});

test('addPending replaces by session id', () => {
  const a = lib.addPending([{ sessionId: 'x', transcriptPath: '1' }], { sessionId: 'x', transcriptPath: '2' });
  assert.deepEqual(a, [{ sessionId: 'x', transcriptPath: '2' }]);
});

// ---------- fitToApi: what PUT /api/token-usage-reports accepts ----------

const bucket = (usageDate, model = 'claude-opus-5-5', agentType = 'main') => ({
  usageDate, model, agentType, inputTokens: 1, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, cacheReadTokens: 0, outputTokens: 1,
});

test('fitToApi keeps a session that already fits as it is', () => {
  const usage = [bucket('2026-12-17'), bucket('2026-12-18')];
  assert.deepEqual(lib.fitToApi(usage, '2026-12-18'), { usage, dropped: 0 });
});

test('fitToApi leaves out buckets more than 90 days before today, keeps day 90', () => {
  const usage = [bucket('2026-09-18'), bucket('2026-09-19'), bucket('2026-12-18')];
  const r = lib.fitToApi(usage, '2026-12-18');
  assert.deepEqual(r.usage.map((b) => b.usageDate), ['2026-09-19', '2026-12-18']);
  assert.equal(r.dropped, 1);
});

test('fitToApi keeps the 100 most recent buckets, in their original order', () => {
  // 60 days x 2 agent types = 120 buckets, oldest first (the order bucketsOf gives).
  const usage = [];
  for (let d = 59; d >= 0; d--) {
    const date = new Date(Date.UTC(2026, 11, 18) - d * 86400000).toISOString().slice(0, 10);
    usage.push(bucket(date, 'claude-opus-5-5', 'main'), bucket(date, 'claude-opus-5-5', 'Explore'));
  }
  const r = lib.fitToApi(usage, '2026-12-18');
  assert.equal(r.usage.length, 100);
  assert.equal(r.dropped, 20);
  assert.deepEqual(r.usage, usage.slice(20)); // the 10 oldest days go, the order is kept
});
