# CMS

| Project | Stack | Local URL |
|---|---|---|
| `CMS.API` | .NET 9 Web API, Dapper, Swashbuckle | http://localhost:5000 (Swagger: `/swagger`) |
| `CMS.API.Tests` | xUnit + WebApplicationFactory | — |
| `CMS.NG` | Angular 20 (standalone), PrimeNG 20 | http://localhost:4200 |

## Run

```powershell
# API (needs SQL Server Express with the CMS database; see appsettings.json)
dotnet run --project src/CMS.API

# Frontend (calls the API directly via src/environments/environment.development.ts — no proxy)
cd src/CMS.NG; npm start
```

## Test

```powershell
dotnet test src/CMS.sln          # backend: endpoint tests against an in-memory repository (no DB needed)
cd src/CMS.NG; npm test          # frontend: Karma + Jasmine (ng test)
```

## Layout

- Backend: `Models/{Table}.cs | {Table}Request.cs | {Table}Query.cs`, `Repositories/I{Table}Repository.cs + {Table}Repository.cs`, `Controllers/{Tables}Controller.cs`, lookups at `/api/lookups/{plural}`.
- Frontend: `src/app/features/{table-plural}/{table}-list|detail|form/`, shared code in `src/app/core/`.
- TS path aliases: `@env/*` (environments), `@core/*`, `@features/*`.
- Sidebar menu: built from the database (`database/menu.sql`), filtered per role by `GET /api/menu-groups/mine`; see `docs/feature-conventions.md` (Layout → Menu item).

## Error logging

Errors from both the API and the Angular app go to one daily file, `src/CMS.API/logs/cms-<yyyyMMdd>.log` (gitignored, last 30 days kept). The console still shows everything. See `docs/setup-notes.md` (Logging and errors) for the settings.

- API: `Services/GlobalExceptionHandler.cs` logs every unhandled exception with method, path, userId and trace id. The caller gets a 500 problem+json that carries only the `traceId`, to search the log for.
- Angular: `core/errors/global-error-handler.ts` is the app's `ErrorHandler`. It still writes to the browser console, and `ClientErrorService` sends the error to `POST /api/client-errors`, which logs it as `Client error at <route> by <userId>`.
  - Covers errors in templates, lifecycle hooks, subscriptions without an error callback, window errors and unhandled promise rejections.
  - Signed-in users only. Errors before login stay in the browser console.
  - Not sent: failed API calls (the API logs its own 500s, and the rest already show a toast).
  - Limits: the same error once per 10 s, at most 20 per page load.
  - Reports skip the HTTP interceptors, so a report that fails is dropped without a toast or a sign-out.
- Your own code: `ILogger<T>.LogError(ex, ...)` in the API, or `inject(ClientErrorService).report(err)` in Angular for an error you catch but still want logged.

## Features

### AppRole — 系統管理 Admin › 角色 AppRole

- Admin only (API and page): `/api/app-roles` and `/api/app-users` assign roles. `/api/lookups/*` stay open to every signed-in user.

- API: `GET /api/app-roles`, `POST /api/app-roles/query`, `GET /api/app-roles/{pkid}`, `POST /api/app-roles`, `PUT /api/app-roles` (pkid in body), `DELETE /api/app-roles/{pkid}`; `GET /api/lookups/app-users`.
- `RoleId` is the table's natural PK and the FK target of `AppUserRole`, so it can be set on create only. Duplicate `RoleId` returns 409.
- Assigned users (`AppUserRole`, n-n) are edited with a multiselect and saved delete-then-reinsert in the same transaction as the role.
- Delete removes the role's `AppUserRole` rows first.

### Course sheet PDF — 課程管理 Course › 課程明細 › 下載 PDF

- Design, library spike and decisions: `docs/designs/course-pdf-download.md`.
- API: `GET /api/courses/{pkid}/pdf` (any signed-in user; any publish status; 404 unknown pkid) returns the 課程簡章 as `application/pdf`.
- What customers see is decided in one place, `CourseSheet.From` (`Models/CourseSheet.cs`): title, official title, partner, 時數 / 定價 / 點數, the six content texts, the public link (QR code). `CourseSheetPdfRenderer` only ever gets a `CourseSheet`. To show another field, add it there and to `CourseSheetTests`.
- Renderer: PDFsharp with the bundled Noto Sans TC (`src/CMS.API/Fonts`, embedded in the assembly, SIL OFL). Wrapping and page breaks are hand-written (PDFsharp draws single lines). A character the font lacks is drawn as □ and logged as a warning with the course pkid.
- Public course link: `CourseLink.Show` (site address in `PublicSite:BaseUrl`) and Angular's `courseShowUrl` are two copies of one rule, pinned to the same example links in `CourseLinkTests` and `course-detail.spec.ts`.
- Angular: `CourseService.downloadPdf`, 下載 PDF on `CourseDetail`; the file is named `<課程名稱>.pdf` by the browser side (`safeFileName`, `saveBlob` in `@core/utils/download`).

### Menu — 系統管理 Admin › 選單管理 Menu / 選單權限 Menu Auth

- Schema + seed: `database/menu.sql` (`MenuGroup`, `MenuItem`, `AppRoleMenuItem`); safe to re-run. Spec: `spec/menu/menu.spec.md`; decision: `docs/adr/0001-menu-grants-are-ui-authorization.md`.
- API: `GET /api/menu-groups/mine` (signed in: the caller's menu); Admin only: `GET|POST /api/menu-groups`, `PUT|DELETE /api/menu-groups/{pkid}`, `PUT /api/menu-groups/order`, `PUT /api/menu-groups/{pkid}/item-order`, `POST /api/menu-items`, `PUT|DELETE /api/menu-items/{pkid}`, `GET|PUT /api/app-roles/{pkid}/menu-items`.
- Angular: `MenuService` (sidebar), `menuGuard` / `landingGuard` (`core/guards/menu.guard.ts`), pages `/menu-groups` (editor) and `/menu-authorizations` (grants), both Admin-only.

### Token usage — 首頁 Home › Token 使用量總覽 Token usage overview / Token 使用量 Token usage / 我的 API 金鑰 My API keys

- Schema + price seed: `database/token-usage.sql` (`AppUserApiKey`, `ModelPrice`, `TokenUsage`, view `vTokenUsageDaily`); safe to re-run. Menu items in `database/menu.sql` (no grants: grant them to roles on 選單權限). Spec: `spec/token-usage/TokenUsage.md` (#26); decision: `docs/adr/0002-token-usage-session-reports-and-api-keys.md`. Usage by Agent type: spec `spec/custom/AgentTokenUsage/AgentTokenUsage.spec.md` (#28). Dashboard: spec `spec/custom/TokenDashboard/TokenDashboard.spec.md` (#32), design record `docs/designs/token-usage-dashboard.md`.
- Hook: `tools/token-report` (Node SessionEnd hook + `backfill.js`; setup in its README). Tests: `node --test "tools/token-report/*.test.js"`.
- API:
  - `PUT /api/token-usage-reports/{sessionId}`: **API key only** (`X-Api-Key`, scheme `ApiKey`). Replaces the session's rows; cost from `ModelPrice` on each usage date. Each entry's optional `agentType` defaults to `main` (hooks from before #28). 400 validation, 401 bad or revoked key or inactive user, 409 session of another user.
  - `GET|POST /api/api-keys`, `DELETE /api/api-keys/{pkid}` (revoke): the caller's own keys; the full key only in the POST response; at most 10 active.
  - `GET /api/token-usages?from=&to=&userId=&project=&model=&agentType=&groupByAgent=`: daily rows + totals, summed over agent types unless `groupByAgent=true`; `userId` honoured for Admins only, everyone else gets their own rows. `GET /api/lookups/models`; `GET /api/lookups/agent-types` (Admins: everyone's; others: their own).
  - `GET /api/token-usages/dashboard?from=&to=&userId=&project=&model=`: Token 使用量總覽, same range and own-data rules as above. KPIs against the previous period of the same length (up to today), Cache net savings, month-end forecast (when the range includes today), daily series (top 5 + `__other`) with a 7-day average, breakdowns, a 365-day heatmap and five insight rules. Computed by `TokenDashboardCalculator` / `TokenInsights` (pure; today from `TimeProvider`, pinned in tests with `TestClock`); no new SQL.
- Angular: `/token-dashboard` (`TokenDashboard`; filters in the URL as `preset` or `from`/`to`, charts with `chart.js`), `/token-usages` (`TokenUsageList`; 代理 filter and 依代理分組 toggle; takes filters from a URL once, then clears it), `/api-keys` (`ApiKeyList`). Links between pages show only when `MenuService.canOpen` allows the target.
