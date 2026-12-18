# Glossary

Domain terms used in this codebase, its specs and its tickets. Use these words; avoid the listed synonyms.

## Menu

**Menu group** (選單群組) — A heading in the sidebar that holds Menu items, e.g. 課程管理 Course. Has a Chinese and
an English label, an optional icon, a display order and an active flag. Has no route of its own. A Menu group is
shown to a user only when at least one of its Menu items is visible to them.
_Avoid_: section, category, nav group, parent menu.

**Menu item** (選單項目) — One sidebar link to a page, inside exactly one Menu group. Has Chinese and English labels,
a route (one path segment, e.g. `/courses`, unique), an optional icon, a display order and an active flag. Its route
also covers the page's sub-routes (`/courses/new`, `/courses/5/edit`).
_Avoid_: menu entry (fine in prose for "group or item"), link, page, function.

**Menu grant** (選單權限) — Permission for an AppRole to see one Menu item (a row in `AppRoleMenuItem`). A user sees
the union of the Menu grants of all their roles; there are no deny rules. The Admin role needs no Menu grants: it
sees every active Menu item. Menu grants are UI authorization only (see ADR 0001).
_Avoid_: permission, privilege, access right, menu authorization (that is the name of the Admin page).

**Inactive** — A Menu group or Menu item with its active flag off: hidden from everyone, Admin included, while its
Menu grants are kept. Use it to take an entry out of the menu temporarily instead of deleting it.
_Avoid_: disabled, hidden, archived.

## Token usage

**Session report** (工作階段回報) — What the Claude Code hook sends when a session ends: the session's token usage,
split by Taipei date, model and Agent type, for one project. Stored as `TokenUsage` rows. A new Session report for the same
session replaces the stored one, so a resumed session or a retry never counts twice (see ADR 0002).
_Avoid_: usage upload, token log, daily report (the daily figures are a view over Session reports).

**Agent type** (代理類型) — Who used the tokens in a Claude Code session: `main` (shown as 主對話) for the main
conversation, otherwise the subagent's type as Claude Code records it (`Explore`, `general-purpose`, a custom agent's
name, ...), or `unknown` when that isn't recorded. Usage reported before agent types existed is all `main`.
_Avoid_: agent name (a forked skill's agent has a name such as `code-review` but its type is `general-purpose`),
subagent id (one per run, not a category).

**API key** (API 金鑰) — A personal secret a user creates on 我的 API 金鑰 for one machine, so the hook can send
Session reports without signing in. Accepted only by the Session report endpoint; shown once, stored as a hash;
revoked keys stay listed.
_Avoid_: token (that is the JWT, or the unit of model usage), access key, password.

**List-price estimate** (牌價估算) — The cost of a Session report computed from `ModelPrice`, Anthropic's published
per-token prices. Not what is billed: it ignores discounts, subscription plans and some price modifiers.
_Avoid_: cost (alone), bill, spend.

**Cache net savings** (Cache 淨節省) — What a period would have cost with every cached token priced as plain input,
minus its List-price estimate. It already subtracts the premium paid for cache writes, so it can be negative. A model
without a price counts a saving of 0.
_Avoid_: cache savings (alone), cache discount.

**Insight** (洞察) — A one-line finding on Token 使用量總覽 produced by a fixed rule over the usage figures (a spike,
the month-end forecast, an agent type costing more than its share of tokens, a cache hit rate change, one dominant
model). Not written by a model.
_Avoid_: alert, AI summary.
