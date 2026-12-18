# token-report

A Claude Code `SessionEnd` hook that sends each session's token usage to the CMS
(`PUT /api/token-usage-reports/{sessionId}`). The CMS prices it and shows it on the token usage page.

Plain Node (18+), no npm packages.

## What it does

When a Claude Code session ends, `hook.js` starts `upload.js` in the background and exits at once,
so the session is never slowed down or blocked. `upload.js` then:

1. Retries any reports left in the pending queue from earlier failures.
2. Reads the session log (`<transcript>.jsonl`) and its subagent logs
   (`<transcript dir>/<sessionId>/subagents/agent-*.jsonl`).
3. Counts each API response once (by `message.id`), skips `<synthetic>` entries, adds `-fast` to the
   model name for fast-mode responses, and sums tokens per Taipei date (UTC+8), model and agent type.
   The agent type is `main` for the session log. For a subagent log it is the `agentType` in the
   `agent-<id>.meta.json` file next to it (`Explore`, `general-purpose`, a custom agent's name, ...), or
   `unknown` when that file is missing or has none.
4. Sends `{ project, usage }` to the CMS. `project` is the session folder's git `origin` remote as
   `owner/repo`, or the folder name when there is no remote.

Sending the same session again replaces the earlier report, so retries never count twice.

## Setup

1. In the CMS, open **我的 API 金鑰** (My API keys), click **新增金鑰**, and copy the key.
   It is shown only once.

2. Set two user environment variables.

   PowerShell (Windows), then open a new terminal:

   ```powershell
   [Environment]::SetEnvironmentVariable('CMS_API_URL', 'http://localhost:5000', 'User')
   [Environment]::SetEnvironmentVariable('CMS_API_KEY', 'cms_xxxxxxxx', 'User')
   ```

   bash / zsh (add to `~/.bashrc` or `~/.zshrc`):

   ```bash
   export CMS_API_URL=http://localhost:5000
   export CMS_API_KEY=cms_xxxxxxxx
   ```

   If either variable is missing, the hook does nothing.

3. Add the hook to `~/.claude/settings.json`, with the absolute path to `hook.js`
   (forward slashes work on Windows):

   ```json
   {
     "hooks": {
       "SessionEnd": [
         { "hooks": [{ "type": "command", "command": "node C:/path/to/tools/token-report/hook.js" }] }
       ]
     }
   }
   ```

   If `settings.json` already has a `hooks` object, add the `SessionEnd` entry to it.

## Backfill

Send every local session whose log changed in the last N days (default 30):

```
node tools/token-report/backfill.js --days 30
node tools/token-report/backfill.js --days 2 --dry-run   # print the reports, send nothing
```

It prints one line per session (`<sessionId>  sent|rejected|failed|empty  <status>`) and a total.
Backfill does not touch the pending queue. It needs `CMS_API_URL` and `CMS_API_KEY`, except with `--dry-run`.

Usage reported before agent types were added (#28) is stored all as `main`. After pulling this version, run
`backfill.js --days 30` once to re-send recent sessions split by agent type.

## Pending queue and errors

Both live in `~/.claude/token-report/` (override with the `TOKEN_REPORT_HOME` environment variable):

- `pending.json`: sessions that failed with a network error or a 5xx. Retried at the end of the next session.
- `errors.log`: one tab-separated line per 4xx response (time, session id, status, response body
  truncated to 500 characters). These are not retried: fix the cause (e.g. revoked key, missing model
  price) and run `backfill.js`.
  A line with status `trimmed` means a long session was cut down to what one report may hold before
  sending: its usage dated more than 90 days ago, and anything past its 100 most recent usage entries
  (date + model + agent type), are left out; the rest is stored as usual.

## Known limitations

- Cost is an estimate at list prices from the CMS's model price table, not your actual bill.
- Claude Code does not guarantee the `SessionEnd` hook runs (e.g. a killed terminal). The next session
  retries the pending queue, but a session that never reached the hook is only sent by `backfill.js`.
- Claude Code deletes local logs after 30 days by default, so backfill can't go further back than that.
- A resumed session is reported again under the same id and replaces its earlier report.

## Tests

From the repo root:

```
node --test "tools/token-report/*.test.js"
```

The tests use synthetic logs in `fixtures/` and a local stub HTTP server.
