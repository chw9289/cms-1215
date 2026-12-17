https://github.com/chw9289/cms-1215/issues/28

## Problem Statement

The Token usage page (#26) counts a subagent's tokens in the session that launched it, under the subagent's model. That keeps sessions from being undercounted, but it hides where the tokens went. A developer who launches an Explore agent to search the code, or a general-purpose agent to run `/code-review`, can't see what that agent cost next to the main conversation. An admin can't tell whether a team's spending comes from the developers' own conversations or from the agents they launch, so nobody can tell which agents are worth their cost, or whether a custom agent is burning tokens.

## Solution

Every **Session report** is split by **Agent type** as well as by Taipei date and model. The main conversation is reported as `main`. Each subagent is reported under its own type (`Explore`, `Plan`, `general-purpose`, `claude-code-guide`, or the name of a custom agent), as Claude Code records it next to the subagent's log.

The Token usage page gains an **代理** (agent) filter and a **依代理分組** (split by agent) toggle. With the toggle off, the page looks and adds up exactly as it does today. With it on, each row is split into one row per agent type, with an extra 代理 column. Totals are the same either way.

Hooks installed before this change keep working: a report without agent types is stored as `main`.

## User Stories

1. As a developer, I want my subagents' tokens reported under their agent type, so that I can see what each kind of agent costs me.
2. As a developer, I want the main conversation's tokens reported as `main`, so that I can compare my own conversation with the agents it launches.
3. As a developer, I want a custom agent I wrote reported under its own name, so that I can see whether it is worth its cost.
4. As a developer, I want an agent that ran under a forked skill (e.g. `/code-review`) reported under the agent type it ran as, so that every subagent is counted under some type.
5. As a developer, I want a subagent launched by another subagent reported under its own type, so that nested agents aren't added to their parent's type.
6. As a developer, I want a subagent whose metadata is missing or unreadable still counted, under `unknown`, so that no usage is lost.
7. As a developer, I want a subagent that used a different model to be reported under both its agent type and its model, so that per-model prices stay right.
8. As a developer, I want a subagent that ran past midnight to count toward both Taipei dates, so that daily totals stay correct.
9. As a developer, I want my existing hook installation to keep working after the API is upgraded, so that I don't lose usage before I update the script.
10. As a developer, I want to update the hook by pulling the repo, with no new setup or environment variables, so that the change costs me nothing.
11. As a developer, I want to run the existing backfill command to re-send my recent sessions split by agent, so that the last 30 days show the breakdown too.
12. As a developer, I want the Token usage page to look the same as before unless I turn on 依代理分組, so that the default view stays compact.
13. As a developer, I want to turn on 依代理分組 and see one row per user + date + project + model + agent type, so that I can see the breakdown.
14. As a developer, I want the 代理 column shown only when the toggle is on, so that the table isn't cluttered otherwise.
15. As a developer, I want to filter the page to one agent type, so that I can see, e.g., only Explore usage over a month.
16. As a developer, I want the agent filter's dropdown to list only agent types I can actually see, so that the list is short and relevant.
17. As a developer, I want `main` shown as 主對話 on the page, so that the main conversation is easy to recognise.
18. As a developer, I want the totals row to be the same whether or not the page is split by agent, so that the toggle never changes what I'm told I spent.
19. As a developer, I want the agent filter and the toggle remembered for my browser session along with the other filters, so that I don't set them again after navigating away.
20. As an admin, I want to filter by user and by agent type together, so that I can see one person's agent usage.
21. As an admin, I want to split all users' usage by agent type for a date range, so that I can see how much of the team's spending goes to agents.
22. As an admin, I want a non-admin to still see only their own rows, with or without the agent split, so that the own-data rule from #26 holds.
23. As an admin, I want a report repeated or resent after this change to replace the session's earlier rows, including rows stored before agent types existed, so that nothing is counted twice.
24. As an admin, I want usage stored before this change to show as `main`, so that old totals stay where they were until a session is reported again.
25. As an admin, I want a report with two entries for the same date, model and agent type rejected, so that the data stays unambiguous.
26. As an admin, I want an agent type that is too long or blank rejected with a field-specific message, so that bad hook versions are caught.

## Implementation Decisions

### Glossary

- New term **Agent type** (代理類型): who used the tokens in a Claude Code session. `main` for the main conversation, otherwise the subagent's type as Claude Code records it (`Explore`, `general-purpose`, a custom agent's name, ...). Avoid: agent name (a forked skill's agent has a name such as `code-review` but its type is `general-purpose`), subagent id (one per run, not a category).
- **Session report**: now split by Taipei date, model **and Agent type**.

### Hook script (`tools/token-report`)

- Buckets are keyed by (Taipei date, model, agent type) instead of (Taipei date, model). Every other rule from #26 is unchanged: each response counted once by `message.id`, `<synthetic>` skipped, `-fast` suffix, all-zero buckets dropped, session with no buckets not sent.
- The main transcript's responses get agent type `main`.
- Each `subagents/agent-<id>.jsonl` takes its agent type from the `agentType` field of the sibling `agent-<id>.meta.json`, trimmed. If the meta file is missing, can't be parsed, or has no `agentType`, the type is `unknown`. Real logs today show `Explore`, `general-purpose`, `claude-code-guide` and `statusline-setup`; custom agents use their own names.
- Forked-skill agents (those with an extra `agent-<id>.forked-skill.json`) are ordinary subagents: their type comes from the meta file like any other. The skill name is not used.
- Nested subagents sit in the same `subagents` folder and are counted under their own type, not their parent's.
- Files in `subagents` other than `agent-*.jsonl` (e.g. the `model-calls` folder) stay ignored, as today.
- Each usage entry sent gains `agentType`.
- No new configuration. The backfill command needs no change: resending a session replaces its rows (ADR 0002), so `backfill.js --days 30` splits the last 30 days by agent.

### API

**`PUT /api/token-usage-reports/{sessionId}`**

- Each `usage` entry gains an optional `agentType` string. Missing or null means `main`, so hooks installed before this change keep working unchanged.
- Validation, each a 400 `ValidationProblemDetails` field error in Traditional Chinese:
  - `agentType`, when present: not blank after trimming, at most 100 characters. Stored trimmed.
  - `usage`: no two entries with the same `usageDate` + `model` + `agentType` (with missing treated as `main`). This replaces the current `usageDate` + `model` rule.
- Everything else is unchanged: authentication by `X-Api-Key` only, 409 when the session belongs to another user, and in one serializable transaction delete all of the session's rows and insert the new ones (so rows stored before this change, all `main`, are replaced cleanly). Pricing uses the model only; agent type doesn't affect cost.

**`GET /api/token-usages`**: two new query parameters:

- `agentType`: exact match.
- `groupByAgent`: boolean, default `false`. When `false`, rows are summed per user + date + project + model exactly as today, and each row's `agentType` is `null`. When `true`, rows are per user + date + project + model + agent type.
- Order: `UsageDate DESC, UserId, Project, Model`, then `AgentType` (with `main` first) when grouped.
- `totals` is the sum over the filtered rows and doesn't depend on `groupByAgent`.
- The own-data rule is unchanged: for non-admins `userId` is ignored and the server filters on the signed-in user.

**`GET /api/lookups/agent-types`**: distinct `AgentType` values from `TokenUsage`, `main` first and then by name. For non-admins, only from their own rows; for admins, from all rows. Requires the JWT like the other lookups.

### Database

Changes appended to the existing token usage SQL script, idempotent, UTF-8 with BOM, run with `sqlcmd` like the other scripts:

- `TokenUsage.AgentType` `nvarchar(100) NOT NULL`, default constraint `DF_TokenUsage_AgentType` = `'main'`. Existing rows become `main`.
- Unique index `IX_TokenUsage_SessionDateModel` is dropped and replaced by `IX_TokenUsage_SessionDateModelAgent` on `(SessionId, UsageDate, Model, AgentType)`.
- `IX_TokenUsage_DateUser` is rebuilt to also include `AgentType`.
- `vTokenUsageDaily` gains `AgentType` in its select list and `GROUP BY`. The API sums over it when `groupByAgent` is `false`.

No change to `AppUserApiKey`, `ModelPrice` or the menu.

### Localization

- `TokenUsage.AgentType`: 代理類型 (page column header: 代理).
- Display values: `main` → 主對話; `unknown` → 未知; every other value shown as stored.
- Toggle: 依代理分組.
- Validation messages, e.g. `代理類型不可空白`, `代理類型不可超過 100 個字元`, `同一日期、模型與代理類型只能出現一次`.

### Frontend

Follows `docs/feature-conventions.md`.

- `TokenUsageService`: sends `agentType` and `groupByAgent`; new lookup call for agent types. The `TokenUsageDaily` model gains `agentType: string | null`.
- `TokenUsageList`:
  - New filter 代理, a dropdown from `/api/lookups/agent-types`, showing display values (主對話 etc.).
  - New toggle 依代理分組 (off by default).
  - Both saved with the other filters in the existing session-storage entry; a saved entry without them (from before this change) loads with no agent filter and the toggle off.
  - The 代理 column appears after 模型 only when the toggle is on.
  - Totals row and the expandable input breakdown are unchanged.

## Testing Decisions

Good tests check behaviour through the public interface (the hook's report output, HTTP endpoints, component output), not implementation details. All tests sit at the existing seams; no new seams.

- **Hook script** (`node --test "tools/token-report/*.test.js"`), through `buildReport` / `summarize` with fixture log folders built from real logs:
  - Main transcript → `main`; subagents → the `agentType` from their meta file.
  - Two subagents of the same type in one session are summed into one bucket; two of different types stay separate.
  - Missing, unparsable, or type-less meta → `unknown`.
  - Forked-skill agent → its meta `agentType`, not the skill name.
  - Subagent on a different model → its own (date, model, agent type) bucket.
  - Subagent crossing Taipei midnight → two buckets.
  - The existing rules (count each `message.id` once, `<synthetic>`, `-fast`) still hold per agent type.
  - Prior art: the current `lib.test.js` fixtures.
- **Backend** (`CMS.API.Tests`, `WebApplicationFactory`, in-memory fakes, no DB). Extend `FakeTokenUsageRepository` to store and group by `AgentType`.
  - `TokenUsageReportsControllerTests`: entry without `agentType` stored as `main`; blank or 101-character `agentType` → 400 on that field; duplicate date + model + agent type → 400; same date + model with different agent types accepted; a new report replaces rows stored before (all `main`) without leaving any behind.
  - `TokenUsagesControllerTests`: `groupByAgent=false` gives the same rows and totals as before; `groupByAgent=true` splits rows with the same totals; `agentType` filter; non-admin can't see others' rows with either setting.
  - Lookups: `agent-types` returns `main` first; non-admin sees only their own types.
  - `DatabaseScriptEncodingTests` still covers the changed script's BOM.
  - Prior art: the existing tests from #26.
- **Frontend** (Karma/Jasmine): `TokenUsageService` spec sends the two new parameters and calls the lookup; `TokenUsageList` spec: the 代理 column only with the toggle on, `main` shown as 主對話, filters restored from session storage including an older saved entry without the new fields.

## Out of Scope

- Splitting usage by skill, plugin or slash command (the logs carry `attributionSkill` / `attributionPlugin`, but this spec reports only agent type).
- Per-run drill-down (one row per individual subagent run or `agentId`).
- Counting the `subagents/model-calls` logs (internal calls such as compaction); they stay ignored as in #26.
- Usage from Claude Code cloud sessions, the Agent SDK or the Claude API.
- Splitting usage stored before this change for sessions whose local logs are already deleted: those stay `main`.
- Charts.

## Further Notes

- The `agent-<id>.meta.json` format is internal to Claude Code and may change. The parser reads only `agentType`, ignores unknown fields, and falls back to `unknown` rather than failing the report.
- After the API is deployed, developers update the hook by pulling the repo and may run `node tools/token-report/backfill.js --days 30` to split recent sessions. Until a session is reported again, all its usage shows as `main`, which under-reports agents and over-reports `main` for that period.
- Builds on #26 (`spec/token-usage/TokenUsage.md`) and ADR 0002. The replace-per-session rule is what makes the migration safe; no new ADR is needed.
