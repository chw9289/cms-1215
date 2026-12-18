# Setup Notes

## Prerequisites

- .NET SDK 9 (pinned via `src/global.json` to 9.0.x; SDK 10 is also installed)
- Node 24 / npm 11, Angular CLI 20
- SQL Server Express instance `.\SQLEXPRESS` with database `CMS` (schema in `database/*.sql`; run `database/menu.sql` after `auth.sql`: it needs `AppRole`, and is safe to re-run)
- Chrome (Karma runs ChromeHeadless)

## Connection string

In `src/CMS.API/appsettings.json` (`ConnectionStrings:CMS`):

```
Server=.\SQLEXPRESS;Database=CMS;Trusted_Connection=True;TrustServerCertificate=True;Encrypt=False
```

## Running database scripts

```
sqlcmd -S .\SQLEXPRESS -d CMS -E -C -i database\menu.sql
```

- `-C` trusts the server certificate (the `TrustServerCertificate=True` above). Without it, ODBC Driver 18's sqlcmd
  refuses to connect.
- `database/*.sql` are saved as UTF-8 with a BOM, which sqlcmd and SSMS read correctly. Without the BOM, sqlcmd reads
  a script in the system code page (Big5 here): Chinese text is garbled, and `menu.sql` once reported success with no
  seed rows. Save new scripts as "UTF-8 with BOM"; `DatabaseScriptEncodingTests` fails the build otherwise.

## Ports and environments

- API: `http://localhost:5000` (`Properties/launchSettings.json`, HTTP only, no HTTPS redirect)
- Angular: `http://localhost:4200` (`angular.json` serve options)
- `environment.development.ts` → `apiUrl: http://localhost:5000/api`
- `environment.ts` (production) → `apiUrl: /api` — placeholder; set to the deployed API address
- CORS allows any loopback origin (`localhost`, `127.0.0.1`, any port)
- Swagger UI is enabled in all environments

## Logging and errors

- Serilog (`Services/ErrorLog.cs`): everything to the console, Warning and above to `src/CMS.API/logs/cms-<yyyyMMdd>.log`
  (daily, 30 files kept; gitignored). Levels: `Serilog:MinimumLevel`; file: `ErrorLog:Path`, `ErrorLog:RetainedFileCountLimit`.
- Unhandled exceptions: `Services/GlobalExceptionHandler.cs` logs them with method, path, user and trace id, and returns
  500 problem+json with only the `traceId` (search the log for it). Log your own errors with `ILogger<T>.LogError(ex, ...)`.
- Angular: `core/errors/global-error-handler.ts` (the app's `ErrorHandler`) keeps the console output and sends the error to
  `POST /api/client-errors`, logged as `ClientErrorsController` "Client error at <route> by <userId>". Signed-in users only
  (errors before login stay in the console); failed API calls are not sent; the same error once per 10 s, 20 per page load.
- Tests write the log to a temp folder per `CmsApiFactory` (`ErrorLogDirectory`), never to `src/CMS.API/logs`.

## Package pins

- `Microsoft.Data.SqlClient`: keep on 6.1.x (do not upgrade). 8.0.0 threw `PlatformNotSupportedException`
  at runtime on this machine.
- `PDFsharp`: keep on exactly 6.2.4 (the project file pins it), the last MIT release. 6.5 and later are
  AGPL-3.0 and throw `PdfSharpLicenseException` without a licence key.
- `chart.js`: exactly 4.6.3 (`package.json` pins it), for PrimeNG `p-chart` on Token 使用量總覽. PrimeNG 20 loads
  `chart.js/auto`, so stay on 4.x; check the dashboard's charts before moving the pin.

## Course sheet PDF

- `PublicSite:BaseUrl` (appsettings.json): the public website the PDF's QR code links to. Required; the API
  refuses to start without a valid URL.
- Fonts: `src/CMS.API/Fonts/NotoSansTC-{Regular,Bold}.ttf` (static TrueType instances from Google Fonts, SIL OFL,
  about 7 MB each) are embedded in `CMS.API.dll`; nothing has to be installed on the server. PDFsharp needs
  TrueType outlines: the CFF `.otf` builds of Noto do not work.

## Password attempts

- `PasswordAttemptLimits:PermitLimit` / `WindowSeconds` (appsettings.json, default 10 per 60 s): login attempts per
  client IP and change-password attempts per user; past that the API answers 429. Kept in memory per API process, so
  a restart clears them and several instances each count their own.
- Behind a reverse proxy, set up forwarded headers first: otherwise every client has the proxy's IP and shares one
  login limit. IIS in-process hosting already passes the client IP.

## Known issues / history

- `tsconfig.json` needs `baseUrl: "./"` for the esbuild builder to resolve the `@env/@core/@features` path aliases.
- `npm install` warns about unapproved install scripts (`msgpackr-extract`); harmless for builds and tests.
- No real Python on PATH (only the WindowsApps stub, which exits 49): use `node` for scripting.
- A running `dotnet run` API locks `src/CMS.API/bin`; build/test elsewhere with `--artifacts-path`.

## Initial scaffold (2026-12-15)

Generated with `dotnet new webapi --use-controllers`, `dotnet new xunit`, and `ng new --ssr=false --style=scss`;
first feature was AppRole CRUD (list/filter, view, add, edit, delete, user assignment via `AppUserRole`).
