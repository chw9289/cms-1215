# Build Spec for PublishStatus
- database schema: `.\database\admin.sql`

---

## Summary

`PublishStatus` is a small code table describing the publishing lifecycle of content
(e.g. 草稿 / 已發布 / 已下架). Each row carries a display `Description` and three flags
(`IsDraft`, `IsPublished`, `IsDiscontinued`) that downstream features use to decide
visibility. It is the FK target of `Course.PublishStatus_pkid` (course.sql) and
`Promotion2.PublishStatus_pkid` (promotion.sql).

| Item | Detail |
|------|--------|
| Primary Key | `pkid` **tinyint, NOT IDENTITY** — user-entered on create (0–255), immutable afterwards (FK target) |
| Foreign Keys | None |
| Required Fields | `pkid`, `Description`, `IsDraft`, `IsPublished`, `IsDiscontinued` |
| N-N Relationships | N/A |
| Primary-Foreign Links | `Course.PublishStatus_pkid`, `Promotion2.PublishStatus_pkid` (deferred — target features not built yet) |
| Query Filters | keyword (`Description`), `IsDraft`, `IsPublished`, `IsDiscontinued` (tri-state) |
| Default Sort | `pkid ASC` |

---

## Localization

### Chinese Table Name

- PublishStatus: 發布狀態
- Description: 內容（課程、促銷活動）的發布狀態代碼表

### Chinese Column Names

- pkid: 主代碼
- Description: 狀態說明
- IsDraft: 草稿
- IsPublished: 已發布
- IsDiscontinued: 已停用

---

## Required Fields

Required (NOT NULL):
- `pkid` — **user-supplied** (no IDENTITY); required on create, 0–255, must be unique (409 on duplicate)
- `Description` — nvarchar(50)
- `IsDraft` — bit (defaults to `false` in the form)
- `IsPublished` — bit (defaults to `false` in the form)
- `IsDiscontinued` — bit (defaults to `false` in the form)

Optional (nullable): none.

The three flags are **not** mutually exclusive in the schema; no cross-field rule is enforced.

---

## Foreign Keys

`PublishStatus` has no foreign key columns.

N/A

---

## Foreign-Primary Links

N/A

---

## Primary-Foreign Links

Tables referencing `PublishStatus.pkid`:

- **Course** (`PublishStatus_pkid`, course.sql)
  - Column header: 對應課程
  - Button label: 查看課程 (icon: `pi pi-book`)
  - Link target: `/courses?publishStatusPkid={pkid}`
- **Promotion2** (`PublishStatus_pkid`, promotion.sql)
  - Column header: 對應促銷活動
  - Button label: 查看促銷活動 (icon: `pi pi-megaphone`)
  - Link target: `/promotions?publishStatusPkid={pkid}`

**Deferred:** neither `/courses` nor `/promotions` exists in this app yet, so these buttons
are **not rendered** in this iteration. Add them to the list and detail pages when those
features are built.

The FK relationships do matter for delete: deleting a status that is still referenced
fails with SQL error 547 → API returns **409 Conflict** with a readable message.

---

## N-N Relationships

N/A

---

## Query Filters

- **keyword**: string
  - LIKE on `Description` (trimmed; blank = no filter)
- **IsDraft**: bool? — exact match; null = no filter
- **IsPublished**: bool? — exact match; null = no filter
- **IsDiscontinued**: bool? — exact match; null = no filter

Tri-state bools render as a `p-select` with options 是 / 否 and `[showClear]="true"` (cleared = 全部).

---

## Lookup Endpoints Required

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/publish-statuses` | New | `{ pkid, description }[]` ordered by `pkid ASC` — for Course / Promotion2 dropdowns |

---

## API Endpoints

| Method | Route | Notes |
|--------|-------|-------|
| `GET` | `/api/publish-statuses` | List all |
| `POST` | `/api/publish-statuses/query` | Filtered query (body: `PublishStatusQuery`) |
| `GET` | `/api/publish-statuses/{id}` | Get by pkid; 404 if missing or out of tinyint range |
| `POST` | `/api/publish-statuses` | Create; **409** if `pkid` already exists; 400 on validation |
| `PUT` | `/api/publish-statuses` | Update (pkid from body); `pkid` itself is never changed; 404 if missing |
| `DELETE` | `/api/publish-statuses/{id}` | Delete; 404 if missing; **409** if still referenced (FK 547) |

No auth exceptions.

---

## Backend Notes

### Models

```csharp
public class PublishStatus
{
    public byte Pkid { get; set; }
    public string Description { get; set; } = string.Empty;
    public bool IsDraft { get; set; }
    public bool IsPublished { get; set; }
    public bool IsDiscontinued { get; set; }
}

public class PublishStatusRequest
{
    [Required, Range(0, 255)]
    public int? Pkid { get; set; }          // user-supplied; int? so a missing value is a 400, not a silent 0
    [Required, StringLength(50)]
    public string Description { get; set; } = string.Empty;
    public bool IsDraft { get; set; }
    public bool IsPublished { get; set; }
    public bool IsDiscontinued { get; set; }
}

public class PublishStatusQuery
{
    public string? Keyword { get; set; }
    public bool? IsDraft { get; set; }
    public bool? IsPublished { get; set; }
    public bool? IsDiscontinued { get; set; }
}

public class PublishStatusLookup
{
    public byte Pkid { get; set; }
    public string Description { get; set; } = string.Empty;
}
```

### SQL — SELECT

```sql
SELECT s.pkid AS Pkid, s.Description, s.IsDraft, s.IsPublished, s.IsDiscontinued
FROM PublishStatus s
-- WHERE built dynamically from PublishStatusQuery
ORDER BY s.pkid ASC
```

### SQL — INSERT

`pkid` is **included** (no IDENTITY); no `SCOPE_IDENTITY()` — the created id is the request's pkid.

```sql
INSERT INTO PublishStatus (pkid, Description, IsDraft, IsPublished, IsDiscontinued)
VALUES (@Pkid, @Description, @IsDraft, @IsPublished, @IsDiscontinued);
```

### SQL — UPDATE

```sql
UPDATE PublishStatus
SET Description = @Description, IsDraft = @IsDraft, IsPublished = @IsPublished, IsDiscontinued = @IsDiscontinued
WHERE pkid = @Pkid;
```

### SQL — DELETE

```sql
DELETE FROM PublishStatus WHERE pkid = @Pkid;
```
Catch `SqlException.Number == 547` → `DeleteResult.InUse` → controller returns 409.

### Special Column Notes

- Non-identity `tinyint` PK: route `{id:int}`; controller returns 404 for ids outside 0–255.
- Controller trims `Description` before saving.
- No RowAudit infrastructure exists in this codebase yet → no audit logging (consistent with AppRole).

---

## Frontend Notes

### Routes

| Path | Component |
|------|-----------|
| `/publish-statuses` | `PublishStatusList` |
| `/publish-statuses/new` | `PublishStatusForm` |
| `/publish-statuses/:id` | `PublishStatusDetail` |
| `/publish-statuses/:id/edit` | `PublishStatusForm` |

### Model (TS)

```ts
export interface PublishStatus { pkid: number; description: string; isDraft: boolean; isPublished: boolean; isDiscontinued: boolean; }
export interface PublishStatusRequest { pkid: number; description: string; isDraft: boolean; isPublished: boolean; isDiscontinued: boolean; }
export interface PublishStatusQuery { keyword?: string | null; isDraft?: boolean | null; isPublished?: boolean | null; isDiscontinued?: boolean | null; }
```

### List

- Columns: 主代碼, 狀態說明, 草稿, 已發布, 已停用 (bools as `pi-check` / `pi-minus` icons), 操作 (檢視 / 編輯 / 刪除)
- All columns sortable; default `pkid ASC`; 20 rows/page.
- Filter drawer: keyword input; three tri-state `p-select` (`appendTo="body"`, `showClear`).

### Detail

- `detail-grid` of all five fields; bools shown as 是 / 否.
- Toolbar: 返回 / 刪除 / 編輯.

### Form

| Field | Widget | Rules |
|-------|--------|-------|
| pkid | `p-inputnumber` (min 0, max 255, no grouping) | required; **disabled in edit** (hint: 主代碼建立後不可修改) |
| description | `input pInputText` maxlength 50 | required, trimmed |
| isDraft / isPublished / isDiscontinued | `p-checkbox [binary]="true"` | default false |

No lookups needed → no `forkJoin`; edit mode loads via `getById`.
On save, navigate to `/publish-statuses/{pkid}`; API 409 keeps the user on the page.

### Delete Confirmation Message

```
確定要刪除主代碼 <b>${item.pkid}</b>「${item.description}」？
```

### Session Storage Keys

| Key | Contents |
|-----|----------|
| `publish-status-list-filters` | Last query filter values |
| `publish-status-list-sort` | `{ sortField, sortOrder }` |
| `publish-status-list-page` | `{ first, rows }` |

No incoming query params.

### Sidebar

Existing group **系統管理 Admin** → item `發布狀態 PublishStatus`, icon `pi pi-flag`, route `/publish-statuses`.

---

## Tests

### Backend (`CMS.API.Tests/PublishStatuses/PublishStatusesControllerTests.cs`, WebApplicationFactory + in-memory fake)

- GetAll ordered by pkid; Query by keyword / each bool flag
- GetById found / 404 / out-of-range 404
- Create 201 + Location; duplicate pkid 409; missing pkid / blank or >50-char description / pkid > 255 → 400
- Update 204 + persisted; missing 404; invalid 400
- Delete 204; missing 404; in-use 409
- `GET /api/lookups/publish-statuses` returns slim list ordered by pkid

### Frontend

- `publish-status.service.spec.ts` — URL/verb/body of each method
- `publish-status-list.spec.ts` — init query, render, session restore, drawer search, clear, delete confirm
- `publish-status-detail.spec.ts` — field render, not-found, nav, delete
- `publish-status-form.spec.ts` — required errors, range validation, create/update payloads, pkid locked in edit
- `lookup.service.spec.ts` — new `publishStatuses()` method

---

## Files to Create / Modify

| Side | File | Action |
|------|------|--------|
| API | `Models/PublishStatus.cs`, `PublishStatusRequest.cs`, `PublishStatusQuery.cs`, `PublishStatusLookup.cs` | Create |
| API | `Repositories/IPublishStatusRepository.cs`, `PublishStatusRepository.cs` | Create |
| API | `Controllers/PublishStatusesController.cs` | Create |
| API | `Repositories/ILookupRepository.cs`, `LookupRepository.cs`, `Controllers/LookupsController.cs` | Modify (lookup) |
| API | `Program.cs` | Modify (DI) |
| Tests | `PublishStatuses/PublishStatusesControllerTests.cs`, `Infrastructure/FakePublishStatusRepository.cs`, `Infrastructure/FakeLookupRepository.cs` | Create |
| Tests | `Infrastructure/CmsApiFactory.cs` | Modify |
| NG | `features/publish-statuses/publish-status.model.ts`, `publish-status.service.ts` (+ spec) | Create |
| NG | `features/publish-statuses/publish-status-{list,detail,form}/*` (+ specs) | Create |
| NG | `app.routes.ts`, `app.ts`, `core/services/lookup.service.ts` (+ spec) | Modify |
| NG | `core/utils/html.ts` (`escapeHtml`, moved out of `app-role-list.ts`); `app-role-list.ts`, `app-role-detail.ts` | Create / Modify (import) |
