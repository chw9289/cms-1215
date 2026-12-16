---
name: crud
description: Generate a feature spec from a DB table schema then scaffold the full CRUD feature (backend models/repo/controller + frontend list/detail/form/route + menu item). Use when asked to "build CRUD for X", "scaffold X", "add X entity", or "create feature for X table".
---

# /crud — Generate spec then build CRUD for an entity

Automates the two-step pattern: generate a feature spec from the DB schema, confirm it,
then build all backend and frontend CRUD files.

## Arguments

Parse from the raw args string:
- `TABLE=<PascalCase>` — C# model name (e.g. `PageDescription`)
- `SUB_SYSTEM=<name>` — database sub-system folder (e.g. `admin`, `home`, `course`)
- `MENU_GROUP="<label>"` — menu group the feature's menu item goes in, matched on its `LabelZh` or `LabelEn` (e.g. `"課程管理"`)
- `API_PROJECT=<name>` — API project folder name (e.g. `MyApp.API`); auto-detected if omitted
- `NG_PROJECT=<name>` — Angular project folder name (e.g. `MyApp.NG`); auto-detected if omitted
- Any remaining tokens are treated as column display-name hints, one per token,
  in the form `"columnName: <display-label>"` (e.g. `"paper_id: Issue Number"`)

If TABLE or SUB_SYSTEM is missing, stop and ask the user to supply them.

**Auto-detecting API_PROJECT and NG_PROJECT:**
If either is not supplied, scan the workspace root:
- `API_PROJECT`: find the directory containing a `*.sln` file; use that directory name.
- `NG_PROJECT`: find the directory containing an `angular.json` file; use that directory name.

If detection finds exactly one match, proceed and inform the user:
> "Detected API_PROJECT=`{name}` and NG_PROJECT=`{name}` — override with explicit args if wrong."

If detection is ambiguous (multiple matches), stop and ask the user to supply the missing argument.

---

## Step 1 — Generate the feature spec

1. Read `spec/feature-spec.template.md` to understand the spec structure.
2. Read `database/{SUB_SYSTEM}.sql` and locate the table whose name matches TABLE
   (case-insensitive, also match the plural form). Extract: all columns, data types,
   nullability, PKs, FKs, UNIQUE constraints, and any computed columns.
3. Read two reference specs as formatting examples:
   - `spec/sample1.spec.md`
   - `spec/sample2.spec.md`
4. Using the template structure and the reference examples as a style guide, produce
   a complete feature spec in Markdown. The spec must include all sections from the
   template that are non-empty for this table:
   - Display names for the table and each column (use any supplied hints; infer the rest)
   - Required vs optional fields (based on NOT NULL / nullable)
   - Foreign keys: label column, order column, lookup source
   - Foreign-Primary links (outbound navigation)
   - Primary-Foreign links (inbound navigation — check other tables that FK to TABLE)
   - N-N relationships (junction tables whose name contains TABLE's name or its PK)
   - Query filters: keyword LIKE on all string columns; FK dropdowns; bool toggles;
     date-range pairs for any date/datetime columns
   - Default sort order (prefer DisplayOrder ASC, then pkid DESC, then date DESC)
   - API endpoints section listing all standard routes + any notable exceptions
   - Backend models: `{TABLE}.cs`, `{TABLE}Request.cs`, `{TABLE}Query.cs` with all
     field declarations and data annotations
   - Dapper SQL patterns: SELECT (with JOINs for FKs), INSERT, UPDATE, DELETE
   - Frontend route table and Angular model interface
   - List component: columns, filter drawer layout, sort defaults
   - Form layout: one p-control per field with appropriate PrimeNG widget
   - Menu item: menu group (existing or new), `LabelZh` / `LabelEn`, route, PrimeIcons icon
   - Tests: backend xUnit controller/repository tests and frontend Angular
     service + component `.spec.ts` files to generate
   - Files to create/modify summary table (backend + frontend + tests)
5. Save the spec to `spec/{SUB_SYSTEM}/{TABLE}.md`.
6. Show the full spec to the user and ask:

> Spec saved to `spec/{SUB_SYSTEM}/{TABLE}.md`. Review it above.
> Proceed to build CRUD, or do you want to edit the spec first?

Options:
- A) Build CRUD now (recommended)
- B) I'll edit the spec — re-invoke /crud after editing

If B: stop here. The user will edit the spec and re-run `/crud` (skipping
spec generation if the file already exists — see Step 1a below).

**Step 1a — Skip spec generation if already done.**
If `spec/{SUB_SYSTEM}/{TABLE}.md` already exists when /crud is invoked,
skip steps 1–5 and go directly to step 2, reading the existing spec.
Tell the user: "Found existing spec at `spec/{SUB_SYSTEM}/{TABLE}.md` — skipping
spec generation. Reading it now."

---

## Step 2 — Build CRUD

Read `spec/{SUB_SYSTEM}/{TABLE}.md` (just generated or pre-existing).
Read `spec/code-gen.convention.md` for scaffolding conventions.
Read `docs/feature-conventions.md` for the non-obvious rules (keys and routes, file layout,
RowAudit status, date handling, session storage keys, test fakes, etc.).

Build in this order:

### Backend ({API_PROJECT})

1. **Models** — `{API_PROJECT}/Models/{TABLE}.cs`,
   `{TABLE}Request.cs`, `{TABLE}Query.cs`
2. **Repository interface** — `{API_PROJECT}/Repositories/I{TABLE}Repository.cs`
3. **Repository implementation** — `{API_PROJECT}/Repositories/{TABLE}Repository.cs`
   - Dapper only. Multi-map for FK nav objects.
   - `nchar` columns: `RTRIM()` in all SELECTs.
   - n-n: delete-then-reinsert on update; separate query on same connection for read.
   - No audit logging (no RowAudit infrastructure exists yet).
4. **Controller** — `{API_PROJECT}/Controllers/{TABLE}sController.cs`
   (pluralize correctly — check existing controllers for the pattern)
5. **Register** — add `I{TABLE}Repository` / `{TABLE}Repository` to `Program.cs`
   DI registrations.

### Frontend ({NG_PROJECT})

6. **Model** — `{NG_PROJECT}/src/app/features/{table-plural}/{table-kebab}.model.ts`
   (with the feature, not `core/models`)
7. **Service** — `{NG_PROJECT}/src/app/features/{table-plural}/{table-kebab}.service.ts`
   (always address records by numeric `pkid`, even for string natural keys)
8. **List component** — `{NG_PROJECT}/src/app/features/{table-plural}/{table-kebab}-list/`
   - Session storage: `{table}-list-filters`, `{table}-list-sort`, `{table}-list-page`
   - Filter drawer with all query fields from spec
   - `confirmDelete` message includes the record's PK and display name
9. **Detail component** — `{NG_PROJECT}/src/app/features/{table-plural}/{table-kebab}-detail/`
   - Primary-Foreign link buttons if spec has them
10. **Form component** — `{NG_PROJECT}/src/app/features/{table-plural}/{table-kebab}-form/`
    - Reactive Forms; `forkJoin` for parallel lookups
    - Sticky Save/Cancel `.page-header` toolbar (copy `.form-toolbar` from `courses/course-form`)
    - No `RowAuditBadgeComponent` (does not exist yet)
11. **Lazy route** — add to `{NG_PROJECT}/src/app/app.routes.ts`
    (route order: `/new` before `/:id`)
12. **Menu item** — append its insert to `database/menu.sql` under MENU_GROUP (adding the group if it is new),
    following `docs/feature-conventions.md` (Layout → Menu item). It starts with no grants: tell the user
    to run the script and grant the item to roles on 選單權限.
13. **Lookup endpoint** (if this table is used as an FK target elsewhere) —
    add to `{API_PROJECT}/Controllers/LookupsController.cs` and
    `{NG_PROJECT}/src/app/core/services/lookup.service.ts`

### Tests (both sides — always generated)

14. **Backend tests** — add xUnit tests to the API test project
    (`{API_PROJECT}.Tests/`; create it if missing and reference the API project):
    - Controller tests for `{TABLE}sController` covering each endpoint:
      list with a query filter, get-by-id (found + not-found), create, update, delete.
    - No Moq, no DB: add an in-memory `Fake{TABLE}Repository` in
      `{API_PROJECT}.Tests/Infrastructure/` and register it in `CmsApiFactory`.
    - One `{Plural}ControllerTests.cs` via WebApplicationFactory: list/filter,
      get (200/404), create (201/400/409), update (204/404/400), delete (204/404).
    - Validate required-field rules from the spec produce the expected 400s.
15. **Frontend tests** — add Angular unit tests (Karma + Jasmine, the `.spec.ts`
    files generated alongside each unit):
    - `{table-kebab}.service.spec.ts` — `provideHttpClient()` + `provideHttpClientTesting()`
      with `HttpTestingController` to assert each method hits the right URL/verb
      (`getById`/`delete` use the numeric `pkid`).
    - `*-list`, `*-detail`, `*-form` component specs — `provideTestingDefaults()` and
      `clickPButton()` from `@core/testing/test-providers`, a spy-object service;
      assert it renders and that the form enforces required fields.

### Finish

After all files are written, report:
- List of every file created or modified
- Any non-obvious decisions made (e.g. inferred display name, chosen sort order)
- Run the tests yourself: `dotnet test src/CMS.sln --artifacts-path <scratch>` (never start
  the API — the user runs it, and a running API locks `bin`) and
  `npx ng test --watch=false --browsers=ChromeHeadless` in `{NG_PROJECT}`
- Tell the user to restart their API to pick up the new endpoints
