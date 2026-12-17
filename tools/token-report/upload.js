'use strict';
// Detached worker started by hook.js:
//   node upload.js <sessionId> <transcriptPath> [cwd]
// Retries the pending queue first, then sends the current session.

const lib = require('./lib');

async function run({ apiUrl, apiKey, sessionId, transcriptPath, cwd }) {
  let pending = lib.readPending();
  const results = [];

  // 1. Retry pending entries (skip the current session; it's sent below).
  for (const entry of [...pending]) {
    if (sessionId && entry.sessionId === sessionId) continue;
    const r = await lib.processSession(apiUrl, apiKey, entry);
    results.push({ sessionId: entry.sessionId, ...r });
    if (r.outcome !== 'failed') pending = pending.filter((e) => e.sessionId !== entry.sessionId);
  }

  // 2. The session that just ended.
  if (sessionId && transcriptPath) {
    const entry = { sessionId, transcriptPath, cwd: cwd || null };
    const r = await lib.processSession(apiUrl, apiKey, entry);
    results.push({ sessionId, ...r });
    pending = r.outcome === 'failed' ? lib.addPending(pending, entry) : pending.filter((e) => e.sessionId !== sessionId);
  }

  // Re-read just before writing so entries added meanwhile by another session are kept.
  const handled = new Set(results.map((r) => r.sessionId));
  const merged = lib.readPending().filter((e) => !handled.has(e.sessionId));
  const next = [...merged, ...pending.filter((e) => handled.has(e.sessionId))];
  if (next.length > 0 || lib.readPending().length > 0) lib.writePending(next);
  return results;
}

module.exports = { run };

if (require.main === module) {
  const [sessionId, transcriptPath, cwd] = process.argv.slice(2);
  const apiUrl = process.env.CMS_API_URL;
  const apiKey = process.env.CMS_API_KEY;
  if (!apiUrl || !apiKey) process.exit(0);
  run({ apiUrl, apiKey, sessionId, transcriptPath, cwd })
    .catch(() => {})
    .finally(() => process.exit(0));
}
