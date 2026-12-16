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

## Features

### AppRole — 系統管理 Admin › 角色 AppRole

- Admin only (API and page): `/api/app-roles` and `/api/app-users` assign roles. `/api/lookups/*` stay open to every signed-in user.

- API: `GET /api/app-roles`, `POST /api/app-roles/query`, `GET /api/app-roles/{pkid}`, `POST /api/app-roles`, `PUT /api/app-roles` (pkid in body), `DELETE /api/app-roles/{pkid}`; `GET /api/lookups/app-users`.
- `RoleId` is the table's natural PK and the FK target of `AppUserRole`, so it can be set on create only. Duplicate `RoleId` returns 409.
- Assigned users (`AppUserRole`, n-n) are edited with a multiselect and saved delete-then-reinsert in the same transaction as the role.
- Delete removes the role's `AppUserRole` rows first.

### Menu — 系統管理 Admin › 選單管理 Menu / 選單權限 Menu Auth

- Schema + seed: `database/menu.sql` (`MenuGroup`, `MenuItem`, `AppRoleMenuItem`); safe to re-run. Spec: `spec/menu/menu.spec.md`; decision: `docs/adr/0001-menu-grants-are-ui-authorization.md`.
- API: `GET /api/menu-groups/mine` (signed in: the caller's menu); Admin only: `GET|POST /api/menu-groups`, `PUT|DELETE /api/menu-groups/{pkid}`, `PUT /api/menu-groups/order`, `PUT /api/menu-groups/{pkid}/item-order`, `POST /api/menu-items`, `PUT|DELETE /api/menu-items/{pkid}`, `GET|PUT /api/app-roles/{pkid}/menu-items`.
- Angular: `MenuService` (sidebar), `menuGuard` / `landingGuard` (`core/guards/menu.guard.ts`), pages `/menu-groups` (editor) and `/menu-authorizations` (grants), both Admin-only.
