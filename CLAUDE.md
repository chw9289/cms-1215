# CMS

Admin app on an existing SQL Server schema (`database/*.sql`).

- `src/CMS.API` — .NET 9 Web API, Dapper only (no EF), async
- `src/CMS.API.Tests` — xUnit + WebApplicationFactory, in-memory fake repos (no DB)
- `src/CMS.NG` — Angular 20 standalone + PrimeNG 20, Karma/Jasmine

## Rules

- Every feature change ships with backend endpoint tests + frontend service and component specs.
- API routes kebab-case plural: `/api/app-roles`, `/api/lookups/{plural}`.
- Angular: `app-role-list.ts` / class `AppRoleList` (no `.component`); aliases `@env/*` `@core/*` `@features/*`; API base from `@env/environment` (no proxy).
- Running the API: when the user asks, start it in the background (`dotnet run --project src/CMS.API`, :5000) and stop it by its own process id when they ask. If :5000 is already taken, it is the user's own API: ask them to stop it. A running API locks `src/CMS.API/bin`, so build/test with `--artifacts-path <scratch>`.
- No Python on PATH: script with `node`.

## Commands

```
dotnet build src/CMS.sln
dotnet test src/CMS.sln
dotnet run --project src/CMS.API        # :5000, /swagger
cd src/CMS.NG; npm start                # :4200
cd src/CMS.NG; npx ng test --watch=false --browsers=ChromeHeadless
```

## Read when needed

- Existing features (endpoints, pages, rules), project layout, error logging: `src/README.md`
- Feature work (CRUD, list/detail/form, sidebar, lookups): `docs/feature-conventions.md`
- Writing a feature spec: `spec/feature-spec.template.md`
- Setup, ports, connection string, package pins, env issues: `docs/setup-notes.md`
- Runtime errors from the user's running API or browser: `src/CMS.API/logs/cms-<yyyyMMdd>.log`

## Agent skills

### Issue tracker

GitHub Issues on `chw9289/cms-1215` via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels, plus `spec` for spec tickets. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
