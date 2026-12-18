using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.PublishStatuses;

/// <summary>Endpoint tests for /api/publish-statuses. Each test gets a fresh factory (and fresh in-memory data).
/// Seed: 1 草稿 (draft), 2 已發布 (published, in use), 3 已下架 (discontinued).</summary>
public class PublishStatusesControllerTests : IDisposable
{
    private const string Url = "/api/publish-statuses";
    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public PublishStatusesControllerTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private static PublishStatusRequest Request(int? pkid, string description, bool draft = false, bool published = false, bool discontinued = false)
        => new() { Pkid = pkid, Description = description, IsDraft = draft, IsPublished = published, IsDiscontinued = discontinued };

    private async Task<List<byte>> QueryPkids(PublishStatusQuery query)
    {
        var res = await _client.PostAsJsonAsync($"{Url}/query", query);
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<List<PublishStatus>>())!.Select(s => s.Pkid).ToList();
    }

    // ---------- List / filter ----------

    [Fact]
    public async Task GetAll_ReturnsAll_OrderedByPkid()
    {
        var rows = await _client.GetFromJsonAsync<List<PublishStatus>>(Url);

        Assert.Equal([1, 2, 3], rows!.Select(s => (int)s.Pkid));
        Assert.True(rows[0].IsDraft);
        Assert.Equal("已發布", rows[1].Description);
    }

    [Fact]
    public async Task Query_WithEmptyFilter_ReturnsAll()
        => Assert.Equal([1, 2, 3], (await QueryPkids(new PublishStatusQuery())).Select(p => (int)p));

    [Theory]
    [InlineData("發布", new[] { 2 })]
    [InlineData("  下架 ", new[] { 3 })]   // trimmed
    [InlineData("zzz", new int[0])]
    public async Task Query_ByKeyword_MatchesDescription(string keyword, int[] expected)
        => Assert.Equal(expected, (await QueryPkids(new PublishStatusQuery { Keyword = keyword })).Select(p => (int)p));

    [Fact]
    public async Task Query_ByBoolFlags_FiltersExactly()
    {
        Assert.Equal([1], (await QueryPkids(new PublishStatusQuery { IsDraft = true })).Select(p => (int)p));
        Assert.Equal([1, 3], (await QueryPkids(new PublishStatusQuery { IsPublished = false })).Select(p => (int)p));
        Assert.Equal([3], (await QueryPkids(new PublishStatusQuery { IsDiscontinued = true })).Select(p => (int)p));
        Assert.Empty(await QueryPkids(new PublishStatusQuery { IsDraft = true, IsPublished = true }));
    }

    // ---------- View ----------

    [Fact]
    public async Task GetById_Existing_ReturnsStatus()
    {
        var s = await _client.GetFromJsonAsync<PublishStatus>($"{Url}/3");

        Assert.Equal(3, s!.Pkid);
        Assert.Equal("已下架", s.Description);
        Assert.False(s.IsDraft);
        Assert.False(s.IsPublished);
        Assert.True(s.IsDiscontinued);
    }

    [Theory]
    [InlineData("99")]
    [InlineData("256")]   // outside tinyint range
    [InlineData("-1")]
    public async Task GetById_MissingOrOutOfRange_Returns404(string id)
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/{id}")).StatusCode);

    // ---------- Add ----------

    [Fact]
    public async Task Create_Valid_Returns201WithUserSuppliedPkid()
    {
        var res = await _client.PostAsJsonAsync(Url, Request(10, "  待審核 ", draft: true));

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var created = await res.Content.ReadFromJsonAsync<PublishStatus>();
        Assert.Equal(10, created!.Pkid);
        Assert.Equal("/api/publish-statuses/10", res.Headers.Location!.AbsolutePath, ignoreCase: true);

        var fetched = await _client.GetFromJsonAsync<PublishStatus>($"{Url}/10");
        Assert.Equal("待審核", fetched!.Description); // trimmed
        Assert.True(fetched.IsDraft);
        Assert.False(fetched.IsPublished);
    }

    [Fact]
    public async Task Create_PkidZero_IsAllowed()
        => Assert.Equal(HttpStatusCode.Created, (await _client.PostAsJsonAsync(Url, Request(0, "未設定"))).StatusCode);

    [Fact]
    public async Task Create_DuplicatePkid_Returns409()
    {
        var res = await _client.PostAsJsonAsync(Url, Request(1, "Dup"));

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal("草稿", (await _client.GetFromJsonAsync<PublishStatus>($"{Url}/1"))!.Description);
    }

    [Fact]
    public async Task Create_SamePkidCreatedByAnotherRequestAfterTheCheck_Returns409NotA500()
    {
        _factory.PublishStatuses.CreatedConcurrentlyBeforeNextCreate = new PublishStatus { Pkid = 42, Description = "First" };

        var res = await _client.PostAsJsonAsync(Url, Request(42, "Second"));

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal("First", (await _client.GetFromJsonAsync<PublishStatus>($"{Url}/42"))!.Description);
    }

    public static TheoryData<int?, string> InvalidRequests => new()
    {
        { null, "No pkid" },          // pkid required
        { 256, "Too big" },           // tinyint range
        { -1, "Negative" },
        { 10, "" },                   // description required
        { 10, "   " },                // whitespace-only
        { 10, new string('x', 51) },  // nvarchar(50)
    };

    [Theory]
    [MemberData(nameof(InvalidRequests))]
    public async Task Create_Invalid_Returns400(int? pkid, string description)
        => Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, Request(pkid, description))).StatusCode);

    // ---------- Edit ----------

    [Fact]
    public async Task Update_Existing_Returns204AndPersists()
    {
        var res = await _client.PutAsJsonAsync(Url, Request(1, " 編輯中 ", draft: true, discontinued: true));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var fetched = await _client.GetFromJsonAsync<PublishStatus>($"{Url}/1");
        Assert.Equal("編輯中", fetched!.Description);
        Assert.True(fetched.IsDraft);
        Assert.True(fetched.IsDiscontinued);
    }

    [Fact]
    public async Task Update_Missing_Returns404()
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(Url, Request(99, "X"))).StatusCode);

    [Theory]
    [MemberData(nameof(InvalidRequests))]
    public async Task Update_Invalid_Returns400(int? pkid, string description)
        => Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync(Url, Request(pkid, description))).StatusCode);

    // ---------- Delete ----------

    [Fact]
    public async Task Delete_Existing_Returns204ThenGone()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/3")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/3")).StatusCode);
    }

    [Theory]
    [InlineData("99")]
    [InlineData("300")]
    public async Task Delete_Missing_Returns404(string id)
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/{id}")).StatusCode);

    [Fact]
    public async Task Delete_StillReferenced_Returns409AndKeepsRow()
    {
        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync($"{Url}/2")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.GetAsync($"{Url}/2")).StatusCode);
    }

    // ---------- Lookup ----------

    [Fact]
    public async Task Lookup_ReturnsSlimList_OrderedByPkid()
    {
        var items = await _client.GetFromJsonAsync<List<PublishStatusLookup>>("/api/lookups/publish-statuses");

        Assert.Equal([1, 2, 3], items!.Select(i => (int)i.Pkid));
        Assert.Equal(["草稿", "已發布", "已下架"], items.Select(i => i.Description));
    }
}
