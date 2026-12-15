# Setup Notes

## Prerequisites

- .NET SDK 9 (pinned via `src/global.json` to 9.0.x; SDK 10 is also installed)
- Node 24 / npm 11, Angular CLI 20
- SQL Server Express instance `.\SQLEXPRESS` with database `CMS` (schema in `database/*.sql`)
- Chrome (Karma runs ChromeHeadless)

## Connection string

In `src/CMS.API/appsettings.json` (`ConnectionStrings:CMS`):

```
Server=.\SQLEXPRESS;Database=CMS;Trusted_Connection=True;TrustServerCertificate=True;Encrypt=False
```

## Ports and environments

- API: `http://localhost:5000` (`Properties/launchSettings.json`, HTTP only, no HTTPS redirect)
- Angular: `http://localhost:4200` (`angular.json` serve options)
- `environment.development.ts` → `apiUrl: http://localhost:5000/api`
- `environment.ts` (production) → `apiUrl: /api` — placeholder; set to the deployed API address
- CORS allows any loopback origin (`localhost`, `127.0.0.1`, any port)
- Swagger UI is enabled in all environments

## Known issues / history

- `Microsoft.Data.SqlClient` 8.0.0 threw `PlatformNotSupportedException` at runtime on this machine; pinned to 6.1.4.
- `tsconfig.json` needs `baseUrl: "./"` for the esbuild builder to resolve the `@env/@core/@features` path aliases.
- `npm install` warns about unapproved install scripts (`msgpackr-extract`); harmless for builds and tests.

## Initial scaffold (2026-12-15)

Generated with `dotnet new webapi --use-controllers`, `dotnet new xunit`, and `ng new --ssr=false --style=scss`;
first feature was AppRole CRUD (list/filter, view, add, edit, delete, user assignment via `AppUserRole`).
