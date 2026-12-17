'use strict';
// Claude Code SessionEnd hook. Must never fail or block the session:
// reads the hook JSON from stdin, starts upload.js detached, exits 0.

const path = require('path');
const { spawn } = require('child_process');

function start(input) {
  const apiUrl = process.env.CMS_API_URL;
  const apiKey = process.env.CMS_API_KEY;
  if (!apiUrl || !apiKey) return;
  let data;
  try {
    data = JSON.parse(input);
  } catch {
    return;
  }
  const sessionId = data && data.session_id;
  const transcriptPath = data && data.transcript_path;
  if (typeof sessionId !== 'string' || typeof transcriptPath !== 'string') return;
  const cwd = typeof data.cwd === 'string' ? data.cwd : '';
  const child = spawn(process.execPath, [path.join(__dirname, 'upload.js'), sessionId, transcriptPath, cwd], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', () => {});
  child.unref();
}

function finish(input) {
  try {
    start(input);
  } catch {
    // never fail the session
  }
  process.exit(0);
}

if (!process.env.CMS_API_URL || !process.env.CMS_API_KEY) process.exit(0);

try {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    input += chunk;
  });
  process.stdin.on('end', () => finish(input));
  process.stdin.on('error', () => finish(input));
  // Safety net: never hang if stdin is not closed.
  setTimeout(() => finish(input), 1000).unref();
} catch {
  process.exit(0);
}
