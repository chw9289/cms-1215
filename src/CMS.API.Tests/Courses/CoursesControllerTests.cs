using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.Courses;

/// <summary>Endpoint tests for /api/courses. Each test gets a fresh factory (and fresh in-memory data).
/// Seed (pkid / DisplayOrder / partner / group / status / ScheduleOn → ScheduleOff / CanRepeat):
///   1 AZ-900  / 10 / Microsoft / 1 Cloud / 2 已發布 / 2026-01-01 → 2036-01-01 / true  (in use)
///   2 CCNA    / 20 / Cisco     / —       / 1 草稿   / 2026-03-01 → 2026-12-31 / false
///   3 SAA-C03 / 10 / AWS       / 1 Cloud / 3 已下架 / 2025-06-15 → 2035-06-15 / true
/// Default order is DisplayOrder ASC, pkid DESC → 3, 1, 2.</summary>
public class CoursesControllerTests : IDisposable
{
    private const string Url = "/api/courses";
    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public CoursesControllerTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private static CourseRequest Request(Action<CourseRequest>? change = null)
    {
        var r = new CourseRequest
        {
            Title = "Kubernetes 管理實務", OfficialTitle = "Certified Kubernetes Administrator", CourseId = "CKA",
            ProdCourseId = "LFCKA", FriendlyUrl = "cka", DisplayOrder = 30, PartnerPkid = 3, CourseGroupPkid = 1,
            PublishStatusPkid = 1, ScheduleOn = new DateOnly(2027, 1, 1), ScheduleOff = new DateOnly(2037, 1, 1),
            Hour = 21, ListPrice = 36000, LearningCredit = 3.5m, CanRepeat = true,
            Material = "原廠教材", Objective = "管理叢集", Target = "系統管理員", Prerequisites = "Linux 基礎",
            Outline = "1. 架構\n2. 部署", TowardCertOrExam = "CKA", Note = "備註", OtherInfo = "其他",
            CertificationPkids = [2, 1], JobCategoryPkids = [1],
        };
        change?.Invoke(r);
        return r;
    }

    private async Task<List<int>> QueryPkids(CourseQuery query)
    {
        var res = await _client.PostAsJsonAsync($"{Url}/query", query);
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<List<Course>>())!.Select(c => c.Pkid).ToList();
    }

    // ---------- List / filter ----------

    [Fact]
    public async Task GetAll_ReturnsAll_OrderedByDisplayOrderThenPkidDesc_WithNavLabels()
    {
        var rows = (await _client.GetFromJsonAsync<List<Course>>(Url))!;

        Assert.Equal([3, 1, 2], rows.Select(c => c.Pkid));
        var az = rows[1];
        Assert.Equal("Microsoft", az.Partner!.Name);
        Assert.Equal("雲端運算 Cloud", az.CourseGroup!.Description);
        Assert.Equal("已發布", az.PublishStatus!.Description);
        Assert.Equal(new DateOnly(2026, 1, 1), az.ScheduleOn);
        Assert.Equal(1.5m, az.LearningCredit);
        Assert.Null(rows[2].CourseGroup);   // CCNA has no group (LEFT JOIN)
        Assert.Null(rows[2].CourseGroupPkid);
    }

    [Fact]
    public async Task GetAll_OmitsLongTextAndNnLists()
    {
        var az = (await _client.GetFromJsonAsync<List<Course>>(Url))!.Single(c => c.Pkid == 1);

        Assert.Null(az.Objective);
        Assert.Null(az.Outline);
        Assert.Empty(az.CertificationPkids);
        Assert.Empty(az.JobCategoryPkids);
    }

    [Fact]
    public async Task Query_WithEmptyFilter_ReturnsAll()
        => Assert.Equal([3, 1, 2], await QueryPkids(new CourseQuery()));

    [Theory]
    [InlineData("azure", new[] { 1 })]          // Title, case-insensitive
    [InlineData("fundamentals", new[] { 1 })]   // OfficialTitle
    [InlineData("SAA-C03", new[] { 3 })]        // CourseId
    [InlineData("msaz", new[] { 1 })]           // ProdCourseId
    [InlineData("aws-saa", new[] { 3 })]        // FriendlyUrl
    [InlineData("  ccna ", new[] { 2 })]        // trimmed
    [InlineData("   ", new[] { 3, 1, 2 })]      // blank = no filter
    [InlineData("zzz", new int[0])]
    public async Task Query_ByKeyword_MatchesSearchedColumns(string keyword, int[] expected)
        => Assert.Equal(expected, await QueryPkids(new CourseQuery { Keyword = keyword }));

    public static TheoryData<CourseQuery, int[]> FilterCases => new()
    {
        { new CourseQuery { PartnerPkid = 2 }, [2] },
        { new CourseQuery { CourseGroupPkid = 1 }, [3, 1] },
        { new CourseQuery { PublishStatusPkid = 3 }, [3] },
        { new CourseQuery { CanRepeat = true }, [3, 1] },
        { new CourseQuery { CanRepeat = false }, [2] },
        { new CourseQuery { ScheduleOnFrom = new DateOnly(2026, 1, 1) }, [1, 2] },          // inclusive
        { new CourseQuery { ScheduleOnTo = new DateOnly(2026, 1, 1) }, [3, 1] },            // inclusive
        { new CourseQuery { ScheduleOnFrom = new DateOnly(2026, 1, 2), ScheduleOnTo = new DateOnly(2026, 3, 1) }, [2] },
        { new CourseQuery { ScheduleOffFrom = new DateOnly(2035, 6, 15) }, [3, 1] },
        { new CourseQuery { ScheduleOffTo = new DateOnly(2026, 12, 31) }, [2] },
        { new CourseQuery { PartnerPkid = 1, CanRepeat = false }, [] },
        { new CourseQuery { Keyword = "a", CourseGroupPkid = 1, PublishStatusPkid = 2 }, [1] },
    };

    [Theory]
    [MemberData(nameof(FilterCases))]
    public async Task Query_ByFilters(CourseQuery query, int[] expected)
        => Assert.Equal(expected, await QueryPkids(query));

    // ---------- View ----------

    [Fact]
    public async Task GetById_Existing_ReturnsAllFieldsNavAndNnLists()
    {
        var c = (await _client.GetFromJsonAsync<Course>($"{Url}/1"))!;

        Assert.Equal("Azure 雲端基礎", c.Title);
        Assert.Equal("Microsoft Azure Fundamentals", c.OfficialTitle);
        Assert.Equal("AZ-900", c.CourseId);
        Assert.Equal("MSAZ900", c.ProdCourseId);
        Assert.Equal("az-900", c.FriendlyUrl);
        Assert.Equal(10, c.DisplayOrder);
        Assert.Equal(1, c.PartnerPkid);
        Assert.Equal((short?)1, c.CourseGroupPkid);
        Assert.Equal(2, c.PublishStatusPkid);
        Assert.Equal(new DateOnly(2036, 1, 1), c.ScheduleOff);
        Assert.Equal(7, c.Hour);
        Assert.Equal(9000m, c.ListPrice);
        Assert.True(c.CanRepeat);
        Assert.Equal("了解雲端概念\n認識 Azure 服務", c.Objective);
        Assert.Equal("Microsoft", c.Partner!.Name);
        Assert.Equal([1], c.CertificationPkids);
        Assert.Equal([1, 2], c.JobCategoryPkids.Select(j => (int)j));
    }

    [Fact]
    public async Task GetById_SerializesDatesAsIsoDateStrings()
    {
        var json = await _client.GetStringAsync($"{Url}/2");
        Assert.Contains("\"scheduleOn\":\"2026-03-01\"", json);
        Assert.Contains("\"courseGroup\":null", json);
    }

    [Fact]
    public async Task GetById_Missing_Returns404()
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/99")).StatusCode);

    // ---------- Add ----------

    [Fact]
    public async Task Create_Valid_Returns201WithGeneratedPkid_AndPersistsEverything()
    {
        var res = await _client.PostAsJsonAsync(Url, Request(r => r.CertificationPkids = [2, 1, 2]));

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var created = (await res.Content.ReadFromJsonAsync<Course>())!;
        Assert.Equal(4, created.Pkid);
        Assert.Equal("/api/courses/4", res.Headers.Location!.AbsolutePath, ignoreCase: true);

        var c = (await _client.GetFromJsonAsync<Course>($"{Url}/4"))!;
        Assert.Equal("Kubernetes 管理實務", c.Title);
        Assert.Equal("CKA", c.CourseId);
        Assert.Equal("Amazon Web Services", c.Partner!.Name);
        Assert.Equal("草稿", c.PublishStatus!.Description);
        Assert.Equal(new DateOnly(2027, 1, 1), c.ScheduleOn);
        Assert.Equal(3.5m, c.LearningCredit);
        Assert.Equal("1. 架構\n2. 部署", c.Outline);
        Assert.Equal([1, 2], c.CertificationPkids);   // de-duplicated
        Assert.Equal([1], c.JobCategoryPkids.Select(j => (int)j));
    }

    [Fact]
    public async Task Create_TrimsStrings_AndStoresBlankOptionalsAsNull()
    {
        var res = await _client.PostAsJsonAsync(Url, Request(r =>
        {
            r.Title = "  K8s  ";
            r.CourseId = " CKA ";
            r.ProdCourseId = " LF ";
            r.FriendlyUrl = " cka ";
            r.OfficialTitle = "   ";
            r.Material = "";
            r.Objective = " \n ";
            r.Target = null;
            r.Prerequisites = " ";
            r.Outline = "  1. a\n2. b  ";
            r.TowardCertOrExam = "";
            r.Note = " ";
            r.OtherInfo = "";
            r.CourseGroupPkid = null;
        }));

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var c = (await res.Content.ReadFromJsonAsync<Course>())!;
        Assert.Equal("K8s", c.Title);
        Assert.Equal("CKA", c.CourseId);
        Assert.Equal("LF", c.ProdCourseId);
        Assert.Equal("cka", c.FriendlyUrl);
        Assert.Null(c.OfficialTitle);
        Assert.Null(c.Material);
        Assert.Null(c.Objective);
        Assert.Null(c.Prerequisites);
        Assert.Equal("1. a\n2. b", c.Outline);   // inner line breaks kept
        Assert.Null(c.TowardCertOrExam);
        Assert.Null(c.Note);
        Assert.Null(c.OtherInfo);
        Assert.Null(c.CourseGroup);
    }

    [Fact]
    public async Task Create_ThenAppearsInListByDisplayOrder()
    {
        await _client.PostAsJsonAsync(Url, Request(r => r.DisplayOrder = 10));

        Assert.Equal([4, 3, 1, 2], await QueryPkids(new CourseQuery()));
    }

    [Fact]
    public async Task Create_SameDayScheduleOnAndOff_IsAllowed()
    {
        var res = await _client.PostAsJsonAsync(Url, Request(r => r.ScheduleOff = r.ScheduleOn));
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
    }

    public static TheoryData<CourseRequest> InvalidRequests => new()
    {
        Request(r => r.Title = ""),
        Request(r => r.Title = "   "),
        Request(r => r.Title = new string('x', 201)),
        Request(r => r.OfficialTitle = new string('x', 301)),
        Request(r => r.CourseId = ""),
        Request(r => r.CourseId = new string('x', 51)),
        Request(r => r.ProdCourseId = " "),
        Request(r => r.ProdCourseId = new string('x', 51)),
        Request(r => r.FriendlyUrl = ""),
        Request(r => r.FriendlyUrl = new string('x', 101)),
        Request(r => r.DisplayOrder = null),
        Request(r => r.PartnerPkid = null),
        Request(r => r.PublishStatusPkid = null),
        Request(r => r.ScheduleOn = null),
        Request(r => r.ScheduleOff = null),
        Request(r => r.ScheduleOff = new DateOnly(2026, 12, 31)),   // before ScheduleOn
        Request(r => r.Hour = null),
        Request(r => r.Hour = -1),
        Request(r => r.ListPrice = null),
        Request(r => r.ListPrice = -1),
        Request(r => r.ListPrice = 1_000_000_000),
        Request(r => r.ListPrice = 100.5m),                           // decimal(9,0)
        Request(r => r.LearningCredit = null),
        Request(r => r.LearningCredit = -0.5m),
        Request(r => r.LearningCredit = 1.25m),                       // decimal(9,1)
        Request(r => r.Material = new string('x', 501)),
        Request(r => r.Objective = new string('x', 4001)),
        Request(r => r.Target = new string('x', 501)),
        Request(r => r.Prerequisites = new string('x', 4001)),
        Request(r => r.Note = new string('x', 4001)),
        Request(r => r.OtherInfo = new string('x', 4001)),
    };

    [Theory]
    [MemberData(nameof(InvalidRequests))]
    public async Task Create_Invalid_Returns400(CourseRequest request)
        => Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, request)).StatusCode);

    public static TheoryData<CourseRequest> UnknownReferences => new()
    {
        Request(r => r.PartnerPkid = 99),
        Request(r => r.CourseGroupPkid = 99),
        Request(r => r.PublishStatusPkid = 99),
        Request(r => r.CertificationPkids = [1, 99]),
        Request(r => r.JobCategoryPkids = [99]),
    };

    [Theory]
    [MemberData(nameof(UnknownReferences))]
    public async Task Create_UnknownReference_Returns400AndCreatesNothing(CourseRequest request)
    {
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, request)).StatusCode);
        Assert.Equal(3, (await QueryPkids(new CourseQuery())).Count);
    }

    [Fact]
    public async Task Create_AcceptsLongOutline()
    {
        var res = await _client.PostAsJsonAsync(Url, Request(r => r.Outline = new string('x', 10_000)));
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
    }

    // ---------- Edit ----------

    [Fact]
    public async Task Update_Existing_Returns204AndPersists_ReplacingNnLists()
    {
        var res = await _client.PutAsJsonAsync(Url, Request(r =>
        {
            r.Pkid = 1;
            r.Title = " Azure 基礎 ";
            r.PartnerPkid = 1;
            r.CourseGroupPkid = null;
            r.PublishStatusPkid = 3;
            r.CertificationPkids = [3];
            r.JobCategoryPkids = [];
        }));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var c = (await _client.GetFromJsonAsync<Course>($"{Url}/1"))!;
        Assert.Equal("Azure 基礎", c.Title);
        Assert.Equal("CKA", c.CourseId);
        Assert.Null(c.CourseGroup);
        Assert.Equal("已下架", c.PublishStatus!.Description);
        Assert.Equal([3], c.CertificationPkids);
        Assert.Empty(c.JobCategoryPkids);
    }

    [Fact]
    public async Task Update_Missing_Returns404()
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(Url, Request(r => r.Pkid = 99))).StatusCode);

    [Theory]
    [MemberData(nameof(InvalidRequests))]
    public async Task Update_Invalid_Returns400(CourseRequest request)
    {
        request.Pkid = 2;
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync(Url, request)).StatusCode);
    }

    [Theory]
    [MemberData(nameof(UnknownReferences))]
    public async Task Update_UnknownReference_Returns400AndKeepsRow(CourseRequest request)
    {
        request.Pkid = 2;
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync(Url, request)).StatusCode);
        Assert.Equal("CCNA", (await _client.GetFromJsonAsync<Course>($"{Url}/2"))!.CourseId);
    }

    // ---------- Delete ----------

    [Fact]
    public async Task Delete_Existing_Returns204ThenGone()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/3")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/3")).StatusCode);
    }

    [Fact]
    public async Task Delete_Missing_Returns404()
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/99")).StatusCode);

    [Fact]
    public async Task Delete_StillReferenced_Returns409AndKeepsRow()
    {
        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync($"{Url}/1")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.GetAsync($"{Url}/1")).StatusCode);
    }

    // ---------- Lookups ----------

    [Fact]
    public async Task CoursesLookup_ReturnsSlimList_OrderedByCourseId()
    {
        var items = (await _client.GetFromJsonAsync<List<CourseLookup>>("/api/lookups/courses"))!;

        Assert.Equal(["AZ-900", "CCNA", "SAA-C03"], items.Select(i => i.CourseId));
        Assert.Equal("Azure 雲端基礎", items[0].Title);
        Assert.Equal(1, items[0].Pkid);
    }

    [Fact]
    public async Task CertificationsLookup_ReturnsTitleAndPartnerName()
    {
        var items = (await _client.GetFromJsonAsync<List<CertificationLookup>>("/api/lookups/certifications"))!;

        Assert.Equal([3, 1, 2], items.Select(i => i.Pkid));
        Assert.Equal("CCNA", items[0].Title);
        Assert.Equal("Cisco", items[0].PartnerName);
    }

    [Fact]
    public async Task JobCategoriesLookup_ReturnsSlimList()
    {
        var items = (await _client.GetFromJsonAsync<List<JobCategoryLookup>>("/api/lookups/job-categories"))!;

        Assert.Equal([2, 1], items.Select(i => (int)i.Pkid));
        Assert.Equal("系統管理", items[0].Description);
    }
}
