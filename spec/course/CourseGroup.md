# Build Spec for CourseGroup
- database schema: `.\database\course.sql`

---

## Summary

`CourseGroup` is a small master list of course groupings (e.g. 雲端, 資安, 程式開發) used to
categorise courses. Each row is just an identity `pkid` and a `Description`. It is the FK target
of `Course.CourseGroup_pkid` (nullable) and `PartnerCourseGroup.CourseGroup_pkid`.

| Item | Detail |
|------|--------|
| Primary Key | `pkid` **smallint IDENTITY** (server-generated, never in the form) |
| Foreign Keys | None |
| Required Fields | `Description` |
| N-N Relationships | N/A (`PartnerCourseGroup` has its own pkid + payload columns → child entity, see Primary-Foreign Links) |
| Primary-Foreign Links | `Course.CourseGroup_pkid`, `PartnerCourseGroup.CourseGroup_pkid` (deferred — target features not built yet) |
| Query Filters | keyword (`Description`) |
| Default Sort | `pkid DESC` (no DisplayOrder column) |

---

## Localization

### Chinese Table Name

- CourseGroup: 課程群組
- Description: 課程分類群組主檔

### Chinese Column Names

- pkid: 主代碼
- Description: 群組名稱

---

## Required Fields

Required (NOT NULL, excluding IDENTITY PK):
- `Description` — nvarchar(100)

Optional (nullable): none.

The controller trims `Description`; whitespace-only is rejected (400).
No UNIQUE constraints in the schema → no duplicate check / 409 on create.

---

## Foreign Keys

`CourseGroup` has no foreign key columns.

N/A

---

## Foreign-Primary Links

N/A

---

## Primary-Foreign Links

Tables referencing `CourseGroup.pkid`:

- **Course** (`CourseGroup_pkid`, nullable) — course.sql
  - Column header: 對應課程
  - Button label: 查看課程 (icon: `pi pi-book`)
  - Link target: `/courses?courseGroupPkid={pkid}`
- **PartnerCourseGroup** (`CourseGroup_pkid`) — course.sql / promotion.sql
  - Column header: 對應廠商課程群組
  - Button label: 查看廠商課程群組 (icon: `pi pi-sitemap`)
  - Link target: `/partner-course-groups?courseGroupPkid={pkid}`

Query param name accepted by each child list: `courseGroupPkid`.

**Course link built** (with the Course feature): 查看課程 button in the list row (column 對應課程) and the
detail toolbar. The PartnerCourseGroup link remains **deferred** until that feature exists.

Delete impact: deleting a group still referenced fails with SQL error 547 → API returns
**409 Conflict** with a readable message.

---

## N-N Relationships

N/A — `PartnerCourseGroup` (`pkid`, `Partner_pkid`, `CourseGroup_pkid`, `DisplayOrder`, `Description`)
has its own identity PK and payload, so it is managed as its own feature.

---

## Query Filters

- **keyword**: string — LIKE on `Description` (trimmed; blank = no filter)

No FK, bool, or date columns → no other filters.

---

## Lookup Endpoints Required

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/course-groups` | New | `{ pkid, description }[]` ordered by `Description ASC, pkid ASC` — for Course / PartnerCourseGroup dropdowns |

---

## API Endpoints

| Method | Route | Notes |
|--------|-------|-------|
| `GET` | `/api/course-groups` | List all |
| `POST` | `/api/course-groups/query` | Filtered query (body: `CourseGroupQuery`) |
| `GET` | `/api/course-groups/{id}` | Get by pkid; 404 if missing or outside smallint range |
| `POST` | `/api/course-groups` | Create → 201 + Location; 400 on validation |
| `PUT` | `/api/course-groups` | Update (pkid from body); 404 if missing; 400 on validation |
| `DELETE` | `/api/course-groups/{id}` | Delete; 404 if missing; **409** if still referenced (FK 547) |

No auth exceptions.

---

## Backend Notes

### Models

```csharp
public class CourseGroup
{
    public short Pkid { get; set; }
    public string Description { get; set; } = string.Empty;
}

public class CourseGroupRequest
{
    public short Pkid { get; set; }                        // ignored on create; identifies the row on update
    [Required, StringLength(100)] public string Description { get; set; } = string.Empty;
}

public class CourseGroupQuery
{
    public string? Keyword { get; set; }
}

public class CourseGroupLookup
{
    public short Pkid { get; set; }
    public string Description { get; set; } = string.Empty;
}
```

### SQL — SELECT

```sql
SELECT g.pkid AS Pkid, g.Description
FROM CourseGroup g
-- WHERE g.Description LIKE @Keyword
ORDER BY g.pkid DESC
```

### SQL — INSERT

```sql
INSERT INTO CourseGroup (Description) VALUES (@Description);
SELECT CAST(SCOPE_IDENTITY() AS smallint);
```

### SQL — UPDATE

```sql
UPDATE CourseGroup SET Description = @Description WHERE pkid = @Pkid;
```

### SQL — DELETE

```sql
DELETE FROM CourseGroup WHERE pkid = @Pkid;
```
Catch `SqlException.Number == 547` → `DeleteResult.InUse` → controller returns 409.

### Special Column Notes

- `smallint` IDENTITY PK: route `{id:int}`; controller returns 404 for ids outside 1–32767.
- No RowAudit infrastructure exists in this codebase yet → no audit logging (consistent with Partner / PublishStatus).

---

## Frontend Notes

### Routes

| Path | Component |
|------|-----------|
| `/course-groups` | `CourseGroupList` |
| `/course-groups/new` | `CourseGroupForm` |
| `/course-groups/:id` | `CourseGroupDetail` |
| `/course-groups/:id/edit` | `CourseGroupForm` |

### Model (TS)

```ts
export interface CourseGroup { pkid: number; description: string; }
export interface CourseGroupRequest { pkid: number; description: string; }
export interface CourseGroupQuery { keyword?: string | null; }
```

### List

- Columns: 主代碼, 群組名稱, 操作 (檢視 / 編輯 / 刪除)
- Both data columns sortable; default `pkid DESC`; 20 rows/page.
- Filter drawer: keyword input only.

### Detail

- `detail-grid` of pkid + description. Toolbar: 返回 / 刪除 / 編輯.

### Form

| Field | Widget | Rules |
|-------|--------|-------|
| description | `input pInputText` maxlength 100 | required, not blank |

pkid is IDENTITY → not shown. No lookups → no `forkJoin`; edit mode loads via `getById`.
On save, navigate to `/course-groups/{pkid}`.

### Delete Confirmation Message

```
確定要刪除主代碼 <b>${item.pkid}</b>「${item.description}」？
```

### Session Storage Keys

| Key | Contents |
|-----|----------|
| `course-group-list-filters` | Last query filter values |
| `course-group-list-sort` | `{ sortField, sortOrder }` |
| `course-group-list-page` | `{ first, rows }` |

No incoming query params.

### Sidebar

Existing group **課程管理 Course** → item `課程群組 Course Group`, icon `pi pi-sitemap`, route `/course-groups`.

---

## Tests

### Backend (`CMS.API.Tests/CourseGroups/CourseGroupsControllerTests.cs`, WebApplicationFactory + in-memory fake)

- GetAll ordered by pkid DESC; Query by keyword (trimmed, case-insensitive)
- GetById found / 404 / out-of-range 404
- Create 201 + Location + trimmed value; missing / blank / too-long Description → 400
- Update 204 + persisted; missing 404; invalid 400
- Delete 204; missing 404; in-use 409
- `GET /api/lookups/course-groups` returns slim list ordered by Description

### Frontend

- `course-group.service.spec.ts` — URL/verb/body of each method
- `course-group-list.spec.ts` — init query, render, default sort, session restore, drawer search, clear, nav, delete confirm
- `course-group-detail.spec.ts` — field render, not-found, nav, delete (+409 stays)
- `course-group-form.spec.ts` — required/blank/maxlength errors, create/update payloads (trimmed), API error stays
- `lookup.service.spec.ts` — new `courseGroups()` method

---

## Files to Create / Modify

| Side | File | Action |
|------|------|--------|
| API | `Models/CourseGroup.cs`, `CourseGroupRequest.cs`, `CourseGroupQuery.cs`, `CourseGroupLookup.cs` | Create |
| API | `Repositories/ICourseGroupRepository.cs`, `CourseGroupRepository.cs` | Create |
| API | `Controllers/CourseGroupsController.cs` | Create |
| API | `Repositories/ILookupRepository.cs`, `LookupRepository.cs`, `Controllers/LookupsController.cs` | Modify (lookup) |
| API | `Program.cs` | Modify (DI) |
| Tests | `CourseGroups/CourseGroupsControllerTests.cs`, `Infrastructure/FakeCourseGroupRepository.cs` | Create |
| Tests | `Infrastructure/CmsApiFactory.cs`, `Infrastructure/FakeLookupRepository.cs` | Modify |
| NG | `features/course-groups/course-group.model.ts`, `course-group.service.ts` (+ spec) | Create |
| NG | `features/course-groups/course-group-{list,detail,form}/*` (+ specs) | Create |
| NG | `app.routes.ts`, `app.ts`, `core/services/lookup.service.ts` (+ spec) | Modify |
