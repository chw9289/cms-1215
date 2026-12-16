# Feature Conventions

Read before adding or changing a feature. Base rules: `spec/code-gen.convention.md`.
Where this file and that one differ, this file reflects the actual code.

## Specs

- Follow `spec/feature-spec.template.md`; save as `spec/{sub-system}/{Table}.md`.
- `spec/ui-sample-*.png` are style references only.

## Keys

- Routes always use the surrogate `pkid` (`{id:int}`), even when the SQL PK is a string natural key —
  so services need no `encodeURIComponent`.
- Natural-key columns that are FK targets (`AppRole.RoleId`, `AppUser.UserId`) are set on create only:
  disabled in the edit form, excluded from UPDATE, duplicate → 409.

## Layout

- Model + service live with the feature: `features/{plural}/{entity}.model.ts`, `{entity}.service.ts`
  (not `core/models`). Shared dropdown lists: `core/services/lookup.service.ts`.
- Sidebar: add the entry to `navGroups` in `src/app/app.ts` (`app.html` renders from it).
- Routes: `app.routes.ts`, lazy `loadComponent`, `new` before `:id`.

## Reference implementations

- `app-roles` / `app-users` — string natural key, n-n via `AppUserRole`, query-param filter (`?roleId=`).
- `courses` — FK lookups, bool + date-range filters, incoming query params from parent pages.

## Patterns

- No RowAudit infrastructure exists yet: skip audit logging and `RowAuditBadgeComponent`.
- Delete confirm: `確定要刪除主代碼 <b>${pkid}</b>「${escapeHtml(name)}」？` (`@core/utils/html`).
- API `datetime` arrives without a zone (stored UTC): append `'Z'` before formatting. Date-only values use
  `toIsoDate` / `parseIsoDate` from `@core/utils/date.util` (never `toISOString()`).
- List session keys: `{entity}-list-filters`, `{entity}-list-sort`, `{entity}-list-page` (`@core/utils/session-state`).

## Auth

- API: every endpoint requires a JWT (fallback policy); only `POST /api/auth/login` is `[AllowAnonymous]` (on the action, not the controller). The current user comes from the `userId` claim (`AccessTokenService.UserIdClaim`), never from the body — see `PUT /api/auth/profile`. Self-service errors the client must not treat as an expired session (e.g. a wrong current password in `POST /api/auth/change-password`) are 400, never 401 — any 401 signs the Angular app out. Password complexity lives in `PasswordPolicy` (API) and `isPasswordComplex` (Angular); keep them in step. Signing key: SysConfig `appConfig.symmetricSecurityKey` (>= 32 chars), read per request.
- API tests: `CmsApiFactory` signs requests in via `TestAuthHandler`; use `new CmsApiFactory { UseRealJwt = true }` to exercise real tokens.
- Angular: new routes go inside `protectedRoutes` in `app.routes.ts` (guarded by `authGuard`); `authInterceptor` adds the bearer token to `environment.apiUrl` calls, so services need nothing extra.
- Angular session: the login profile lives in sessionStorage (per tab); logout and any 401 clear all of sessionStorage.
- Sidebar: a `NavGroup` with `requiredRole` shows only to users holding that role claim (系統管理 Admin → `Admin`). This hides menus only. Admin-only API actions use `[Authorize(Policy = AuthPolicies.Admin)]` (role claim `Admin`, any case; non-Admin → 403), e.g. `POST /api/auth/reset-password`; in Angular gate the matching button with `auth.hasRole(ADMIN_ROLE)` (`@core/services/auth.service`). Other endpoints do not check roles yet.

## Tests

- Backend: add `Fake{Entity}Repository` in `CMS.API.Tests/Infrastructure` and register it in `CmsApiFactory`
  (no Moq, no DB). One `{Plural}ControllerTests.cs` per feature covering list/filter, get (found/404),
  create (201/400/409), update (204/404/400), delete (204/404).
- Frontend: component specs use `provideTestingDefaults()` and `clickPButton()` from `@core/testing/test-providers`;
  service specs use `provideHttpClientTesting()`.
