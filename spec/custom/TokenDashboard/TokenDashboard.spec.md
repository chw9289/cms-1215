https://github.com/chw9289/cms-1215/issues/32

## Problem Statement

The Token usage page (#26, #28) lists each Session report's usage per Taipei date, project, model and Agent type, with cache tokens and a List-price estimate. It is a table of daily rows: it shows no trend, no breakdown and nothing unusual. A developer can't see how much the cache saved them, whether this month will cost more than the last, or which day spent far more than usual. An admin can't see where the team's spending goes without adding up rows by hand.

## Solution

A new page, **Token 使用量總覽 Token usage overview** (`/token-dashboard`), turns the same data into numbers, charts and automatic insights. It doesn't change the Token usage page (`/token-usages`), and the two pages link to each other, carrying the filters along.

From top to bottom:

1. A filter bar (presets 本月, 近 30 天, 近 90 天, 今年, 自訂; project; model; 使用者 for admins only) with a 看明細 → link.
2. A header line with the date range and the period it is compared with.
3. A KPI band: **Cache 淨節省** (Cache net savings, the main figure), this period's cost against the previous period, the month-end forecast, and total tokens with the cache hit rate.
4. A stacked bar chart of daily cost, split by model, project, agent type or user (admins), with a 7-day average line. Next to it is the list of insights.
5. Breakdowns: a donut by agent type, a table by project, and a ranking by user (admins only).
6. A heatmap of daily cost over the last 365 days.

Every amount is a List-price estimate and is labelled 估算. Insights come from five deterministic rules computed on the server. Clicking an insight, a heatmap cell or a bar segment opens the Token usage page filtered to the matching rows.

Design record: `docs/designs/token-usage-dashboard.md` (office-hours, eng review and design review, all approved 2026-12-17). Where this spec and the design differ, this spec wins.

## User Stories

1. As a developer, I want to see how much the cache saved me, after subtracting the cost of cache writes, so that I know whether caching is paying off.
2. As a developer, I want a negative saving shown as it is, with an explanation, so that I'm not told the cache saved money when it didn't.
3. As a developer, I want this period's cost compared with the previous period of the same length, so that I can see whether I'm spending more.
4. As a developer, I want a month-end forecast whenever the range includes today, compared with last month, so that I can see where the month is heading.
5. As a developer, I want the forecast slot to explain why it is empty when the range doesn't include today, so that I don't think something broke.
6. As a developer, I want a daily cost chart that I can split by model, project or agent type, with a 7-day average line, so that I can see trends and what they are made of.
7. As a developer, I want automatic insights (a spike, an unusual forecast, an expensive agent type, a change in cache hit rate, one dominant model), so that I don't have to look for them myself.
8. As a developer, I want to click an insight and land on the Token usage page showing the rows behind it, with the same total, so that I can find the cause.
9. As a developer, I want a heatmap of the last year, so that unusually expensive days stand out.
10. As a developer, I want the presets to be recomputed from today when I reopen a bookmarked or shared link the next day, so that 本月 still means this month.
11. As a developer, I want the page address to reflect my filters, so that going back, refreshing or sharing the link shows the same view.
12. As a developer, I want to jump from the Token usage page to the overview with the same range and filters, and back again, so that I can move between the overview and the detail.
13. As a developer, I want a clear empty state that points me to 我的 API 金鑰 when I have no usage yet, so that I know how to start.
14. As a developer, I want a warning listing the models that have no price, so that I know their savings are counted as $0.
15. As a developer, I want the old figures to stay on screen, faded, while a new query loads, and an older slow response never to overwrite a newer one, so that the page doesn't flicker or show stale data.
16. As a developer, I want a retry button when the first load fails, so that I can recover without reloading the page.
17. As a developer, I want the heatmap and the chart usable by keyboard and screen reader, with a table view of the chart, so that the page is accessible.
18. As an admin, I want to see everyone's usage or one person's, split by user in the chart and ranked in a table with each person's cache hit rate, so that I can see who spends what.
19. As an admin, I want non-admins to see only their own data on this page too, so that the own-data rule from #26 holds.
20. As a user without access to one of the pages, I want links to it hidden rather than leading to a "no permission" bounce, so that I never follow a dead link.

## Implementation Decisions

### Glossary

- New term **Cache net savings** (Cache 淨節省): what the cost would have been with every cached token priced as plain input, minus the actual List-price estimate. It already subtracts the premium paid for cache writes, so it can be negative. Avoid: cache savings (alone), cache discount.
- **Insight** (洞察): a one-line finding produced by a deterministic rule over the dashboard data, with a severity and an optional link to the matching detail rows. Not an LLM summary.

### API: `GET /api/token-usages/dashboard`

A new action on `TokenUsagesController`. It takes the JWT only (not the ApiKey scheme).

- Query: new class `TokenDashboardQuery` (`From`, `To`, `UserId`, `Project`, `Model`). There are no `agentType` or `groupByAgent` parameters.
- Validation and permissions are exactly those of `GET /api/token-usages`:
  - `from` and `to` are required.
  - `to >= from`.
  - The range is at most 366 days.
  - The messages are the same (`TokenUsageMessages`).
  - `userId` takes effect for admins only. For anyone else, the server uses the signed-in user.
  - These checks are moved into private methods of the controller that both actions share. `Get` behaves exactly as before.
- `project` matches anywhere in the name (`LIKE '%…%'`) and `model` must match exactly, as on `/token-usages`. With the same parameters, both pages select the same data and give the same totals. The rows can be grouped differently, because the dashboard queries with `GroupByAgent = true`.
- **Today** is the Taipei date from the injected `TimeProvider` (`TokenCost.TaipeiToday`).
- **Periods:**
  - `effectiveTo = min(to, today)`.
  - `N` is the number of days from `from` to `effectiveTo`.
  - The previous period is `prevFrom = from − N` to `prevTo = from − 1`.
- **Data access:** no new SQL. Everything goes through `ITokenUsageRepository`.
  1. `QueryAsync(GroupByAgent = true)` reads the analysis window `[W, to]` once.
     - `W = min(prevFrom, from − 28, first day of last month)`. The last term applies only when the forecast applies.
     - Everything except the heatmap comes from this read: KPIs, previous period, series, breakdowns, spike baselines, forecast and `dailyAvg7`.
     - The 366-day limit applies only to the `[from, to]` the user sends. The internal window can be up to 732 days.
  2. `QueryAsync(GroupByAgent = false)` reads `[today − 364, today]` for the heatmap only. It ignores the date filter but applies the user, project and model filters.
  3. `GetPricesAsync(models)` reads the prices of every model in the results.
- **Structure:**
  - A static, pure `TokenDashboardCalculator.Build(...)` takes `today` as a parameter.
  - A static `TokenInsights` holds the five rules as internal static methods.
  - DTOs go in `Models/TokenDashboard.cs`.
  - No new DI registrations.

Response:

```jsonc
{
  "from": "2026-12-01", "to": "2026-12-17", "effectiveTo": "2026-12-17",
  "prevFrom": "2026-11-14", "prevTo": "2026-11-30",
  "kpis": {
    "costUsd": 187.40, "prevCostUsd": 158.80, "costChangeRatio": 0.18,      // null when prevCostUsd is 0
    "tokensIn": 46900000, "outputTokens": 1300000,
    "cacheHitRate": 0.92, "prevCacheHitRate": 0.88, "cacheHitRateDelta": 0.04, // delta null when either rate is null
    "cacheSavingsUsd": 412.80, "noCacheCostUsd": 600.20,
    "forecast": { "monthEndCostUsd": 341, "lastMonthCostUsd": 243, "changeRatio": 0.40 } // null unless from ≤ today ≤ to
  },
  "series": {           // daily cost over [from, effectiveTo]; top 5 keys per dimension, the rest as "__other"
    "byModel": [{ "date": "2026-12-01", "key": "claude-opus-5-5", "costUsd": 4.2 }],
    "byProject": [], "byAgentType": [],
    "byUser": []        // null for non-admins
  },
  "dailyAvg7": [{ "date": "2026-12-01", "costUsd": 6.1 }],  // one per day of [from, effectiveTo]
  "breakdowns": {       // this period, full lists (no "__other")
    "byModel": [{ "key": "...", "costUsd": 0, "tokens": 0, "share": 0.0 }],
    "byProject": [],
    "byAgentType": [],  // also tokenShare and costShare
    "byUser": []        // null for non-admins; also cacheHitRate
  },
  "heatmap": [{ "date": "2025-12-18", "costUsd": 0 }],  // always 365 entries, missing days filled with 0
  "insights": [{
    "kind": "spike", "severity": "warning",             // warning | info | positive
    "message": "12/09 花費 $28.40，是前 28 天中位數的 4.2 倍；主要來自 cms · opus",
    "link": { "from": "2026-12-09", "to": "2026-12-09", "userId": null, "project": null, "model": null }
  }],
  "missingPriceModels": []
}
```

### Formulas

- **Tokens in** = Input + CacheWrite5m + CacheWrite1h + CacheRead. **Tokens** (breakdowns) = Tokens in + Output.
- **No-cache cost**, per row, at the price in effect on that row's `UsageDate` (`TokenCost.PriceOn`):
  `(Input + CW5m + CW1h + CacheRead) × InputPrice + Output × OutputPrice`.
  - A row whose model has no price counts its own `CostUsd` here, so its saving is 0.
  - The model is then listed in `missingPriceModels`.
- **Cache net savings** = no-cache cost − actual cost.
  - The actual cost is the stored `CostUsd`.
  - The result can be negative.
- **Cache hit rate** = CacheRead / Tokens in.
- **Month-end forecast**, only when `from ≤ today ≤ to`. It always looks at the calendar month of today, whatever the range:
  `cost from the 1st through today (including today so far) + (cost of today−7 … today−1) ÷ 7 × (days in month − today's day)`.
  - Days with no data count as $0.
  - The divisor is always 7.
  - `lastMonthCostUsd` is the whole previous calendar month.
  - All of these take the user, project and model filters.
- **`dailyAvg7`** for day d = cost of d−6 … d ÷ 7. Days with no data count as $0, and the values come from the analysis window.
- **Top 5** (series only): keys ranked by this period's total cost, highest first, ties by key in alphabetical order. The rest are summed into `__other`, and `__other` is left out when there are no more than 5 keys.
- **Breakdowns**: full lists, ordered by this period's cost, highest first, ties by key.
- **Null over zero**: every rate, share or ratio whose denominator is 0 is `null`, and the page shows "—". A rule that needs a null value doesn't fire.

### Insight rules (v1)

Each rule is a pure function that returns 0 or 1 insight.

- **Order:** by severity (warning, then info, then positive), then by rule order (the table's row order).
- **No cap:** five rules give at most five insights.
- **No insights:** the list is empty.

| kind | Fires when | severity | message / link |
|---|---|---|---|
| `spike` | For each day d in `[from, effectiveTo]`: `baseline = max(median of the 28 previous days' cost, $1)`. The median takes all 28 days, with days that have no data counted as $0. A day is skipped unless at least 7 of its 28 previous days have data. Fires when `cost(d) ≥ 3 × baseline`. | warning | It reports the day with the highest `cost(d) / baseline`; on a tie, the later day. The amount is the day's whole cost. "主要來自" names the day's top project and model, leaving out any dimension already filtered. The link is that day plus the current filters. |
| `forecast` | The forecast exists and `changeRatio` is not null, with `abs(changeRatio) ≥ 0.20`. | over → warning, under → positive | |
| `agentSkew` | Some agent type has `costShare − tokenShare ≥ 0.15`. Only types that cost more than their share of tokens count. | info | It reports the largest gap; on a tie, the first key alphabetically. Message: 「{agent} 只用了 {tokenShare}% 的 token，卻花了 {costShare}% 的錢」. |
| `cacheTrend` | `cacheHitRateDelta` is not null, with `abs ≥ 0.05`. | up → positive, down → warning | |
| `modelConcentration` | The top model's cost share is at least 0.70. It doesn't fire when a model filter is set. | info | It reports the most expensive model. |

### Database

- No schema change, no change to `vTokenUsageDaily`, and no change to the hook.
- `database/menu.sql` gets an idempotent entry:
  - Name: **Token 使用量總覽 / Token usage overview**.
  - Route: `/token-dashboard`.
  - Icon: `pi pi-chart-line`.
  - It sits in the same group as Token 使用量, just before it.
- Roles are granted the item through 選單權限 as usual.

### Localization

- Page and menu title: Token 使用量總覽 Token usage overview.
- Presets: 本月, 近 30 天, 近 90 天, 今年, 自訂. Links: 看明細 →, 看圖表 →.
- KPIs: Cache 淨節省 (a negative value reads −$X（cache 寫入成本高於節省）), 本期花費 (和上期同天數比), 月底預測 (when null: — with the note 選含今天的區間才會預測), Token 總量 / 命中率.
- Header line: {from} ~ {effectiveTo}（台北日期）・與上期 {prevFrom} ~ {prevTo} 比較. When `to` is after today, it adds （未來日期不計）.
- Empty states:
  - Chart: 這段期間沒有用量, with a hint pointing to 我的 API 金鑰.
  - Insights: 這段期間沒有值得注意的事.
- Missing prices: 以下模型沒有牌價，節省以 $0 計：{models}.
- First-load error: 無法載入用量資料, with a 重試 button.
- Project segment tooltip: 點擊會顯示當天全部專案的明細.
- Agent types are shown as on `/token-usages`: `main` → 主對話, `unknown` → 未知.

### Frontend

Follows `docs/feature-conventions.md`. Files go under `features/token-usages/`:

- `token-dashboard.model.ts`
- `token-dashboard.service.ts`
- `token-dashboard/token-dashboard.{ts,html,scss,spec.ts}`
- `token-dashboard.format.ts`

The route `/token-dashboard` is lazy-loaded and guarded by `menuGuard`.

- **Dependency:** `chart.js` with PrimeNG `ChartModule`. The pinned version is recorded in `docs/setup-notes.md`.
- **`MenuService.canOpen(route)`:** true for admins, or when the menu has loaded and contains the route.
  - `menuGuard` uses the same method.
  - Links to another page are shown only when it returns true: 看明細 →, 看圖表 →, and the API key hint.
  - When it is false, insights, heatmap cells and bars are not clickable.
- **URL as state:** the dashboard doesn't use sessionState.
  - **Writing:** after each change of filters, the page writes the query string with `router.navigate(..., { replaceUrl: true })`.
    - A preset writes `preset=month|30d|90d|ytd` and no dates.
    - 自訂 writes `from` and `to`.
    - Both also write `project`, `model`, and `userId` when an admin has picked a user.
  - **Reading:**
    - `preset` wins over dates.
    - Otherwise, `from` and `to` are used only if both are present and valid dates. They are marked as the first matching preset, in the order 本月 → 近 30 天 → 近 90 天 → 今年, or else as 自訂.
    - Otherwise the page starts with 本月 and no other filters.
    - A range with `to < from`, or longer than 366 days, is sent anyway, and the page shows the API's error.
  - **Preset dates** use the Taipei date in the browser, and every preset ends today:
    - 本月 = the 1st to today.
    - 近 30 天 = today−29 to today.
    - 近 90 天 = today−89 to today.
    - 今年 = 1 January to today.
    - Don't reuse `currentMonth()` from `token-usage-list.ts`: it ends on the last day of the month.
- **Links to `/token-usages`** come from one pure method, `linkFor(dateIndex, datasetKey | null)`. It starts from the current filters (`project`, `model`, `userId` when set), then adds:
  - An insight uses its `link`.
  - A heatmap cell, or a blank part of a bar, adds `from = to = that day`.
  - A bar segment adds that day plus, by dimension:
    - model: `model=<key>`.
    - agent type: `agentType=<key>&groupByAgent=true`.
    - user: `userId=<key>`.
    - project: nothing, because the project filter matches anywhere in the name.
    - `__other`: nothing.
  - 看明細 → adds the current range.
- **`TokenUsageList` reads query params**, which it doesn't today:
  - If `from` and `to` are both present and valid, the URL replaces the saved filters completely.
    - Any field missing from the URL is reset to its default: `agentType` null, `groupByAgent` false, and so on.
    - The page searches as usual, which saves the filters to sessionState.
    - It then clears the query string with `router.navigate([], { queryParams: {}, replaceUrl: true })`.
  - Otherwise it restores from sessionState as today.
  - On this page, `to < from` keeps the existing front-end `rangeError` and is not sent.
  - The page gains a 看圖表 → link carrying `from`, `to`, `project`, `model`, and `userId` for admins.
- **States:**
  - First load: PrimeNG skeletons.
  - Later queries:
    - The old content stays, at opacity 0.5 with `aria-busy="true"`.
    - The filter bar stays usable.
    - The previous request is unsubscribed, so a slow older response never overwrites a newer one.
  - Errors:
    - A failed first load shows an error card with 重試 where the KPI band goes. The usual toast still appears.
    - A failed later query keeps the old data.
  - Non-admins see no user dimension and no user ranking.
- **Layout and style** (from the design review; details in the design record):
  - The KPI band is one `page-card` with `grid-template-columns: 2fr 1fr 1fr 1fr`. The main figure is 2.4rem/700 and the others are 1.6rem/600.
  - Colours are Okabe-Ito `--chart-1..5`, defined as CSS variables in `token-dashboard.scss`, with `--chart-other` set to `#9CA3AF`.
    - Series take their colour by rank.
    - The 7-day line is `#1F2937`, dashed.
    - The heatmap uses 5 steps from `#EEF2F7` to `#0072B2`, scaled to the year's maximum.
  - Number formats (`token-dashboard.format.ts`):
    - Amounts: `$1,234.50`.
    - Tokens: `M` and `K` with one decimal.
    - Shares and changes: whole %, with ▲/▼ and a sign.
    - Hit-rate change: `pp`.
    - Null: —.
    - Digits use `tabular-nums`.
  - Responsive layout:
    - At 1200px and wider, the page follows the wireframe.
    - From 768 to 1199px:
      - The KPI band becomes 2×2, with the main figure on its own row.
      - Insights move below the chart.
    - Below 768px, everything is in a single column.
    - The heatmap has 12px cells and scrolls sideways, starting scrolled to the latest day.
- **Accessibility:**
  - The heatmap is `role="grid"` with a roving tabindex. Arrow keys move between cells, Enter opens the detail, and each cell has an `aria-label` such as 「2026-12-09，$41.20」.
  - The chart canvas has a summary `aria-label`.
  - A collapsible 以表格檢視 table lists each day's figures with links.
  - Severity is shown by an icon and text, not colour alone.
  - The focus ring is 2px `#0072B2`.

### Decisions taken while building the API

- When the whole range is in the future, `effectiveTo` is `from`, so the period always has at least one day.
- Series are sparse: a key has no point on a day it has no usage. The page fills those days with 0 when it stacks the bars.
- Rates, shares and ratios are rounded to 4 decimals and amounts to 6, as stored costs are.
- When the spike baseline is the $1 floor (median below $1), the message reads 「是基準 $1.00 的 X 倍」 instead of 「是前 28 天中位數的 X 倍」.
- Messages name models in full (`claude-opus-5-5`), not as the short names used in the examples above.
- Only `spike` insights carry a `link`; the other four rules return `link: null`.

## Testing Decisions

Tests check behaviour through public interfaces: HTTP endpoints, the calculator's and rules' inputs and outputs, service requests and component output. They don't test the canvas's hit detection.

- **Test clock:** `CMS.API.Tests/Infrastructure/TestClock : TimeProvider`.
  - `CmsApiFactory` replaces the registered `TimeProvider` with it.
  - It returns real time unless a test sets a Taipei date, so existing tests are unaffected.
  - No new NuGet package.
- **`TokenDashboardCalculatorTests`** (pure, `today` passed in):
  - Previous-period boundaries.
  - `effectiveTo` when `to > today`.
  - The window W:
    - N = 1.
    - N < 28, where spike baselines reach before `prevFrom`.
    - A range that doesn't start on the 1st.
  - Cache net savings:
    - A positive result.
    - A negative result.
    - A missing price, where the saving is 0 and the model is listed.
  - Forecast:
    - The 本月 default.
    - `from ≤ today ≤ to` true and false.
    - Last month 0, giving `changeRatio` null.
    - Blank days in the 7-day average.
  - Null over zero.
  - `costChangeRatio` and `cacheHitRateDelta`.
  - Top 5 with ties, and `__other` only when there are more than 5 keys.
  - Breakdowns with more than 6 keys, not truncated.
  - `dailyAvg7` over blank days.
  - The heatmap always has 365 entries.
- **`TokenInsightsTests`:**
  - Each of the five rules firing and not firing.
  - Spike edge cases:
    - Zero-cost days in the median.
    - The $1 floor.
    - The 7-days-with-data minimum.
    - A tied multiple goes to the later day.
    - "主要來自" leaves out filtered dimensions.
  - `agentSkew`:
    - Only types that cost more than their token share.
    - A tie goes to the first key alphabetically.
  - `modelConcentration` is suppressed by a model filter.
  - A rule needing a null value doesn't fire.
  - Ordering by severity, then rule order.
- **`TokenDashboardEndpointTests`** (`WebApplicationFactory`, `FakeTokenUsageRepository`, `TestClock`):
  - 401 without a JWT. The ApiKey scheme is rejected.
  - 400 for a missing `from`/`to`, for `to < from`, and for 367 days. 366 days is accepted.
  - A non-admin's `userId` is ignored, and `byUser` is null for them.
  - An admin sees everyone's data, or one person's.
  - Date boundaries with a fixed clock: 1 January, the last day of a month, before 08:00 Taipei time.
  - The dashboard's totals equal `/api/token-usages` totals for the same parameters.
  - The existing `TokenUsagesControllerTests` still pass unchanged, which guards the refactor.
- **Frontend** (Karma/Jasmine):
  - `TokenDashboardService` spec: request parameters.
  - `MenuService.canOpen` spec, and the guard still behaves the same.
  - `token-dashboard.format` spec.
  - `TokenDashboard` spec:
    - Admin and non-admin layouts.
    - Preset dates, including reopening a 本月 link the next day.
    - The January overlap of 本月 and 今年 is marked 本月.
    - URL reading:
      - `preset` wins over dates.
      - A single or invalid date falls back to 本月.
      - A range ending on the last day of the month is marked 自訂 and still gets a forecast.
    - URL writing.
    - Switching the chart dimension.
    - `linkFor` for each dimension: the project dimension and `__other` add nothing, and `userId` is carried.
    - Links hidden when `canOpen` is false.
    - The project-dimension tooltip line.
    - States:
      - Empty.
      - Forecast null.
      - Missing prices.
      - First-load error with retry.
      - Refetch fading, and a stale response ignored.
    - Heatmap keyboard navigation and `aria-label`s.
  - `TokenUsageList` spec:
    - The URL replaces saved filters and resets missing fields.
    - The query string is cleared after it is read.
    - With no `from`/`to`, filters are restored from session.
    - `to < from` shows `rangeError`.
    - 看圖表 → carries the filters and is hidden when `canOpen` is false.
    - The existing cases still pass.
- `dotnet test src/CMS.sln` and `npx ng test --watch=false --browsers=ChromeHeadless` both pass.

## Out of Scope

- An `agentType` filter or a split-by-agent toggle on the dashboard: it always computes with agent types.
- A dedicated per-day SQL query for the heatmap. It is recorded in `TODOS.md` (P3), to do after launch if loading is slow.
- Keeping the URL in sync on `/token-usages`: that page reads its URL once, then clears it.
- A "switch to a cheaper model could save $X" insight, and LLM-generated insights.
- A warning when a `ModelPrice` row changed after a Session report was stored (savings and `CostUsd` can then use different prices).
- A "Token Wrapped" style recap.
- Schema, view or hook changes.

## Further Notes

- **Order of work** (design record, Implementation Tasks T1–T10):
  - Backend: T1 test clock → T2 controller refactor and `TokenDashboardQuery` → T3 calculator → T4 insights → T5 endpoint.
  - Frontend: T6 chart.js, service, model and `canOpen` → T7 the dashboard page → T8 `TokenUsageList`.
  - Then T9: menu entry and docs (`src/README.md`, the GLOSSARY entry for Cache net savings).
  - The backend and the front end can be built in parallel, against the response contract above.
- Deployment: rerun `database/menu.sql`, then grant the new menu item to roles under 選單權限.
- Success check, by 2026-12-24:
  - With real data, `/token-dashboard` shows Cache net savings and a forecast, and at least one insight fires.
  - If it is a spike, following its link gives a `/token-usages` total within $0.01 of the insight's amount.
- Builds on #26 (`spec/token-usage/TokenUsage.md`), #28 (`spec/custom/AgentTokenUsage/AgentTokenUsage.spec.md`) and ADR 0002. No new ADR is needed unless the insight rules are later reused elsewhere, for example in a weekly email.
