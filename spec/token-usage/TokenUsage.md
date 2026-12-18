https://github.com/chw9289/cms-1215/issues/26

## Problem Statement

Developers use Claude Code every day on many projects, but the CMS has no record of how many tokens they use, with which models, or what that usage would cost. Nobody can answer "how much did we spend on Claude Code this month, per person, per project?" without asking each developer to open `/usage` on their own machine. Claude Code keeps the numbers only in local session logs on each machine, which are deleted after 30 days.

## Solution

Every time a Claude Code session ends on a developer's machine, a hook reads that session's local logs and sends a **Session report** to the CMS API. The API authenticates the developer by a personal **API key**, validates the report, prices it from a **Model price** table, and stores it. Reporting the same session again replaces what was stored, so retries and resumed sessions never count twice.

The CMS shows the stored usage on a **Token usage** page, one row per user + date (Taipei) + project + model, with tokens in, tokens out and a **List-price estimate** of the cost. Each developer manages their own API keys on a **My API keys** page.

Database schema: `database/token-usage.sql` (new).

## User Stories

1. As a developer, I want my Claude Code usage reported automatically when a session ends, so that I don't have to do anything after setup.
2. As a developer, I want to create an API key for each of my machines and see it only once, so that the key is never stored in plain text anywhere but my machine.
3. As a developer, I want to revoke a key I no longer use, so that a lost laptop can't report as me.
4. As a developer, I want to see my own daily token usage and estimated cost by project and model, so that I know where my usage goes.
5. As an admin, I want to see every user's daily usage with totals, filtered by date range, user, project and model, so that I can answer cost questions per person and per project.
6. As a developer, I want a failed upload to be retried at the next session end, and a manual backfill command, so that a network outage doesn't lose usage.
7. As a developer, I want a session that runs past midnight to count toward both Taipei dates, so that daily totals are correct.
8. As an admin, I want subagent usage counted in the session that launched it, so that sessions aren't undercounted.

## Implementation Decisions

### Data flow (hook on the developer's machine)

- A Node script in `tools/token-report/`, registered as a `SessionEnd` hook in each developer's own `~/.claude/settings.json` (setup instructions in `tools/token-report/README.md`). Organization-wide managed settings are a possible later step.
- Claude Code gives a `SessionEnd` hook about 1.5 s and the hook can't block, so the hook starts a **detached** Node process to do the upload and exits at once.
- Configuration comes from the environment variables `CMS_API_URL` and `CMS_API_KEY`. If either is missing, the hook does nothing and exits 0.
- Input: `session_id` and `transcript_path` from the hook's stdin JSON. The script reads `<transcript_path>` and every `<session dir>/subagents/agent-*.jsonl`.
- Reading the logs:
  - Only `type: "assistant"` lines with `message.usage` are counted.
  - **Each response counts once, keyed by `message.id`.** One response is written to the log 2–3 times with identical usage, so summing every line would double or triple count.
  - Lines whose `message.model` is `<synthetic>` are skipped (not real API calls).
  - If `message.usage.speed` is `"fast"`, the model name sent is `<model>-fast` (e.g. `claude-opus-5-5-fast`).
  - Each response counts toward the **Taipei date** of its `timestamp` (UTC ISO + 8 h fixed; Taipei has no daylight saving). A session crossing midnight produces buckets on two dates.
  - Token fields per response:
    - `InputTokens` ← `usage.input_tokens`
    - `CacheWrite5mTokens` ← `usage.cache_creation.ephemeral_5m_input_tokens`
    - `CacheWrite1hTokens` ← `usage.cache_creation.ephemeral_1h_input_tokens`
    - `CacheReadTokens` ← `usage.cache_read_input_tokens`
    - `OutputTokens` ← `usage.output_tokens`
  - Responses are summed into one bucket per (Taipei date, model). Subagent responses go into the same session's buckets under their own model.
  - Buckets with all five counts zero are dropped. A session with no buckets is not sent.
- Project: the git `origin` remote of the session's `cwd`, normalized to `owner/repo` (strip protocol, host, `.git`; works for https and ssh remotes). Falls back to the folder name of `cwd` when there is no git remote.
- Reliability:
  - On failure (network error or 5xx), the session id and transcript path are appended to `~/.claude/token-report/pending.json`. Every hook run retries pending entries first and removes the ones that succeed. A 4xx response is not retried; it is written to `~/.claude/token-report/errors.log`.
  - `node tools/token-report/backfill.js --days 30` re-sends every local session whose log was modified in the last N days. This is safe because a report replaces the earlier one.

### API

**`PUT /api/token-usage-reports/{sessionId}`**

- Authentication: `X-Api-Key` header only. A new authentication scheme (`ApiKey`) that **only this endpoint** accepts; every other endpoint keeps requiring the JWT. A request with a JWT and no key gets 401.
- The key is looked up by its SHA-256 hash. It is rejected (401) if unknown, revoked, or its user is inactive. The user is taken from the key, never from the body. `LastUsedAt` is set on each successful report.
- Request body:

  ```json
  {
    "project": "chw9289/cms-1215",
    "usage": [
      {
        "usageDate": "2026-12-17",
        "model": "claude-opus-5-5",
        "inputTokens": 1200,
        "cacheWrite5mTokens": 30000,
        "cacheWrite1hTokens": 80000,
        "cacheReadTokens": 2500000,
        "outputTokens": 45000
      }
    ]
  }
  ```

- Validation, each failing rule a 400 `ValidationProblemDetails` with a field error (messages in Traditional Chinese):
  - `sessionId` (route): 1–64 characters, letters, digits, `-` and `_` only (Claude Code session ids are UUIDs).
  - `project`: required, at most 200 characters.
  - `usage`: 1–100 entries; no two entries with the same `usageDate` + `model`.
  - Each token count ≥ 0 and ≤ 10,000,000,000 (so no single report can push the totals the Token usage pages add up past `bigint`); an entry can't have all five counts at 0.
  - `usageDate`: not later than tomorrow (Taipei), not more than 90 days before today (Taipei).
  - `model`: at most 100 characters, and must have a `ModelPrice` row with `EffectiveFrom <= usageDate`. Message e.g. `模型 claude-x 於 2026-12-17 沒有設定價格`.
- If any `TokenUsage` row for this `sessionId` belongs to a different user: 409, nothing changes.
- Otherwise, in one transaction (serializable, `UPDLOCK` on the session's rows, following the existing `FeaturedPromoItemRepository` pattern): delete all `TokenUsage` rows for the session, insert one row per entry with `UserId`, `Project`, the five counts, the computed `CostUsd` and `ReportedAt = GETUTCDATE()`. Response: 204.
- Cost per entry, using the latest `ModelPrice` row for the model with `EffectiveFrom <= usageDate`:

  ```
  CostUsd = (InputTokens        * InputPrice
           + CacheWrite5mTokens * CacheWrite5mPrice
           + CacheWrite1hTokens * CacheWrite1hPrice
           + CacheReadTokens    * CacheReadPrice
           + OutputTokens       * OutputPrice) / 1,000,000
  ```

  rounded to 6 decimal places. Cost is fixed when saved; a later price change affects a session only when it is reported again.

**`GET /api/api-keys`**: the signed-in user's own keys (active and revoked), newest first: `pkid`, `name`, `keyPrefix`, `createdAt`, `lastUsedAt`, `revokedAt`. Never returns the hash.

**`POST /api/api-keys`**: body `{ "name": "work laptop" }` (required, at most 100 characters). Creates a key for the signed-in user. Returns 201 with the list fields plus `key`, the full key, **shown only in this response**.
- Key format: `cms_` + 32 random bytes from `RandomNumberGenerator`, base64url without padding.
- Stored: `KeyHash` = SHA-256 of the full key (hex, 64 chars) and `KeyPrefix` = first 12 characters, for display.
- At most 10 active (not revoked) keys per user; the 11th is a 400 on `name`.

**`DELETE /api/api-keys/{id}`**: revokes one of the signed-in user's keys by setting `RevokedAt`. The row is kept. Another user's key, or an unknown id, is 404. Revoking an already revoked key is 204 and changes nothing.

**`GET /api/token-usages?from=&to=&userId=&project=&model=`**: reads `vTokenUsageDaily`.
- `from`, `to`: `DateOnly`, inclusive, both required; `to >= from`; at most 366 days apart. (The page sends the current Taipei month by default.)
- `userId`: exact match, **admins only**. For non-admins it is ignored and the server always filters on the signed-in user.
- `project`: `LIKE '%value%'`.
- `model`: exact match.
- Order: `UsageDate DESC, UserId, Project, Model`. No paging.
- Response: `{ rows: [...], totals: { inputTokens, cacheWrite5mTokens, cacheWrite1hTokens, cacheReadTokens, tokensIn, outputTokens, costUsd } }`. Each row also has `tokensIn` = input + both cache writes + cache read.

**`GET /api/lookups/models`**: distinct `ModelPrice.Model`, ordered by name, for the model filter.

### Database (`database/token-usage.sql`)

New, idempotent (`IF OBJECT_ID(...) IS NULL CREATE TABLE`, `IF NOT EXISTS` for indexes and seed rows), saved as UTF-8 with BOM, run with `sqlcmd` like the other scripts.

`AppUserApiKey` (API 金鑰)

| Column | Type | Notes |
|---|---|---|
| pkid | int IDENTITY | `PK_AppUserApiKey`, clustered |
| UserId | nvarchar(200) NOT NULL | `FK_AppUserApiKey_AppUser` → `AppUser(UserId)` |
| Name | nvarchar(100) NOT NULL | |
| KeyHash | char(64) NOT NULL | unique: `IX_AppUserApiKey_KeyHash` |
| KeyPrefix | varchar(12) NOT NULL | |
| CreatedAt | datetime NOT NULL | UTC |
| LastUsedAt | datetime NULL | UTC |
| RevokedAt | datetime NULL | UTC |

`ModelPrice` (模型價格): prices in USD per million tokens

| Column | Type | Notes |
|---|---|---|
| pkid | int IDENTITY | `PK_ModelPrice`, clustered |
| Model | varchar(100) NOT NULL | e.g. `claude-opus-5-5`, `claude-opus-5-5-fast` |
| EffectiveFrom | date NOT NULL | unique with Model: `IX_ModelPrice_ModelEffectiveFrom` |
| InputPrice | decimal(12,4) NOT NULL | |
| CacheWrite5mPrice | decimal(12,4) NOT NULL | |
| CacheWrite1hPrice | decimal(12,4) NOT NULL | |
| CacheReadPrice | decimal(12,4) NOT NULL | |
| OutputPrice | decimal(12,4) NOT NULL | |

`TokenUsage` (Token 使用量): one row per session + date + model

| Column | Type | Notes |
|---|---|---|
| pkid | int IDENTITY | `PK_TokenUsage`, clustered |
| SessionId | varchar(64) NOT NULL | unique with UsageDate, Model: `IX_TokenUsage_SessionDateModel` |
| UsageDate | date NOT NULL | Taipei date |
| Model | varchar(100) NOT NULL | |
| UserId | nvarchar(200) NOT NULL | `FK_TokenUsage_AppUser` → `AppUser(UserId)` |
| Project | nvarchar(200) NOT NULL | |
| InputTokens | bigint NOT NULL | |
| CacheWrite5mTokens | bigint NOT NULL | |
| CacheWrite1hTokens | bigint NOT NULL | |
| CacheReadTokens | bigint NOT NULL | |
| OutputTokens | bigint NOT NULL | |
| CostUsd | decimal(18,6) NOT NULL | |
| ReportedAt | datetime NOT NULL | UTC |

Index `IX_TokenUsage_DateUser` on `(UsageDate, UserId)` including Project, Model, the counts and CostUsd, for the page query.

`vTokenUsageDaily`: `SELECT UserId, UsageDate, Project, Model, SUM(...)` of the five counts and `CostUsd`, `GROUP BY UserId, UsageDate, Project, Model`.

Rows are kept indefinitely. Because of the FKs, deleting an `AppUser` who has keys or usage is a 409 (existing delete-when-referenced rule).

Seed `ModelPrice` (list prices from Anthropic's pricing page, `EffectiveFrom = 2026-01-01`):

| Model | Input | 5m write | 1h write | Cache read | Output |
|---|---|---|---|---|---|
| claude-fable-5-2 | 8 | 10 | 16 | 0.20 | 40 |
| claude-fable-5-2-fast | 16 | 20 | 32 | 0.40 | 80 |
| claude-fable-5-1 | 10 | 12.50 | 20 | 0.25 | 50 |
| claude-fable-5 | 10 | 12.50 | 20 | 1 | 50 |
| claude-opus-5-5 | 4 | 5 | 8 | 0.20 | 20 |
| claude-opus-5-5-fast | 8 | 10 | 16 | 0.40 | 40 |
| claude-opus-5 | 5 | 6.25 | 10 | 0.50 | 25 |
| claude-opus-5-fast | 10 | 12.50 | 20 | 1 | 50 |
| claude-opus-4-8 | 5 | 6.25 | 10 | 0.50 | 25 |
| claude-opus-4-7 | 5 | 6.25 | 10 | 0.50 | 25 |
| claude-opus-4-6 | 5 | 6.25 | 10 | 0.50 | 25 |
| claude-opus-4-5 | 5 | 6.25 | 10 | 0.50 | 25 |
| claude-sonnet-5-5 | 2 | 2.50 | 4 | 0.10 | 10 |
| claude-sonnet-5 | 2 | 2.50 | 4 | 0.20 | 10 |
| claude-sonnet-4-6 | 3 | 3.75 | 6 | 0.30 | 15 |
| claude-haiku-5-5 | 0.10 | 0.125 | 0.20 | 0.01 | 0.50 |
| claude-haiku-4-5 | 1 | 1.25 | 2 | 0.10 | 5 |

Fast-mode rows apply the published fast prices (2× input and output) and the usual cache multipliers on top. The implementer checks the exact model ids against the `message.model` values in real logs before seeding.

Menu: append to `database/menu.sql`, idempotent, in the 首頁 (Home) group:
- `Token 使用量` / `Token usage`, route `/token-usages`, icon `pi pi-chart-bar`
- `我的 API 金鑰` / `My API keys`, route `/api-keys`, icon `pi pi-key`

with no grants, as `docs/feature-conventions.md` requires for items added after the initial seed: an Admin grants both items to the roles that should see them on 選單權限. Per ADR 0001, Menu grants are UI only; the API enforces the own-data rules above.

### Localization

- `AppUserApiKey`: API 金鑰. Name: 名稱 · KeyPrefix: 金鑰前綴 · CreatedAt: 建立時間 · LastUsedAt: 最後使用時間 · RevokedAt: 撤銷時間
- `ModelPrice`: 模型價格. Model: 模型 · EffectiveFrom: 生效日 · InputPrice: 輸入單價 · CacheWrite5mPrice: 快取寫入單價 (5 分鐘) · CacheWrite1hPrice: 快取寫入單價 (1 小時) · CacheReadPrice: 快取讀取單價 · OutputPrice: 輸出單價
- `TokenUsage`: Token 使用量. SessionId: 工作階段 · UsageDate: 日期 · Model: 模型 · UserId: 使用者 · Project: 專案 · InputTokens: 輸入 · CacheWrite5mTokens: 快取寫入 (5 分鐘) · CacheWrite1hTokens: 快取寫入 (1 小時) · CacheReadTokens: 快取讀取 · tokensIn: 輸入合計 · OutputTokens: 輸出 · CostUsd: 費用 (牌價估算, USD) · ReportedAt: 回報時間

### Frontend

Follows `docs/feature-conventions.md` (feature folders, `@core`/`@features` aliases, API base from `@env/environment`, dates through `core/utils/date.util.ts`, append `'Z'` to API datetimes).

- **Token usage page** (`/token-usages`, `TokenUsageList`)
  - Filters: date range (default: first to last day of the current month in local time), user (admins only; lookup from the existing users lookup), project (text), model (dropdown from `/api/lookups/models`). Filters saved in session storage under `token-usage-list-filters`.
  - Table columns: 日期, 使用者, 專案, 模型, 輸入合計, 輸出, 費用 (牌價估算, USD). An expandable row or tooltip shows the four input parts. Footer row shows the totals.
  - Numbers formatted with thousands separators; cost with 4 decimals.
  - Read-only: no new, edit or delete.
- **My API keys page** (`/api-keys`, `ApiKeyList`)
  - Table: 名稱, 金鑰前綴, 建立時間, 最後使用時間, 狀態 (使用中 / 已撤銷 with date).
  - "新增金鑰" opens a dialog asking for a name. On success a second dialog shows the full key once, with a copy button and the warning `此金鑰只會顯示一次，請立即複製保存。`, plus the two environment variables to set.
  - "撤銷" on an active key, with confirmation `確定要撤銷金鑰「${name}」？撤銷後使用此金鑰的電腦將無法回報。`

## Testing Decisions

Good tests check behavior through the public interface (HTTP endpoints, component output, script output), not implementation details.

- **Backend** (`CMS.API.Tests`, `WebApplicationFactory`, in-memory fakes, no DB): `FakeTokenUsageRepository` (which also holds the `ModelPrice` rows) and `FakeApiKeyRepository` in `Infrastructure`. Test classes `TokenUsageReportsControllerTests`, `ApiKeysControllerTests`, `TokenUsagesControllerTests`. Cover:
  - API key auth: valid key → 204; missing, unknown, revoked key, inactive user → 401; JWT without key → 401; key on any other endpoint → 401.
  - Each validation rule → 400 with the field name.
  - Replace semantics: sending the same session twice stores one set of rows; a second report with fewer entries removes the missing ones.
  - Session owned by another user → 409 with nothing changed.
  - Cost calculation, including picking the right `EffectiveFrom` row and 6-decimal rounding.
  - API keys: full key only in the POST response; hash stored, not key; 10-key limit; revoke another user's key → 404.
  - Token usages: non-admin's `userId` ignored; admin filter works; totals; 366-day limit.
  - Reference: `AppUsersControllerTests`, `UseRealJwt` + `CreateClientAsAsync` from `docs/feature-conventions.md`.
- **Frontend** (Karma/Jasmine): service specs for `TokenUsageService` and `ApiKeyService` (HttpTestingController); component specs for `TokenUsageList` (default month range, admin-only user filter, totals row) and `ApiKeyList` (create shows key once, revoke confirmation).
- **Hook script** (`node --test "tools/token-report/*.test.js"`): fixture log files covering each response counted once by `message.id`, subagent logs included, `<synthetic>` skipped, `-fast` suffix, Taipei date split across midnight, git remote normalization (https, ssh, none), pending queue retry and removal.
- `DatabaseScriptEncodingTests` covers the new SQL script's BOM.

## Out of Scope

- An admin page for `ModelPrice`. Prices are changed by SQL script.
- Billing accuracy. The cost is a **list-price estimate**: it ignores the higher Haiku 5.5 price for prompts over 100,000 tokens, the 1.1× price for US-only routing, negotiated discounts, and the fact that subscription plans don't pay per token.
- Rolling the hook out through organization-wide managed settings.
- Claude Code sessions in the cloud (their logs aren't on the developer's machine).
- Charts and per-session drill-down.
- Rate limiting the report endpoint.

## Further Notes

- Claude Code doesn't guarantee the `SessionEnd` hook runs (e.g. when the terminal is killed); the pending queue and `backfill.js` cover that.
- The session log format is internal to Claude Code and may change between versions. The parser should ignore unknown fields and lines it can't parse, and the fixtures should come from real logs.
- Local logs are deleted after 30 days by default (`cleanupPeriodDays`), which bounds what `backfill.js` can recover.
- Decision record: `docs/adr/0002-token-usage-session-reports-and-api-keys.md`. Glossary terms: *Session report*, *API key*, *List-price estimate*.
