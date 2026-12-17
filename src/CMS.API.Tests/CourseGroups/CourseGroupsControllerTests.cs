using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.CourseGroups;

/// <summary>Endpoint tests for /api/course-groups. Each test gets a fresh factory (and fresh in-memory data).
/// Seed: 1 雲端運算 Cloud (in use), 2 資訊安全 Security, 3 程式開發 Development.
/// Default order is pkid DESC → 3, 2, 1.</summary>
public class CourseGroupsControllerTests : IDisposable
{
    private const string Url = "/api/course-groups";
    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public CourseGroupsControllerTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private static CourseGroupRequest Request(short pkid = 0, string description = "資料科學 Data")
        => new() { Pkid = pkid, Description = description };

    private async Task<List<int>> QueryPkids(CourseGroupQuery query)
    {
        var res = await _client.PostAsJsonAsync($"{Url}/query", query);
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<List<CourseGroup>>())!.Select(g => (int)g.Pkid).ToList();
    }

    // ---------- List / filter ----------

    [Fact]
    public async Task GetAll_ReturnsAll_OrderedByPkidDesc()
    {
        var rows = (await _client.GetFromJsonAsync<List<CourseGroup>>(Url))!;

        Assert.Equal([3, 2, 1], rows.Select(g => (int)g.Pkid));
        Assert.Equal("程式開發 Development", rows[0].Description);
    }

    [Fact]
    public async Task Query_WithEmptyFilter_ReturnsAll()
        => Assert.Equal([3, 2, 1], await QueryPkids(new CourseGroupQuery()));

    [Theory]
    [InlineData("cloud", new[] { 1 })]        // case-insensitive
    [InlineData("資訊", new[] { 2 })]
    [InlineData("  開發 ", new[] { 3 })]       // trimmed
    [InlineData("e", new[] { 3, 2 })]          // multiple matches
    [InlineData("   ", new[] { 3, 2, 1 })]    // blank = no filter
    [InlineData("zzz", new int[0])]
    public async Task Query_ByKeyword_MatchesDescription(string keyword, int[] expected)
        => Assert.Equal(expected, await QueryPkids(new CourseGroupQuery { Keyword = keyword }));

    // ---------- View ----------

    [Fact]
    public async Task GetById_Existing_ReturnsCourseGroup()
    {
        var g = await _client.GetFromJsonAsync<CourseGroup>($"{Url}/2");

        Assert.Equal(2, g!.Pkid);
        Assert.Equal("資訊安全 Security", g.Description);
    }

    [Theory]
    [InlineData("99")]
    [InlineData("40000")]   // outside smallint range
    [InlineData("-40000")]
    public async Task GetById_MissingOrOutOfRange_Returns404(string id)
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/{id}")).StatusCode);

    // ---------- Add ----------

    [Fact]
    public async Task Create_Valid_Returns201WithGeneratedPkid_AndTrimsValue()
    {
        var res = await _client.PostAsJsonAsync(Url, Request(description: "  資料科學 Data "));

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var created = await res.Content.ReadFromJsonAsync<CourseGroup>();
        Assert.Equal(4, created!.Pkid);
        Assert.Equal("資料科學 Data", created.Description);
        Assert.Equal("/api/course-groups/4", res.Headers.Location!.AbsolutePath, ignoreCase: true);

        var rows = (await _client.GetFromJsonAsync<List<CourseGroup>>(Url))!;
        Assert.Equal([4, 3, 2, 1], rows.Select(g => (int)g.Pkid));
    }

    [Fact]
    public async Task Create_MaxLengthDescription_Returns201()
        => Assert.Equal(HttpStatusCode.Created,
            (await _client.PostAsJsonAsync(Url, Request(description: new string('x', 100)))).StatusCode);

    public static TheoryData<CourseGroupRequest> InvalidRequests => new()
    {
        Request(description: ""),
        Request(description: "   "),
        Request(description: new string('x', 101)),
    };

    [Theory]
    [MemberData(nameof(InvalidRequests))]
    public async Task Create_Invalid_Returns400(CourseGroupRequest request)
        => Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, request)).StatusCode);

    [Fact]
    public async Task Create_MissingDescription_Returns400()
        => Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, new { })).StatusCode);

    // ---------- Edit ----------

    [Fact]
    public async Task Update_Existing_Returns204AndPersists()
    {
        var res = await _client.PutAsJsonAsync(Url, Request(pkid: 2, description: " 網路安全 Cyber Security "));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var fetched = await _client.GetFromJsonAsync<CourseGroup>($"{Url}/2");
        Assert.Equal("網路安全 Cyber Security", fetched!.Description);
    }

    [Fact]
    public async Task Update_Missing_Returns404()
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(Url, Request(pkid: 99))).StatusCode);

    [Theory]
    [MemberData(nameof(InvalidRequests))]
    public async Task Update_Invalid_Returns400(CourseGroupRequest request)
    {
        request.Pkid = 2;
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync(Url, request)).StatusCode);
    }

    // ---------- Delete ----------

    [Fact]
    public async Task Delete_Existing_Returns204ThenGone()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/3")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/3")).StatusCode);
    }

    [Theory]
    [InlineData("99")]
    [InlineData("40000")]
    public async Task Delete_Missing_Returns404(string id)
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/{id}")).StatusCode);

    [Fact]
    public async Task Delete_StillReferenced_Returns409AndKeepsRow()
    {
        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync($"{Url}/1")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.GetAsync($"{Url}/1")).StatusCode);
    }

    // ---------- Lookup ----------

    [Fact]
    public async Task Lookup_ReturnsSlimList_OrderedByDescription()
    {
        var items = (await _client.GetFromJsonAsync<List<CourseGroupLookup>>("/api/lookups/course-groups"))!;

        var expected = new[] { "程式開發 Development", "資訊安全 Security", "雲端運算 Cloud" }
            .Order(StringComparer.Ordinal).ToList();
        Assert.Equal(expected, items.Select(i => i.Description));
        Assert.All(items, i => Assert.True(i.Pkid > 0));
    }
}
