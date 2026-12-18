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
- Menu item: the sidebar is built from the database (`MenuGroup` / `MenuItem`, see `GLOSSARY.md`). Give a new
  feature its menu item by appending an insert to `database/menu.sql`, below "Menu items added after the initial
  seed", in the same shape as the 選單管理 / 選單權限 rows there: `IF NOT EXISTS` on `Route`, the group found by an
  existing item's route (or its `LabelEn`), `DisplayOrder` = last in the group, no grants. `Route` is the feature's
  first URL segment (`/course-groups`); it covers `/new`, `/:id`, `/:id/edit`. A new group goes in the same way,
  `IF NOT EXISTS` on `LabelEn`. The item is Admin-only until an Admin grants it to roles on 選單權限.
- Routes: `app.routes.ts`, lazy `loadComponent`, `new` before `:id`.

## Reference implementations

- `app-roles` / `app-users` — string natural key, n-n via `AppUserRole`, query-param filter (`?roleId=`).
- `courses` — FK lookups, bool + date-range filters, incoming query params from parent pages.

## Patterns

- No RowAudit infrastructure exists yet: skip audit logging and `RowAuditBadgeComponent`.
- Delete → 409 when referenced: check the schema's FKs. A child FK with `ON DELETE CASCADE` (e.g. `Course` → `CourseGroup`) never raises 547, so test for referencing rows before the DELETE; catch 547 for the rest.
- n-n ids from the request (`RoleIds`, `UserIds`): validate they exist (400 on the list field), so a typo is never a 547 / 500.
- Check-then-write races: the controller's checks give the friendly 400 / 409, but another user can change data before the write. Wrap writes that hit a unique key or FK in `SqlErrors.TranslateAsync` (→ `DuplicateKeyException` / `ReferenceMissingException`) and map those to the same 409 / 400.
- Lists that re-query on filter changes keep the `Subscription` and unsubscribe it before the next query, so a slow older answer never replaces a newer one.
- Delete confirm: `確定要刪除主代碼 <b>${pkid}</b>「${escapeHtml(name)}」？` (`@core/utils/html`).
- API `datetime` arrives without a zone (stored UTC): append `'Z'` before formatting. Date-only values use
  `toIsoDate` / `parseIsoDate` from `@core/utils/date.util` (never `toISOString()`).
  Filtering a UTC `datetime` by the user's days: send instants, `[local midnight of From, local midnight of To + 1)`
  (`AppUserQuery.PasswordUpdatedFrom/Before`, built in `AppUserService.query()`), and compare in UTC.
- List session keys: `{entity}-list-filters`, `{entity}-list-sort`, `{entity}-list-page` (`@core/utils/session-state`).

## Auth

- API endpoints:
  - Every endpoint requires a JWT (fallback policy); only `POST /api/auth/login` is `[AllowAnonymous]` (on the
    action, not the controller).
  - The current user comes from the `userId` claim (`AccessTokenService.UserIdClaim`), never from the body — see
    `PUT /api/auth/profile`.
  - Self-service errors the client must not treat as an expired session (e.g. a wrong current password in
    `POST /api/auth/change-password`) are 400, never 401 — any 401 signs the Angular app out.
- API tokens:
  - Signing key: SysConfig `appConfig.symmetricSecurityKey` (>= 32 chars), read per request.
  - Every request also re-reads the user (`JwtBearerSetup.RefreshFromDatabaseAsync`): deleted / inactive → 401, a
    token issued before the last password change or reset (its `pwdStamp` claim ≠ PasswordUpdatedTime) → 401, and
    role claims are the user's current roles, so role changes apply at once.
  - Change-password therefore returns a new `LoginResponse` for the current tab.
- Passwords:
  - Hash and check only through `PasswordHasher` (salted PBKDF2; old SHA-256 values still verify and are upgraded
    on login): never compare stored hashes, they differ on every hash. Tests: `factory.Hasher`, `factory.HasPassword`.
  - Endpoints that check a password take `[EnableRateLimiting(PasswordAttemptLimits.Policy)]` (429 past the limit).
  - Complexity lives in `PasswordPolicy` (API) and `isPasswordComplex` (Angular); keep them in step.
  - An Admin cannot reset their own password (400; the form hides the button): they use 變更密碼.
- Admin guard: at least one active user must keep the `Admin` role.
  - User / role writes check it inside the transaction under an app lock (`AdminGuard`; a lock not granted is
    409 「系統忙碌」, never an unguarded write), 409 otherwise.
  - The Admin role cannot be deleted.
- API tests: `CmsApiFactory` signs requests in as Admin via `TestAuthHandler`; to call as other roles use `new CmsApiFactory { UseRealJwt = true }` with `factory.CreateClientAsAsync(userId, roles…)` (`Infrastructure/RealJwt.cs`).
- Angular: new routes go inside `protectedRoutes` in `app.routes.ts` (guarded by `authGuard` + `menuGuard`); `authInterceptor` adds the bearer token to `environment.apiUrl` calls, so services need nothing extra.
- Angular session: the login profile lives in sessionStorage (per tab); logout and any 401 clear all of sessionStorage. The token's roles are only the starting point: `GET /api/menu-groups/mine` returns `{ roles, groups }` and `MenuService` passes the roles to `auth.updateRoles()`, so `hasRole()` and `menuGuard` (which waits for the menu) follow role changes without a new sign-in.
- Menu grants (ADR 0001): a user's sidebar is the menu items granted to any of their roles (`GET /api/menu-groups/mine`; the `Admin` role sees every active item). `menuGuard` fails closed: a page opens only when its first URL segment is an item of the user's menu. Route `data` (`MenuRouteData`): `{ menuFree: true }` for pages in no menu (My Profile); `{ requiredRole: ADMIN_ROLE }` for pages that need a role whatever the grants (角色, 使用者 and the menu pages) — the sidebar leaves such items out for users without the role, and 選單權限 shows them locked. `''` and unknown URLs land on the user's first menu item.
- Roles in the API: menu grants are UI authorization only. Admin-only API actions use `[Authorize(Policy = AuthPolicies.Admin)]` (role claim `Admin`, any case; non-Admin → 403), e.g. `/api/app-roles`, `/api/app-users` (assigning roles must not be self-service), `POST /api/auth/reset-password` and every menu maintenance endpoint; give the Angular page `requiredRole` too; in Angular gate the matching button with `auth.hasRole(ADMIN_ROLE)` (`@core/services/auth.service`). Other endpoints, lookups included, check no roles.

## Tests

- Backend: add `Fake{Entity}Repository` in `CMS.API.Tests/Infrastructure` and register it in `CmsApiFactory`
  (no Moq, no DB). One `{Plural}ControllerTests.cs` per feature covering list/filter, get (found/404),
  create (201/400/409), update (204/404/400), delete (204/404).
- Frontend: component specs use `provideTestingDefaults()` and `clickPButton()` from `@core/testing/test-providers`;
  service specs use `provideHttpClientTesting()`.
