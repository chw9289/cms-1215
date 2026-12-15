# Build Spec for Partner
- database schema: `.\database\course.sql`

---

## Summary

`Partner` is the master list of training partners / vendors (e.g. Microsoft, Cisco, AWS) whose
courses and certifications the site sells. Each row carries the partner's display names for
different pages (partner menu, course detail page), a short `AppKey` code, a logo image file
name and a `DisplayOrder`. It is the FK target of `Course`, `Certification` and
`PartnerCourseGroup`.

| Item | Detail |
|------|--------|
| Primary Key | `pkid` **smallint IDENTITY** (server-generated, never in the form) |
| Foreign Keys | None |
| Required Fields | `Name`, `AppKey`, `NameOnPartnerMenu`, `NameOnCourseDetailPage`, `DisplayOrder` |
| N-N Relationships | N/A (`PartnerCourseGroup` has its own pkid + payload columns → treated as a child entity, see Primary-Foreign Links) |
| Primary-Foreign Links | `Course.Partner_pkid`, `Certification.Partner_pkid`, `PartnerCourseGroup.Partner_pkid` (deferred — target features not built yet) |
| Query Filters | keyword (`Name`, `AppKey`, `NameOnPartnerMenu`, `NameOnCourseDetailPage`, `ImageFilename`) |
| Default Sort | `DisplayOrder ASC, pkid ASC` |

---

## Localization

### Chinese Table Name

- Partner: 合作廠商
- Description: 課程與認證的合作原廠／廠商主檔

### Chinese Column Names

- pkid: 主代碼
- Name: 廠商名稱
- AppKey: 關鍵字
- NameOnPartnerMenu: 選單顯示名稱
- NameOnCourseDetailPage: 課程頁顯示名稱
- DisplayOrder: 顯示順序
- ImageFilename: 圖檔名稱

---

## Required Fields

Required (NOT NULL, excluding IDENTITY PK):
- `Name` — nvarchar(50)
- `AppKey` — varchar(10)
- `NameOnPartnerMenu` — nvarchar(200)
- `NameOnCourseDetailPage` — nvarchar(50)
- `DisplayOrder` — int (form default `0`)

Optional (nullable):
- `ImageFilename` — varchar(50); blank is saved as `NULL`

All strings are trimmed by the controller; whitespace-only required strings are rejected (400).
No UNIQUE constraints exist in the schema (not even on `AppKey`), so no duplicate check / 409 on create.

---

## Foreign Keys

`Partner` has no foreign key columns.

N/A

---

## Foreign-Primary Links

N/A

---

## Primary-Foreign Links

Tables referencing `Partner.pkid` (all in course.sql):

- **Course** (`Partner_pkid`)
  - Column header: 對應課程
  - Button label: 查看課程 (icon: `pi pi-book`)
  - Link target: `/courses?partnerPkid={pkid}`
- **Certification** (`Partner_pkid`)
  - Column header: 對應認證
  - Button label: 查看認證 (icon: `pi pi-verified`)
  - Link target: `/certifications?partnerPkid={pkid}`
- **PartnerCourseGroup** (`Partner_pkid`)
  - Column header: 對應課程群組
  - Button label: 查看課程群組 (icon: `pi pi-sitemap`)
  - Link target: `/partner-course-groups?partnerPkid={pkid}`

Query param name accepted by each child list: `partnerPkid`.

**Deferred:** none of `/courses`, `/certifications`, `/partner-course-groups` exists in this app
yet, so these buttons are **not rendered** in this iteration. Add them to the list and detail
pages when those features are built.

Delete impact: deleting a partner still referenced by any of these tables fails with SQL error
547 → API returns **409 Conflict** with a readable message.

---

## N-N Relationships

N/A — `PartnerCourseGroup` (`pkid`, `Partner_pkid`, `CourseGroup_pkid`, `DisplayOrder`, `Description`)
has its own identity PK and payload columns, so it is managed as its own feature rather than
a junction synced from the Partner form.

---

## Query Filters

- **keyword**: string
  - LIKE on `Name`, `AppKey`, `NameOnPartnerMenu`, `NameOnCourseDetailPage`, `ImageFilename`
    (all short string columns; trimmed; blank = no filter)

No FK, bool, or date columns → no other filters.

---

## Lookup Endpoints Required

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/partners` | New | `{ pkid, name }[]` ordered by `DisplayOrder ASC, pkid ASC` — for Course / Certification / PartnerCourseGroup dropdowns |

---

## API Endpoints

| Method | Route | Notes |
|--------|-------|-------|
| `GET` | `/api/partners` | List all |
| `POST` | `/api/partners/query` | Filtered query (body: `PartnerQuery`) |
| `GET` | `/api/partners/{id}` | Get by pkid; 404 if missing or outside smallint range |
| `POST` | `/api/partners` | Create → 201 + Location; 400 on validation |
| `PUT` | `/api/partners` | Update (pkid from body); 404 if missing; 400 on validation |
| `DELETE` | `/api/partners/{id}` | Delete; 404 if missing; **409** if still referenced (FK 547) |

No auth exceptions.

---

## Backend Notes

### Models

```csharp
public class Partner
{
    public short Pkid { get; set; }
    public string Name { get; set; } = string.Empty;
    public string AppKey { get; set; } = string.Empty;
    public string NameOnPartnerMenu { get; set; } = string.Empty;
    public string NameOnCourseDetailPage { get; set; } = string.Empty;
    public int DisplayOrder { get; set; }
    public string? ImageFilename { get; set; }
}

public class PartnerRequest
{
    public short Pkid { get; set; }                       // ignored on create; identifies the row on update
    [Required, StringLength(50)]  public string Name { get; set; } = string.Empty;
    [Required, StringLength(10)]  public string AppKey { get; set; } = string.Empty;
    [Required, StringLength(200)] public string NameOnPartnerMenu { get; set; } = string.Empty;
    [Required, StringLength(50)]  public string NameOnCourseDetailPage { get; set; } = string.Empty;
    [Required]                    public int? DisplayOrder { get; set; }   // int? so omitted = 400, not silent 0
    [StringLength(50)]            public string? ImageFilename { get; set; }
}

public class PartnerQuery
{
    public string? Keyword { get; set; }
}

public class PartnerLookup
{
    public short Pkid { get; set; }
    public string Name { get; set; } = string.Empty;
}
```

### SQL — SELECT

```sql
SELECT p.pkid AS Pkid, p.Name, p.AppKey, p.NameOnPartnerMenu, p.NameOnCourseDetailPage,
       p.DisplayOrder, p.ImageFilename
FROM Partner p
-- WHERE (p.Name LIKE @Keyword OR p.AppKey LIKE @Keyword OR p.NameOnPartnerMenu LIKE @Keyword
--        OR p.NameOnCourseDetailPage LIKE @Keyword OR p.ImageFilename LIKE @Keyword)
ORDER BY p.DisplayOrder ASC, p.pkid ASC
```

### SQL — INSERT

```sql
INSERT INTO Partner (Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename)
VALUES (@Name, @AppKey, @NameOnPartnerMenu, @NameOnCourseDetailPage, @DisplayOrder, @ImageFilename);
SELECT CAST(SCOPE_IDENTITY() AS smallint);
```

### SQL — UPDATE

```sql
UPDATE Partner
SET Name = @Name, AppKey = @AppKey, NameOnPartnerMenu = @NameOnPartnerMenu,
    NameOnCourseDetailPage = @NameOnCourseDetailPage, DisplayOrder = @DisplayOrder,
    ImageFilename = @ImageFilename
WHERE pkid = @Pkid;
```

### SQL — DELETE

```sql
DELETE FROM Partner WHERE pkid = @Pkid;
```
Catch `SqlException.Number == 547` → `DeleteResult.InUse` → controller returns 409.

### Special Column Notes

- `smallint` IDENTITY PK: route `{id:int}`; controller returns 404 for ids outside 1–32767.
- `AppKey` / `ImageFilename` are `varchar` — passed as `DbType.AnsiString` to avoid implicit conversions.
- Controller trims all strings; blank `ImageFilename` → `NULL`.
- No RowAudit infrastructure exists in this codebase yet → no audit logging (consistent with AppRole / PublishStatus).

---

## Frontend Notes

### Routes

| Path | Component |
|------|-----------|
| `/partners` | `PartnerList` |
| `/partners/new` | `PartnerForm` |
| `/partners/:id` | `PartnerDetail` |
| `/partners/:id/edit` | `PartnerForm` |

### Model (TS)

```ts
export interface Partner {
  pkid: number; name: string; appKey: string; nameOnPartnerMenu: string;
  nameOnCourseDetailPage: string; displayOrder: number; imageFilename: string | null;
}
export interface PartnerRequest {
  pkid: number; name: string; appKey: string; nameOnPartnerMenu: string;
  nameOnCourseDetailPage: string; displayOrder: number; imageFilename: string | null;
}
export interface PartnerQuery { keyword?: string | null; }
```

### List

- Columns: 主代碼, 廠商名稱, 關鍵字, 選單顯示名稱, 課程頁顯示名稱, 顯示順序, 圖檔名稱, 操作 (檢視 / 編輯 / 刪除)
- All data columns sortable; default `displayOrder ASC`; 20 rows/page.
- Filter drawer: keyword input only (placeholder lists searched columns).

### Detail

- `detail-grid` of all seven fields; empty `imageFilename` shown as `—`.
- Toolbar: 返回 / 刪除 / 編輯.

### Form

| Field | Widget | Rules |
|-------|--------|-------|
| name | `input pInputText` maxlength 50 | required, not blank |
| appKey | `input pInputText` maxlength 10 | required, not blank |
| nameOnPartnerMenu | `input pInputText` maxlength 200 | required, not blank |
| nameOnCourseDetailPage | `input pInputText` maxlength 50 | required, not blank |
| displayOrder | `p-inputnumber` (no grouping) | required; default 0 |
| imageFilename | `input pInputText` maxlength 50 | optional; blank → null |

pkid is IDENTITY → not shown in the form. No lookups → no `forkJoin`; edit mode loads via `getById`.
On save, navigate to `/partners/{pkid}` (create uses the pkid returned in the 201 body).

### Delete Confirmation Message

```
確定要刪除主代碼 <b>${item.pkid}</b>「${item.name}」？
```

### Session Storage Keys

| Key | Contents |
|-----|----------|
| `partner-list-filters` | Last query filter values |
| `partner-list-sort` | `{ sortField, sortOrder }` |
| `partner-list-page` | `{ first, rows }` |

No incoming query params.

### Sidebar

New group **課程管理 Course** (icon `pi pi-book`) → item `合作廠商 Partner`, icon `pi pi-building`, route `/partners`.

---

## Tests

### Backend (`CMS.API.Tests/Partners/PartnersControllerTests.cs`, WebApplicationFactory + in-memory fake)

- GetAll ordered by DisplayOrder then pkid; Query by keyword across each searched column (trimmed, case-insensitive)
- GetById found / 404 / out-of-range 404
- Create 201 + Location + trimmed values + blank image → null; missing / blank / too-long required fields → 400; missing DisplayOrder → 400
- Update 204 + persisted; missing 404; invalid 400
- Delete 204; missing 404; in-use 409
- `GET /api/lookups/partners` returns slim list ordered by DisplayOrder

### Frontend

- `partner.service.spec.ts` — URL/verb/body of each method
- `partner-list.spec.ts` — init query, render, default sort, session restore, drawer search, clear, nav, delete confirm
- `partner-detail.spec.ts` — field render, empty image dash, not-found, nav, delete (+409 stays)
- `partner-form.spec.ts` — required errors, maxlength, create/update payloads (trimmed, blank image → null), API error stays
- `lookup.service.spec.ts` — new `partners()` method

---

## Files to Create / Modify

| Side | File | Action |
|------|------|--------|
| API | `Models/Partner.cs`, `PartnerRequest.cs`, `PartnerQuery.cs`, `PartnerLookup.cs` | Create |
| API | `Repositories/IPartnerRepository.cs`, `PartnerRepository.cs` | Create |
| API | `Controllers/PartnersController.cs` | Create |
| API | `Repositories/ILookupRepository.cs`, `LookupRepository.cs`, `Controllers/LookupsController.cs` | Modify (lookup) |
| API | `Program.cs` | Modify (DI) |
| Tests | `Partners/PartnersControllerTests.cs`, `Infrastructure/FakePartnerRepository.cs` | Create |
| Tests | `Infrastructure/CmsApiFactory.cs`, `Infrastructure/FakeLookupRepository.cs` | Modify |
| NG | `features/partners/partner.model.ts`, `partner.service.ts` (+ spec) | Create |
| NG | `features/partners/partner-{list,detail,form}/*` (+ specs) | Create |
| NG | `app.routes.ts`, `app.ts`, `core/services/lookup.service.ts` (+ spec) | Modify |
