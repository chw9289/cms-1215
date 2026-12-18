# Build Spec for AppUser
- database schema: `.\database\auth.sql`

---

## Summary

`AppUser` stores back-office login accounts. Each user has a natural key `UserId` (the table's
SQL PRIMARY KEY and the FK target of `AppUserRole.UserId`), a display name, an active flag and a
password hash. Roles are assigned through the `AppUserRole` junction table (n-n with `AppRole`).

`PasswordHash` is **backend-only**: it is never returned by the API, never accepted from the
client and never appears in any Angular model. The server sets it on create (default password
from `SysConfig`) and on an explicit reset-password call only.

| Item | Detail |
|------|--------|
| Primary Key | `pkid` int IDENTITY (surrogate, used in routes). SQL PK constraint is on `UserId` (nvarchar(200)) — natural key, FK target, **set on create only** |
| Foreign Keys | None |
| Required Fields | `UserId`, `UserName`, `IsActive` (default 1); `PasswordHash` is NOT NULL but server-generated |
| N-N Relationships | `AppUserRole` (`UserId` ↔ `RoleId`) → `AppRole` |
| Primary-Foreign Links | `AppUserRole.UserId` (junction — handled as n-n). Inbound from AppRole: 查看使用者 → `/app-users?roleId={RoleId}` |
| Query Filters | keyword (`UserId`, `UserName`), `IsActive` (tri-state), `RoleId` (via junction), `PasswordUpdatedTime` date range |
| Default Sort | `UserId ASC` (consistent with AppRole `RoleId ASC`) |

---

## Localization

### Chinese Table Name

- AppUser: 使用者
- Description: 後台登入帳號（含啟用狀態、密碼雜湊與角色指派）

### Chinese Column Names

- pkid: 主代碼
- UserId: 使用者帳號
- UserName: 使用者名稱
- IsActive: 啟用
- PasswordHash: 密碼雜湊（僅後端，不顯示）
- PasswordUpdatedTime: 密碼更新時間
- (n-n) RoleIds: 角色
- (computed) RoleCount: 角色數

---

## Required Fields

Required (NOT NULL):
- `UserId` — nvarchar(200); required on create, unique (409 on duplicate, case-insensitive); immutable on update
- `UserName` — nvarchar(200)
- `IsActive` — bit; DB default 1 → form defaults to `true`
- `PasswordHash` — nvarchar(800); **not a client field**. Generated server-side on create.

Optional (nullable):
- `PasswordUpdatedTime` — datetime; **read-only** in the UI. Set by the server (`GETUTCDATE()`) on create and on reset-password.

---

## Foreign Keys

`AppUser` has no foreign key columns.

N/A

---

## Foreign-Primary Links

N/A

---

## Primary-Foreign Links

The only table referencing `AppUser.UserId` is the junction `AppUserRole`, which is handled as an
N-N relationship below (role chips in detail, multiselect in form).

Inbound navigation from the AppRole feature (modify AppRole detail):
- AppRole detail toolbar button **查看使用者** (icon `pi pi-users`)
- Link target: `/app-users?roleId={RoleId}`
- `AppUserList` accepts query param `roleId`; when present it overrides the saved filter state
  (other filters reset), matching the Partner → Course pattern.

---

## N-N Relationships

### AppUserRole (`UserId`, `RoleId`) → AppRole

- Junction columns: `AppUserRole.UserId` → `AppUser.UserId`, `AppUserRole.RoleId` → `AppRole.RoleId`
  (natural keys, not pkids — composite PK `(UserId, RoleId)`)
- Related entity lookup: **new** `GET /api/lookups/app-roles` → `{ pkid, roleId, roleName }[]` ordered by `RoleId`
- **List**: `角色數` column (`RoleCount` subquery)
- **Detail**: one `p-chip` per assigned role, label `RoleName (RoleId)` (falls back to raw `RoleId`)
- **Form (new + edit)**: `p-multiselect` (`display="chip"`, `[filter]="true"`, `appendTo="body"`, `[maxSelectedLabels]="9999"`)
- Request field: `RoleIds: List<string>`
- Sync on save (same transaction):
  1. `DELETE FROM AppUserRole WHERE UserId = @UserId`
  2. Bulk `INSERT INTO AppUserRole (UserId, RoleId) VALUES (@UserId, @RoleId)` (distinct, blanks dropped)
- Delete user: remove `AppUserRole` rows first, then the `AppUser` row (one transaction).

---

## Query Filters

- **keyword**: LIKE on `UserId`, `UserName` (trimmed; blank = no filter)
- **isActive**: bool? — exact match; tri-state `p-select` 是 / 否 with `showClear` (cleared = 全部)
- **roleId**: string? — `EXISTS (SELECT 1 FROM AppUserRole ur WHERE ur.UserId = u.UserId AND ur.RoleId = @RoleId)`;
  dropdown from `/api/lookups/app-roles`, label `RoleName (RoleId)`, ordered by `RoleId`
- **PasswordUpdatedTime date range**: the user picks local days; `PasswordUpdatedTime` is UTC, so the browser sends
  instants `PasswordUpdatedFrom` (local midnight of the first day) / `PasswordUpdatedBefore` (local midnight of the day
  after the last), `DateTimeOffset?`: `u.PasswordUpdatedTime >= @From` and `u.PasswordUpdatedTime < @Before`, both in UTC

---

## Lookup Endpoints Required

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/app-roles` | **New** | `{ pkid, roleId, roleName }[]` ordered by `RoleId` — roles multiselect + filter dropdown |
| `GET /api/lookups/app-users` | Exists | `{ pkid, userId, userName }[]` — used by AppRole form (unchanged) |

---

## API Endpoints

| Method | Route | Notes |
|--------|-------|-------|
| `GET` | `/api/app-users` | List all (no `PasswordHash`) |
| `POST` | `/api/app-users/query` | Filtered query (body: `AppUserQuery`) |
| `GET` | `/api/app-users/{id}` | Get by pkid (`{id:int}`), includes `RoleIds`; 404 if missing |
| `POST` | `/api/app-users` | Create; 409 on duplicate `UserId`; 400 on validation; **500 if default password is not configured** |
| `PUT` | `/api/app-users` | Update (pkid from body); `UserId` and `PasswordHash` untouched; 404 if missing |
| `DELETE` | `/api/app-users/{id}` | Delete user + its `AppUserRole` rows; 404 if missing |
| `POST` | `/api/auth/reset-password` | **Special, Admin only** (`AuthPolicies.Admin`; 401 no token, 403 not Admin). Body `{ userId }` only. Resets `PasswordHash` to a new hash of SysConfig `appConfig.defaultPassword` (read per request) and sets `PasswordUpdatedTime`. 204 with no body (no password / hash returned); 400 missing userId; 404 unknown user; 500 if default password not configured |

No auth exceptions (no auth infrastructure in the API yet).

### Default password resolution

1. `SELECT configValue FROM SysConfig WHERE configKey = 'appConfig'`
2. Parse `configValue` as a JSON object; read string property `defaultPassword`.
3. Missing row / invalid JSON / missing or blank property → `500` ProblemDetails
   (`預設密碼未設定（SysConfig appConfig.defaultPassword）`); nothing is written.
4. Hash: `PasswordHasher` → stored in `PasswordHash` (see Password hashing below).

### Password hashing

Decision: `docs/adr/0003-salted-password-hashes-and-attempt-limits.md`.

- Format: `pbkdf2-sha256$<iterations>$<salt base64>$<hash base64>`: PBKDF2-HMAC-SHA256 over the UTF-8 password,
  600,000 iterations, a random 16-byte salt per hash, 32-byte hash. The same password never gives the same value.
- Still accepted: the older unsalted SHA-256 hex (64 chars, any case). A successful login replaces it (and any hash with
  fewer iterations) with the current format via `UpgradePasswordHashAsync`, only while the stored value is unchanged,
  and leaves `PasswordUpdatedTime` alone, so no session ends. Users who never log in keep the old value.
- Login checks an unknown UserId against a dummy hash, so the response time does not reveal whether it exists.
- Login and change-password: at most `PasswordAttemptLimits:PermitLimit` (10) attempts per `WindowSeconds` (60),
  per client IP for login and per signed-in user for change-password; past that 429, `Retry-After` in seconds and
  `{ message: "嘗試次數過多，請 N 秒後再試 (Too many attempts.)" }`, and the password is not checked.

The plain default password is never logged or returned.

---

## Backend Notes

### Models

```csharp
public class AppUser                       // response — NO PasswordHash
{
    public int Pkid { get; set; }
    public string UserId { get; set; } = string.Empty;
    public string UserName { get; set; } = string.Empty;
    public bool IsActive { get; set; }
    public DateTime? PasswordUpdatedTime { get; set; }
    public int RoleCount { get; set; }                 // AppUserRole subquery count
    public List<string> RoleIds { get; set; } = [];    // GET by id only
}

public class AppUserRequest                // write DTO — NO PasswordHash / PasswordUpdatedTime
{
    public int Pkid { get; set; }
    [Required, StringLength(200)] public string UserId { get; set; } = string.Empty;
    [Required, StringLength(200)] public string UserName { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    public List<string> RoleIds { get; set; } = [];
}

public class AppUserQuery
{
    public string? Keyword { get; set; }
    public bool? IsActive { get; set; }
    public string? RoleId { get; set; }
    public DateTimeOffset? PasswordUpdatedFrom { get; set; }   // instant, inclusive
    public DateTimeOffset? PasswordUpdatedBefore { get; set; } // instant, exclusive
}

public class AppRoleLookup { public int Pkid; public string RoleId; public string RoleName; }
```

Supporting pieces:
- `ISysConfigRepository` / `SysConfigRepository` — `Task<string?> GetValueAsync(string configKey)` (Dapper).
- `Services/PasswordHasher` (singleton) — `Hash(password)`, `Verify(stored, password)` → `Failed` / `Ok` / `OkNeedsRehash`.
- `Services/DefaultPasswordHasher` — `GetDefaultPasswordHashAsync()` and
  `TryReadDefaultPassword(string? configJson, out string password)`.
- Controller composes them; repository receives the ready hash (`CreateAsync(request, passwordHash)`,
  `SetPasswordAsync(userId, passwordHash)`, shared with change-password).

### SQL — SELECT

```sql
SELECT u.pkid AS Pkid, u.UserId, u.UserName, u.IsActive, u.PasswordUpdatedTime,
       (SELECT COUNT(*) FROM AppUserRole ur WHERE ur.UserId = u.UserId) AS RoleCount
FROM AppUser u
-- WHERE built dynamically from AppUserQuery
ORDER BY u.UserId ASC
```
`PasswordHash` is **never selected**. GET by id adds a second query on the same connection:
`SELECT RoleId FROM AppUserRole WHERE UserId = @UserId ORDER BY RoleId`.

### SQL — INSERT

```sql
INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash, PasswordUpdatedTime)
VALUES (@UserId, @UserName, @IsActive, @PasswordHash, GETUTCDATE());
SELECT CAST(SCOPE_IDENTITY() AS int);
```
then n-n sync, all in one transaction.

### SQL — UPDATE

```sql
UPDATE AppUser SET UserName = @UserName, IsActive = @IsActive WHERE pkid = @Pkid;
```
Excludes `UserId` (natural key), `PasswordHash`, `PasswordUpdatedTime`. Then n-n sync using the
stored `UserId`.

### SQL — RESET PASSWORD

```sql
UPDATE AppUser SET PasswordHash = @PasswordHash, PasswordUpdatedTime = GETUTCDATE() WHERE pkid = @Pkid;
```

### SQL — DELETE

```sql
DELETE FROM AppUserRole WHERE UserId = @UserId;
DELETE FROM AppUser WHERE pkid = @Pkid;
```

### Special Column Notes

- `PasswordHash` excluded from every model, SELECT and request; an incoming JSON `passwordHash`
  property is ignored by the binder (covered by a test).
- `PasswordUpdatedTime` is `datetime` stored as UTC → frontend appends `'Z'` before formatting.
- Controller trims `UserId` and `UserName` before saving.
- No RowAudit infrastructure exists in this codebase yet → no audit logging (consistent with AppRole).

---

## Frontend Notes

### Routes

| Path | Component |
|------|-----------|
| `/app-users` | `AppUserList` |
| `/app-users/new` | `AppUserForm` |
| `/app-users/:id` | `AppUserDetail` |
| `/app-users/:id/edit` | `AppUserForm` |

### Model (TS) — no password fields

```ts
export interface AppUser { pkid: number; userId: string; userName: string; isActive: boolean;
  passwordUpdatedTime: string | null; roleCount: number; roleIds: string[]; }
export interface AppUserRequest { pkid: number; userId: string; userName: string; isActive: boolean; roleIds: string[]; }
export interface AppUserQuery { keyword?: string | null; isActive?: boolean | null; roleId?: string | null;
  passwordUpdatedFrom?: string | null; passwordUpdatedTo?: string | null; }
```

Service adds `resetPassword(userId): Observable<void>` → `POST /auth/reset-password` with `{ userId }`.

### List

- Columns: 主代碼, 使用者帳號, 使用者名稱, 啟用 (`pi-check` / `pi-minus`), 密碼更新時間 (`yyyy-MM-dd HH:mm`), 角色數, 操作 (檢視 / 編輯 / 刪除)
- All sortable; default `userId ASC`; 20 rows/page.
- Filter drawer: keyword; 啟用 tri-state `p-select`; 角色 `p-select` (`appendTo="body"`, `showClear`, `[filter]` when ≥10); 密碼更新時間 起/迄 `p-datepicker`.

### Detail

- `detail-grid`: 主代碼, 使用者帳號, 使用者名稱, 啟用 (是/否), 密碼更新時間 (— when null).
- 角色 card: chips `RoleName (RoleId)`.
- Toolbar: 返回 / 刪除 / 編輯.

### Form

| Field | Widget | Rules |
|-------|--------|-------|
| userId | `input pInputText` maxlength 200 | required, trimmed; **disabled in edit** (hint: 使用者帳號建立後不可修改) |
| userName | `input pInputText` maxlength 200 | required, trimmed |
| isActive | `p-checkbox [binary]="true"` | default `true` |
| roleIds | `p-multiselect` | optional |

Add mode shows hint: 新使用者將以系統預設密碼建立. `forkJoin` loads `appRoles` lookup (+ `getById` in edit).
Save → navigate to `/app-users/{pkid}`; API 409 keeps the user on the page.
Edit mode, Admins only (`auth.hasRole(ADMIN_ROLE)`): toolbar 重設為預設密碼 → confirm dialog → `resetPassword(loaded userId)` → success toast; does not save the form or navigate.

### Delete Confirmation Message

```
確定要刪除主代碼 <b>${item.pkid}</b>「${item.userId}」？
```

### Session Storage Keys

| Key | Contents |
|-----|----------|
| `app-user-list-filters` | Last query filter values |
| `app-user-list-sort` | `{ sortField, sortOrder }` |
| `app-user-list-page` | `{ first, rows }` |

Incoming query param `roleId` (from AppRole detail) overrides saved filters.

### Date Handling

- Filter dates serialized with `toIsoDate` (local components).
- `passwordUpdatedTime` displayed as `(value + 'Z') | date:'yyyy-MM-dd HH:mm'`.

### Sidebar

Existing group **系統管理 Admin** → item `使用者 AppUser`, icon `pi pi-user`, route `/app-users` (after 角色 AppRole).

### Sub-panels

N/A

---

## Tests

### Backend (`CMS.API.Tests/AppUsers/AppUsersControllerTests.cs`, WebApplicationFactory + in-memory fakes)

- GetAll ordered by UserId, response JSON has no `passwordHash` property
- Query by keyword / isActive / roleId / password-updated date range
- GetById found (with RoleIds) / 404
- Create 201 + Location; stored hash is the default password from fake SysConfig, in the salted format; `PasswordUpdatedTime` set;
  client-sent `passwordHash` ignored; duplicate UserId 409; blank / >200 fields 400; missing or malformed `appConfig` → 500 and nothing created
- Update 204 + persisted, UserId unchanged, **PasswordHash unchanged**; 404; 400
- Reset-password (`Auth/ResetPasswordTests`, real JWT): Admin 204, stored password = SysConfig default, time updated, empty body; role matched ignoring case; non-Admin 403 and nothing changes; no token 401; 400; 404; 500; old `/api/app-users/{id}/reset-password` route gone
- Delete 204 then 404; missing 404
- `GET /api/lookups/app-roles` ordered by RoleId
- `DefaultPasswordHasher` unit tests (JSON parsing edge cases); `Auth/PasswordHasherTests` (format, salt, PBKDF2
  vector, old SHA-256 accepted, unknown formats refused)
- `Auth/LegacyPasswordHashTests`: old hash signs in and is upgraded without changing `PasswordUpdatedTime`
- `Auth/PasswordAttemptLimitTests`: 429 past the limit, per client for login, per user for change-password

### Frontend

- `app-user.service.spec.ts` — URL/verb/body of each method incl. `resetPassword`
- `app-user-list.spec.ts` — init query, render, session restore, `roleId` query-param override, drawer search, clear, delete confirm
- `app-user-detail.spec.ts` — fields, role chips, not-found, nav, delete, no reset button
- `app-user-form.spec.ts` — required errors, maxlength, create/update payloads (no password fields), UserId locked in edit; reset button only for Admins in edit mode, confirm → `resetPassword(userId)`
- `lookup.service.spec.ts` — new `appRoles()`
- `app-role-detail.spec.ts` — new 查看使用者 navigation

---

## Files to Create / Modify

| Side | File | Action |
|------|------|--------|
| API | `Models/AppUser.cs`, `AppUserRequest.cs`, `AppUserQuery.cs`, `AppRoleLookup.cs` | Create |
| API | `Repositories/IAppUserRepository.cs`, `AppUserRepository.cs`, `ISysConfigRepository.cs`, `SysConfigRepository.cs` | Create |
| API | `Services/DefaultPasswordHasher.cs` | Create |
| API | `Controllers/AppUsersController.cs` | Create |
| API | `Repositories/ILookupRepository.cs`, `LookupRepository.cs`, `Controllers/LookupsController.cs` | Modify (app-roles lookup) |
| API | `Program.cs` | Modify (DI) |
| Tests | `AppUsers/AppUsersControllerTests.cs`, `AppUsers/DefaultPasswordHasherTests.cs` | Create |
| Tests | `Infrastructure/FakeAppUserRepository.cs`, `FakeSysConfigRepository.cs` | Create |
| Tests | `Infrastructure/CmsApiFactory.cs`, `FakeLookupRepository.cs` | Modify |
| NG | `features/app-users/app-user.model.ts`, `app-user.service.ts` (+ spec) | Create |
| NG | `features/app-users/app-user-{list,detail,form}/*` (+ specs) | Create |
| NG | `app.routes.ts`, `app.ts`, `core/services/lookup.service.ts` (+ spec) | Modify |
| NG | `features/app-roles/app-role-detail/*` (+ spec) | Modify (查看使用者 link) |
