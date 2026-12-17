# Build Spec for Course
- database schema: `.\database\course.sql`

---

## Summary

`Course` is the central entity of the course sub-system: one row per training course a partner
(原廠) offers. It carries identifiers (`CourseId` 簡介代碼, `ProdCourseId` 科目代碼, `FriendlyUrl`),
scheduling dates, hours / price / credit, long descriptive content (objective, outline,
prerequisites …) and display metadata. It references `Partner`, `CourseGroup` and
`PublishStatus`, has two N-N relationships (`Certification`, `JobCategory`) and is the parent of
`CourseFAQ`, `CourseRelatedLink` and `HotCourse`.

| Item | Detail |
|------|--------|
| Primary Key | `pkid` **int IDENTITY** (server-generated, never in the form) |
| Foreign Keys | `Partner_pkid` → `Partner.pkid` (smallint); `CourseGroup_pkid` → `CourseGroup.pkid` (smallint, **nullable**, ON DELETE CASCADE); `PublishStatus_pkid` → `PublishStatus.pkid` (tinyint) |
| Required Fields | `Title`, `CourseId`, `ProdCourseId`, `FriendlyUrl`, `DisplayOrder`, `Partner_pkid`, `PublishStatus_pkid`, `ScheduleOn`, `ScheduleOff`, `Hour`, `ListPrice`, `LearningCredit`, `CanRepeat` |
| N-N Relationships | `CourseInCertification` (Course ↔ Certification), `CourseJobCategories` (Course ↔ JobCategory) — both cascade on Course delete |
| Primary-Foreign Links | `CourseFAQ`, `CourseRelatedLink`, `HotCourse` (`Course_pkid`) — deferred, features not built |
| Query Filters | keyword (`Title`, `OfficialTitle`, `CourseId`, `ProdCourseId`, `FriendlyUrl`); Partner / CourseGroup / PublishStatus dropdowns; `ScheduleOn` range; `ScheduleOff` range; `CanRepeat` tri-state |
| Default Sort | `DisplayOrder ASC, pkid DESC` |

---

## Localization

### Chinese Table Name

- Course: 課程
- Description: 訓練課程主檔（原廠、上架期間、時數、價格與課程內容）

### Chinese Column Names

Labels marked † were supplied by the user; the rest are inferred.

- pkid: 主代碼 †
- Title: 課程名稱 †
- OfficialTitle: 原廠課程名稱
- CourseId: 簡介代碼 †
- ProdCourseId: 科目代碼 †
- FriendlyUrl: 友善網址
- DisplayOrder: 顯示順序 †
- Partner_pkid: 原廠 †
- CourseGroup_pkid: 課程群組 †
- PublishStatus_pkid: 上架狀態 †
- ScheduleOn: 上架日期 †
- ScheduleOff: 下架日期 †
- Hour: 時數 †
- ListPrice: 定價 †
- LearningCredit: 點數 †
- Material: 教材
- Objective: 課程目標
- Target: 適合對象
- Prerequisites: 預備知識
- Outline: 課程大綱
- TowardCertOrExam: 相關認證／考試
- Note: 備註
- OtherInfo: 其他資訊
- CanRepeat: 允許重聽 †
- (N-N) CertificationPkids: 相關認證
- (N-N) JobCategoryPkids: 職務類別

---

## Required Fields

Required (NOT NULL, excluding IDENTITY PK):
- `Title` — nvarchar(200)
- `CourseId` — varchar(50)
- `ProdCourseId` — varchar(50)
- `FriendlyUrl` — nvarchar(100)
- `DisplayOrder` — int (form default `0`)
- `Partner_pkid` — smallint
- `PublishStatus_pkid` — tinyint
- `ScheduleOn` — date (form default today)
- `ScheduleOff` — date (form default ScheduleOn + 10 years); must be ≥ `ScheduleOn` → else 400
- `Hour` — smallint, 0–32767 (DB default 0)
- `ListPrice` — decimal(9,0), 0–999,999,999 (DB default 0)
- `LearningCredit` — decimal(9,1), 0–99,999,999.9, at most 1 decimal place (DB default 0)
- `CanRepeat` — bit (DB default 0, form default unchecked)

Optional (nullable) — blank strings are stored as `NULL`:
- `OfficialTitle` — nvarchar(300)
- `CourseGroup_pkid` — smallint
- `Material` — nvarchar(500)
- `Objective` — nvarchar(4000)
- `Target` — nvarchar(500)
- `Prerequisites` — nvarchar(4000)
- `Outline` — nvarchar(max)
- `TowardCertOrExam` — nvarchar(max)
- `Note` — nvarchar(4000)
- `OtherInfo` — nvarchar(4000)

All strings are trimmed by the controller; whitespace-only required strings are rejected (400).
No UNIQUE constraints exist (not even on `CourseId` / `FriendlyUrl`), so no duplicate check / 409 on create.
Long-text fields (`Objective`, `Outline` …) are trimmed only at the ends; inner line breaks are kept.

---

## Foreign Keys

List and detail show the referenced row's label (JOIN); form and filter drawer use lookup dropdowns.

- **Partner_pkid** → `Partner.pkid` (smallint, required)
  - Alias `c.Partner_pkid AS PartnerPkid`; nav object `Partner { Pkid, Name }`
  - Option label = `Name`; order by `DisplayOrder ASC, pkid ASC` (`GET /api/lookups/partners`)
- **CourseGroup_pkid** → `CourseGroup.pkid` (smallint, **nullable** — `LEFT JOIN`, dropdown has clear (×) → "無")
  - Alias `CourseGroupPkid`; nav object `CourseGroup { Pkid, Description }` (null when not set)
  - Option label = `Description`; order by `Description ASC, pkid ASC` (`GET /api/lookups/course-groups`)
- **PublishStatus_pkid** → `PublishStatus.pkid` (tinyint, required)
  - Alias `PublishStatusPkid`; nav object `PublishStatus { Pkid, Description }`
  - Option label = `Description`; order by `pkid ASC` (`GET /api/lookups/publish-statuses`)

A non-existent FK value on create/update → SQL error 547 → **400 Bad Request** with a readable message.

---

## Foreign-Primary Links

Shown in list (label cell is a link), detail (label is a link) — target features all exist:

- `PartnerPkid` → `/partners/{partnerPkid}`
- `CourseGroupPkid` → `/course-groups/{courseGroupPkid}` (only when not null; otherwise `—`)
- `PublishStatusPkid` → `/publish-statuses/{publishStatusPkid}`

---

## Primary-Foreign Links

### Outbound (from Course to its children)

Tables referencing `Course.pkid`:

- **CourseFAQ** (`Course_pkid`) — 對應課程問答 / 查看 FAQ (`pi pi-question-circle`) → `/course-faqs?coursePkid={pkid}`
- **CourseRelatedLink** (`Course_pkid`) — 對應相關連結 / 查看相關連結 (`pi pi-link`) → `/course-related-links?coursePkid={pkid}`
- **HotCourse** (`Course_pkid`) — 對應熱門課程 / 查看熱門課程 (`pi pi-star`) → `/hot-courses?coursePkid={pkid}`

(`CourseRecomm` refers to `CourseId` by value only — no FK.)

**Deferred:** none of these features exists yet, so the buttons are **not rendered** in this iteration.

Delete impact: `CourseFAQ`, `CourseRelatedLink`, `HotCourse` have no cascade → deleting a course
still referenced fails with SQL error 547 → **409 Conflict**. Junction rows in
`CourseInCertification` / `CourseJobCategories` cascade automatically.

### Inbound (now enabled on the parent features)

Course is the child list the Partner, CourseGroup and PublishStatus specs deferred. This iteration
adds their 查看課程 button (icon `pi pi-book`, column header 對應課程) to the parent **list rows and detail pages**:

| Parent | Link target |
|--------|-------------|
| Partner | `/courses?partnerPkid={pkid}` |
| CourseGroup | `/courses?courseGroupPkid={pkid}` |
| PublishStatus | `/courses?publishStatusPkid={pkid}` |

The Course list reads these query params; when any is present it **replaces** the saved filters
(all other filters cleared, page reset to 0) and is persisted as the new filter state.

---

## N-N Relationships

### CourseInCertification — Course ↔ Certification

- Junction: `CourseInCertification (Course_pkid int, Certification_pkid int)`, PK on both
- Lookup: **new** `GET /api/lookups/certifications` → `{ pkid, title, partnerName }[]`
  (`RTRIM(Title)` — `Title` is `nchar(100)` and nullable → `ISNULL(..., '')`), ordered by
  `Partner.DisplayOrder, Partner.pkid, Title, pkid`. Option label `title（partnerName）`.
- Request / response field: `CertificationPkids: List<int>` (response populated on GET by pkid only)
- Detail: comma-free chip list of labels (`—` when empty). List page: not shown.
- Form: `p-multiselect` (`display="chip"`, `[filter]="true"`, `[maxSelectedLabels]="9999"`, virtual scroll at 100+).

### CourseJobCategories — Course ↔ JobCategory

- Junction: `CourseJobCategories (Course_pkid int, JobCategory_pkid smallint)`, PK on both
- Lookup: **new** `GET /api/lookups/job-categories` → `{ pkid, description }[]` ordered by `Description, pkid`
- Request / response field: `JobCategoryPkids: List<short>`
- Detail / form: same patterns as certifications.

Sync on save (inside one transaction together with the Course INSERT/UPDATE):
1. `DELETE FROM CourseInCertification WHERE Course_pkid = @Pkid` (update only)
2. `INSERT INTO CourseInCertification (Course_pkid, Certification_pkid) VALUES (@Pkid, @Id)` for each distinct id
3. Same for `CourseJobCategories` / `JobCategoryPkids`

Unknown ids → 547 → whole transaction rolled back → 400.

---

## Query Filters

- **keyword**: LIKE on `Title`, `OfficialTitle`, `CourseId`, `ProdCourseId`, `FriendlyUrl`
  (trimmed; blank = no filter). Long-text columns are excluded.
- **partnerPkid** (`short?`): exact `c.Partner_pkid`; dropdown from `/api/lookups/partners` (label `name`)
- **courseGroupPkid** (`short?`): exact `c.CourseGroup_pkid`; dropdown from `/api/lookups/course-groups` (label `description`)
- **publishStatusPkid** (`byte?`): exact `c.PublishStatus_pkid`; dropdown from `/api/lookups/publish-statuses` (label `description`)
- **canRepeat** (`bool?`): tri-state select 是 / 否 / (clear = 全部)
- **ScheduleOn range**: `scheduleOnFrom` ≤ `ScheduleOn` ≤ `scheduleOnTo` (both inclusive, each optional)
- **ScheduleOff range**: `scheduleOffFrom` ≤ `ScheduleOff` ≤ `scheduleOffTo`

Dropdowns use `appendTo="body"`, `[showClear]="true"`, `[filter]="true"` for 10+ options.

---

## Lookup Endpoints Required

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/partners` | Exists | `{ pkid, name }[]` |
| `GET /api/lookups/course-groups` | Exists | `{ pkid, description }[]` |
| `GET /api/lookups/publish-statuses` | Exists | `{ pkid, description }[]` |
| `GET /api/lookups/certifications` | **New** | `{ pkid, title, partnerName }[]` |
| `GET /api/lookups/job-categories` | **New** | `{ pkid, description }[]` |
| `GET /api/lookups/courses` | **New** (Course is an FK target of CourseFAQ / CourseRelatedLink / HotCourse) | `{ pkid, courseId, title }[]` ordered by `CourseId, pkid`; label `courseId + ' ' + title` |

---

## API Endpoints

| Method | Route | Notes |
|--------|-------|-------|
| `GET` | `/api/courses` | List all (list columns only — long text omitted) |
| `POST` | `/api/courses/query` | Filtered query (body: `CourseQuery`) |
| `GET` | `/api/courses/{id}` | Get by pkid — all columns + N-N pkid lists; 404 if missing |
| `POST` | `/api/courses` | Create → 201 + Location + body; 400 on validation / bad FK |
| `PUT` | `/api/courses` | Update (pkid from body) → 204; 404 if missing; 400 on validation / bad FK |
| `DELETE` | `/api/courses/{id}` | Delete → 204; 404 if missing; **409** if referenced by CourseFAQ / CourseRelatedLink / HotCourse |

No auth exceptions. **Out of scope this iteration** (from the sample spec): copy endpoint,
QR code, print-to-PDF, CourseRelatedLink / CourseRecomm sub-panels.

---

## Backend Notes

### Models

```csharp
public class Course                                  // response
{
    public int Pkid { get; set; }
    public string Title { get; set; } = "";
    public string? OfficialTitle { get; set; }
    public string CourseId { get; set; } = "";
    public string ProdCourseId { get; set; } = "";
    public string FriendlyUrl { get; set; } = "";
    public int DisplayOrder { get; set; }
    public short PartnerPkid { get; set; }
    public short? CourseGroupPkid { get; set; }
    public byte PublishStatusPkid { get; set; }
    public DateOnly ScheduleOn { get; set; }
    public DateOnly ScheduleOff { get; set; }
    public short Hour { get; set; }
    public decimal ListPrice { get; set; }
    public decimal LearningCredit { get; set; }
    public bool CanRepeat { get; set; }
    // Long text — null in list results, populated by GetById:
    public string? Material, Objective, Target, Prerequisites, Outline, TowardCertOrExam, Note, OtherInfo;
    // Nav objects (multi-mapped):
    public PartnerLookup? Partner { get; set; }
    public CourseGroupLookup? CourseGroup { get; set; }
    public PublishStatusLookup? PublishStatus { get; set; }
    // N-N — populated by GetById only:
    public List<int> CertificationPkids { get; set; } = [];
    public List<short> JobCategoryPkids { get; set; } = [];
}

public class CourseRequest                           // write DTO
{
    public int Pkid { get; set; }                    // ignored on create
    [Required, StringLength(200)] public string Title { get; set; } = "";
    [StringLength(300)]           public string? OfficialTitle { get; set; }
    [Required, StringLength(50)]  public string CourseId { get; set; } = "";
    [Required, StringLength(50)]  public string ProdCourseId { get; set; } = "";
    [Required, StringLength(100)] public string FriendlyUrl { get; set; } = "";
    [Required] public int? DisplayOrder { get; set; }
    [Required] public short? PartnerPkid { get; set; }
    public short? CourseGroupPkid { get; set; }
    [Required] public byte? PublishStatusPkid { get; set; }
    [Required] public DateOnly? ScheduleOn { get; set; }
    [Required] public DateOnly? ScheduleOff { get; set; }      // ≥ ScheduleOn (controller check)
    [Required, Range(0, 32767)] public short? Hour { get; set; }
    [Required, Range(typeof(decimal), "0", "999999999")] public decimal? ListPrice { get; set; }      // integer only
    [Required, Range(typeof(decimal), "0", "99999999.9")] public decimal? LearningCredit { get; set; } // ≤ 1 decimal
    public bool CanRepeat { get; set; }
    [StringLength(500)]  public string? Material { get; set; }
    [StringLength(4000)] public string? Objective { get; set; }
    [StringLength(500)]  public string? Target { get; set; }
    [StringLength(4000)] public string? Prerequisites { get; set; }
    public string? Outline { get; set; }               // nvarchar(max)
    public string? TowardCertOrExam { get; set; }      // nvarchar(max)
    [StringLength(4000)] public string? Note { get; set; }
    [StringLength(4000)] public string? OtherInfo { get; set; }
    public List<int> CertificationPkids { get; set; } = [];
    public List<short> JobCategoryPkids { get; set; } = [];
}

public class CourseQuery
{
    public string? Keyword { get; set; }
    public short? PartnerPkid { get; set; }
    public short? CourseGroupPkid { get; set; }
    public byte? PublishStatusPkid { get; set; }
    public DateOnly? ScheduleOnFrom { get; set; }
    public DateOnly? ScheduleOnTo { get; set; }
    public DateOnly? ScheduleOffFrom { get; set; }
    public DateOnly? ScheduleOffTo { get; set; }
    public bool? CanRepeat { get; set; }
}

public class CourseLookup { public int Pkid; public string CourseId; public string Title; }
public class CertificationLookup { public int Pkid; public string Title; public string PartnerName; }
public class JobCategoryLookup { public short Pkid; public string Description; }
```

Numeric fields are nullable in the request so an omitted value is a 400 rather than a silent 0.
Nav objects reuse the existing `PartnerLookup` / `CourseGroupLookup` / `PublishStatusLookup` classes.

### SQL — SELECT

List (`GetAllAsync` / `QueryAsync`) — no long-text columns:

```sql
SELECT c.pkid AS Pkid, c.Title, c.OfficialTitle, c.CourseId, c.ProdCourseId, c.FriendlyUrl,
       c.DisplayOrder, c.Partner_pkid AS PartnerPkid, c.CourseGroup_pkid AS CourseGroupPkid,
       c.PublishStatus_pkid AS PublishStatusPkid, c.ScheduleOn, c.ScheduleOff, c.Hour,
       c.ListPrice, c.LearningCredit, c.CanRepeat,
       p.pkid AS Pkid, p.Name,
       g.pkid AS Pkid, g.Description,
       s.pkid AS Pkid, s.Description
FROM Course c
JOIN Partner p        ON p.pkid = c.Partner_pkid
LEFT JOIN CourseGroup g ON g.pkid = c.CourseGroup_pkid
JOIN PublishStatus s  ON s.pkid = c.PublishStatus_pkid
WHERE 1 = 1 /* + filters */
ORDER BY c.DisplayOrder ASC, c.pkid DESC
```

Multi-map `Course, PartnerLookup, CourseGroupLookup, PublishStatusLookup` with `splitOn: "Pkid,Pkid,Pkid"`
(Dapper returns `null` for the CourseGroup segment when the LEFT JOIN misses).

Detail (`GetByIdAsync`) adds `c.Material, c.Objective, c.Target, c.Prerequisites, c.Outline,
c.TowardCertOrExam, c.Note, c.OtherInfo` before the nav columns, then on the same connection:

```sql
SELECT Certification_pkid FROM CourseInCertification WHERE Course_pkid = @pkid ORDER BY Certification_pkid;
SELECT JobCategory_pkid FROM CourseJobCategories WHERE Course_pkid = @pkid ORDER BY JobCategory_pkid;
```

### SQL — INSERT

```sql
INSERT INTO Course (Title, OfficialTitle, CourseId, ProdCourseId, FriendlyUrl, DisplayOrder,
    Partner_pkid, CourseGroup_pkid, PublishStatus_pkid, ScheduleOn, ScheduleOff, Hour,
    ListPrice, LearningCredit, Material, Objective, Target, Prerequisites, Outline,
    TowardCertOrExam, Note, OtherInfo, CanRepeat)
VALUES (@Title, @OfficialTitle, @CourseId, @ProdCourseId, @FriendlyUrl, @DisplayOrder,
    @PartnerPkid, @CourseGroupPkid, @PublishStatusPkid, @ScheduleOn, @ScheduleOff, @Hour,
    @ListPrice, @LearningCredit, @Material, @Objective, @Target, @Prerequisites, @Outline,
    @TowardCertOrExam, @Note, @OtherInfo, @CanRepeat);
SELECT CAST(SCOPE_IDENTITY() AS int);
```

### SQL — UPDATE

```sql
UPDATE Course
SET Title = @Title, OfficialTitle = @OfficialTitle, CourseId = @CourseId, ProdCourseId = @ProdCourseId,
    FriendlyUrl = @FriendlyUrl, DisplayOrder = @DisplayOrder, Partner_pkid = @PartnerPkid,
    CourseGroup_pkid = @CourseGroupPkid, PublishStatus_pkid = @PublishStatusPkid,
    ScheduleOn = @ScheduleOn, ScheduleOff = @ScheduleOff, Hour = @Hour, ListPrice = @ListPrice,
    LearningCredit = @LearningCredit, Material = @Material, Objective = @Objective, Target = @Target,
    Prerequisites = @Prerequisites, Outline = @Outline, TowardCertOrExam = @TowardCertOrExam,
    Note = @Note, OtherInfo = @OtherInfo, CanRepeat = @CanRepeat
WHERE pkid = @Pkid;
```

### SQL — DELETE

```sql
DELETE FROM Course WHERE pkid = @Pkid;   -- junction rows cascade
```
Catch `SqlException.Number == 547` → `DeleteResult.InUse` → 409.

### N-N Sync Pattern

See N-N Relationships. Create/Update run in a single `SqlTransaction`; 547 on any statement →
rollback → repository returns `SaveResult.InvalidReference` → controller 400.

### Special Column Notes

- `CourseId`, `ProdCourseId` are `varchar(50)` → passed as `DbString { IsAnsi = true }`.
- `ScheduleOn` / `ScheduleOff` are `date` → `DateOnly` (type handlers already registered in `Program.cs`).
- `ListPrice decimal(9,0)` must be a whole number; `LearningCredit decimal(9,1)` at most one decimal → controller 400 otherwise (SQL would silently round).
- `Certification.Title` is `nchar(100)` → `RTRIM()` in the certifications lookup.
- No RowAudit infrastructure exists in this codebase → no audit logging / `RowAuditBadgeComponent` (consistent with previous features).

---

## Frontend Notes

### Routes

| Path | Component |
|------|-----------|
| `/courses` | `CourseList` (accepts `?partnerPkid=`, `?courseGroupPkid=`, `?publishStatusPkid=`) |
| `/courses/new` | `CourseForm` |
| `/courses/:id` | `CourseDetail` |
| `/courses/:id/edit` | `CourseForm` |

### Model (TS)

```ts
export interface Course {
  pkid: number; title: string; officialTitle: string | null; courseId: string; prodCourseId: string;
  friendlyUrl: string; displayOrder: number;
  partnerPkid: number; courseGroupPkid: number | null; publishStatusPkid: number;
  scheduleOn: string; scheduleOff: string;              // 'yyyy-MM-dd'
  hour: number; listPrice: number; learningCredit: number; canRepeat: boolean;
  material: string | null; objective: string | null; target: string | null; prerequisites: string | null;
  outline: string | null; towardCertOrExam: string | null; note: string | null; otherInfo: string | null;
  partner: PartnerLookup | null; courseGroup: CourseGroupLookup | null; publishStatus: PublishStatusLookup | null;
  certificationPkids: number[]; jobCategoryPkids: number[];
}
export type CourseRequest = Omit<Course, 'partner' | 'courseGroup' | 'publishStatus'>;
export interface CourseQuery {
  keyword?: string | null; partnerPkid?: number | null; courseGroupPkid?: number | null;
  publishStatusPkid?: number | null; canRepeat?: boolean | null;
  scheduleOnFrom?: string | null; scheduleOnTo?: string | null;
  scheduleOffFrom?: string | null; scheduleOffTo?: string | null;
}
```

### List

Columns (user-specified order), all sortable; FK columns sort/show the nav label:

| Header | Field | Notes |
|--------|-------|-------|
| 主代碼 | `pkid` | |
| 顯示順序 | `displayOrder` | centered |
| 簡介代碼 | `courseId` | |
| 科目代碼 | `prodCourseId` | |
| 課程名稱 | `title` | |
| 原廠 | `partner.name` | link → `/partners/{partnerPkid}` |
| 課程群組 | `courseGroup.description` | link → `/course-groups/{courseGroupPkid}`; `—` if null |
| 上架狀態 | `publishStatus.description` | link → `/publish-statuses/{publishStatusPkid}` |
| 上架日期 | `scheduleOn` | `yyyy-MM-dd` |
| 下架日期 | `scheduleOff` | `yyyy-MM-dd` |
| 時數 | `hour` | right-aligned |
| 定價 | `listPrice` | `number:'1.0-0'` |
| 點數 | `learningCredit` | `number:'1.0-1'` |
| 允許重聽 | `canRepeat` | check / dash icon |
| 操作 | — | 檢視 / 編輯 / 刪除 |

- Default sort `displayOrder ASC` (server already returns `DisplayOrder, pkid DESC`); 20 rows/page; horizontal scroll.
- Filter drawer: keyword; 原廠 / 課程群組 / 上架狀態 selects; 允許重聽 tri-state; 上架日期 起–迄; 下架日期 起–迄 (`p-datepicker`, `dateFormat="yy-mm-dd"`, `appendTo="body"`, `showClear`).
- Lookups (partners, course groups, publish statuses) load via `forkJoin` on init; saved filters are restored, then overridden by incoming query params, then the query runs.

### Detail

- Cards: **基本資料** (pkid, titles, ids, friendlyUrl, displayOrder, 原廠 / 課程群組 / 上架狀態 links),
  **上架與價格** (dates, hour, listPrice, learningCredit, canRepeat 是/否), **課程內容** (eight long-text
  fields, `white-space: pre-line`, `—` when empty), **關聯** (相關認證 / 職務類別 chip lists from lookups).
- Toolbar: 返回 / 刪除 / 編輯.

### Form

| Field | Widget | Rules |
|-------|--------|-------|
| title | `input pInputText` maxlength 200 | required, not blank |
| officialTitle | `input pInputText` maxlength 300 | optional |
| courseId | `input pInputText` maxlength 50 | required, not blank |
| prodCourseId | `input pInputText` maxlength 50 | required, not blank |
| friendlyUrl | `input pInputText` maxlength 100 | required, not blank |
| displayOrder | `p-inputnumber` (no grouping) | required; default 0 |
| partnerPkid | `p-select` (filter) | required |
| courseGroupPkid | `p-select` (filter, showClear) | optional |
| publishStatusPkid | `p-select` | required |
| scheduleOn | `p-datepicker` `yy-mm-dd` | required; default today |
| scheduleOff | `p-datepicker` `yy-mm-dd` | required; ≥ scheduleOn (group validator) ; default scheduleOn + 10 y |
| hour | `p-inputnumber` 0–32767 | required; default 0 |
| listPrice | `p-inputnumber` 0–999,999,999, 0 decimals | required; default 0 |
| learningCredit | `p-inputnumber` 0–99,999,999.9, max 1 decimal | required; default 0 |
| canRepeat | `p-checkbox` binary | default false |
| material / target | `textarea pTextarea` maxlength 500 | optional |
| objective / prerequisites / note / otherInfo | `textarea pTextarea` maxlength 4000 | optional |
| outline / towardCertOrExam | `textarea pTextarea` (no max) | optional |
| certificationPkids | `p-multiselect` chips | optional |
| jobCategoryPkids | `p-multiselect` chips | optional |

- `forkJoin` of five lookups (partners, course groups, publish statuses, certifications, job categories) plus `getById` in edit mode.
- Dates: ISO string ↔ `Date` via `core/utils/date.util.ts` (`parseIsoDate`, `toIsoDate` — local components only, never `toISOString()`; `addYears`).
- **ScheduleOff auto-default (add mode only):** subscribing to `scheduleOn.valueChanges`, when the new
  value is a `Date` and `scheduleOff` has not been edited by the user (`!scheduleOff.dirty`), set
  `scheduleOff = addYears(scheduleOn, 10)` with `{ emitEvent: false }`. In edit mode there is no
  subscription and the loaded values are patched with `emitEvent: false`, so a stored ScheduleOff is
  never silently replaced.
- Blank optional strings → `null`; required strings trimmed.
- On save navigate to `/courses/{pkid}`.

### Delete Confirmation Message

```
確定要刪除主代碼 <b>${item.pkid}</b>「${item.courseId} ${item.title}」？
```

### Session Storage Keys

| Key | Contents |
|-----|----------|
| `course-list-filters` | Last query filter values |
| `course-list-sort` | `{ sortField, sortOrder }` |
| `course-list-page` | `{ first, rows }` |

Incoming `partnerPkid` / `courseGroupPkid` / `publishStatusPkid` query params override saved filter state.

### Date Handling

- Dates travel as `'yyyy-MM-dd'` strings (`DateOnly` JSON). Displayed as-is in list/detail.
- Form & filter datepickers convert with `parseIsoDate` / `toIsoDate` (local components).

### Sidebar

Existing group **課程管理 Course** → new item `課程 Course`, icon `pi pi-graduation-cap`, route `/courses`
(placed first in the group).

### Sub-panels (edit mode only)

N/A this iteration (CourseRelatedLink / CourseRecomm features not built).

---

## Tests

### Backend (`CMS.API.Tests/Courses/CoursesControllerTests.cs`, WebApplicationFactory + in-memory fake)

- GetAll ordered by DisplayOrder ASC, pkid DESC; nav labels populated; course group null when unset
- Query: keyword over each searched column (trimmed / blank = no filter); each FK filter; canRepeat true/false; ScheduleOn / ScheduleOff from/to inclusive bounds; combined filters
- GetById: found (all fields, long text, N-N lists) / 404
- Create: 201 + Location + trimmed values + blank optional → null + N-N stored (deduped); missing / blank / too-long required → 400; ScheduleOff < ScheduleOn → 400; ListPrice with decimals / LearningCredit with 2 decimals → 400; unknown partner / publish status / course group / certification / job category → 400
- Update: 204 + persisted (incl. N-N replace); missing 404; invalid 400
- Delete: 204 then 404; missing 404; still referenced 409
- Lookups: `/api/lookups/courses`, `/api/lookups/certifications`, `/api/lookups/job-categories` shape + order

### Frontend

- `course.service.spec.ts` — URL/verb/body of each method
- `course-list.spec.ts` — lookups + init query, FK labels/links rendered, default sort, session restore, query-param override, drawer search (FK / bool / date range → ISO), clear, nav, delete confirm
- `course-detail.spec.ts` — field render incl. FK links, empty dashes, N-N labels, not-found, nav, delete (+409 stays)
- `course-form.spec.ts` — defaults (today / +10 y), ScheduleOff auto-default & not overriding a user edit, required errors, maxlength, ScheduleOff < ScheduleOn error, create/update payloads (trimmed, blank → null, ISO dates, N-N), edit load keeps stored ScheduleOff, API error stays
- `lookup.service.spec.ts` — new `courses()`, `certifications()`, `jobCategories()`
- Partner / CourseGroup / PublishStatus list + detail specs — new 查看課程 button navigates with the right query param
- `app.spec.ts` — 課程 Course sidebar entry

---

## Files to Create / Modify

| Side | File | Action |
|------|------|--------|
| API | `Models/Course.cs`, `CourseRequest.cs`, `CourseQuery.cs`, `CourseLookup.cs`, `CertificationLookup.cs`, `JobCategoryLookup.cs` | Create |
| API | `Repositories/ICourseRepository.cs`, `CourseRepository.cs` | Create |
| API | `Controllers/CoursesController.cs` | Create |
| API | `Repositories/ILookupRepository.cs`, `LookupRepository.cs`, `Controllers/LookupsController.cs` | Modify (3 lookups) |
| API | `Program.cs` | Modify (DI) |
| Tests | `Courses/CoursesControllerTests.cs`, `Infrastructure/FakeCourseRepository.cs` | Create |
| Tests | `Infrastructure/CmsApiFactory.cs`, `Infrastructure/FakeLookupRepository.cs` | Modify |
| NG | `core/utils/date.util.ts` (+ spec) | Create |
| NG | `features/courses/course.model.ts`, `course.service.ts` (+ spec) | Create |
| NG | `features/courses/course-{list,detail,form}/*` (+ specs) | Create |
| NG | `app.routes.ts`, `app.ts`, `app.spec.ts`, `core/services/lookup.service.ts` (+ spec) | Modify |
| NG | `features/{partners,course-groups,publish-statuses}/*-{list,detail}/*` (+ specs) | Modify (查看課程 button) |
| Spec | `spec/course/Partner.md`, `spec/course/CourseGroup.md`, `spec/admin/PublishStatus.md` | Modify (course link no longer deferred) |
