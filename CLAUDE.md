# CMS

Full-stack admin app built on an existing SQL Server schema (`database/*.sql`).

- `src/CMS.API` — .NET 9 Web API, Dapper only (no EF), async throughout
- `src/CMS.API.Tests` — xUnit + WebApplicationFactory, in-memory fake repos (no DB)
- `src/CMS.NG` — Angular 20 standalone + PrimeNG 20, Karma/Jasmine

## Rules

- Follow `spec/code-gen.convention.md` for every new table/feature (models, repo, controller, list/detail/form, session keys).
- Feature specs follow `spec/feature-spec.template.md`; `spec/ui-sample-*.png` are style references only.
- API routes are kebab-case plural: `/api/app-roles`, lookups at `/api/lookups/{plural}`.
- Frontend calls the API via `@env/environment` (no dev proxy). Path aliases: `@env/*`, `@core/*`, `@features/*`.
- Angular 20 file naming: `app-role-list.ts` / class `AppRoleList` (no `.component` suffix).
- Add sidebar entries in `src/app/app.ts` (`navGroups`).
- Every feature ships with backend endpoint tests and frontend service + component specs.
- Natural-key columns that are FK targets (e.g. `AppRole.RoleId`) are set on create only.
- Keep `Microsoft.Data.SqlClient` on 6.1.x.

## Commands

```
dotnet build src/CMS.sln
dotnet test src/CMS.sln
dotnet run --project src/CMS.API        # :5000, Swagger at /swagger
cd src/CMS.NG; npm start                # :4200
cd src/CMS.NG; npx ng test --watch=false --browsers=ChromeHeadless
```

Setup and environment notes: [docs/setup-notes.md](docs/setup-notes.md)
