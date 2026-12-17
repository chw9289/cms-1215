# 2. Token usage is stored per session and replaced on every report; machines authenticate with personal API keys

- Status: accepted
- Date: 2026-12-17
- Spec: #26 (`spec/token-usage/TokenUsage.md`)

## Context

A Claude Code `SessionEnd` hook on each developer's machine reports the session's token usage to the CMS. The page
the business wants is one row per user + Taipei date + project + model. Two facts shape the design:

- Claude Code does not report "new usage since last time". The hook reads the session's local log, and a session that
  is resumed (`--resume`, `--continue`) keeps its id and its log, so its next report contains the earlier usage again.
  Retries after a network failure, and the backfill command, also resend whole sessions.
- Until now every API call needed a user's JWT from `POST /api/auth/login`, valid 24 hours. A hook that runs
  unattended at session end can't log in.

Storage options:

1. Store the daily table only and add each report to it: resumed sessions and retries count twice.
2. Store the daily table only and let the machine send full daily totals that replace the row: breaks as soon as one
   person works on two machines.
3. Store one row per session + date + model, replace a session's rows on each report, and build the daily table as a
   view.

Authentication options:

1. Personal API keys, sent in a header, accepted by the report endpoint only.
2. One shared machine key with the user id in the body: anyone with the key reports as anyone, and it breaks the rule
   that the user never comes from the body.
3. Reuse the developer's JWT: expires after 24 hours.

## Decision

Storage option 3: `TokenUsage` holds one row per Claude Code session + Taipei date + model, `PUT
/api/token-usage-reports/{sessionId}` replaces all of a session's rows in one transaction, and `vTokenUsageDaily`
sums them per user + date + project + model. A session's rows belong to the user who first reported it; another
user's report for the same session id is 409.

Authentication option 1: users create their own keys (`AppUserApiKey`, at most 10 active). Only the SHA-256 hash is
stored, and the full key is shown once. The `ApiKey` authentication scheme (`X-Api-Key` header) is accepted only by
endpoints that name it, today only the report endpoint; every other endpoint keeps the JWT default, so a leaked key
can't read anything. A revoked key or an inactive user is refused (401).

## Consequences

- Sending the same report any number of times is safe, so the hook can retry freely and `backfill.js` can resend
  every local session.
- `TokenUsage` grows by about one row per session per day, more than the daily table would. The page reads the view,
  helped by `IX_TokenUsage_DateUser`.
- Cost is fixed when a report is saved. Changing a `ModelPrice` row affects a session only if it is reported again.
- Usage of a session whose local log was deleted (after Claude Code's 30-day cleanup) can never be corrected, only
  kept as last reported.
- API keys are a second way to authenticate. Any future machine endpoint must opt in to the `ApiKey` scheme
  explicitly; the default stays JWT.
