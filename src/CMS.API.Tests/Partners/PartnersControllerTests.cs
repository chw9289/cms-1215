using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.Partners;

/// <summary>Endpoint tests for /api/partners. Each test gets a fresh factory (and fresh in-memory data).
/// Seed (pkid / DisplayOrder): 1 Microsoft / 20 (in use), 2 Cisco / 10, 3 Amazon Web Services / 20.
/// Default order is DisplayOrder ASC, pkid ASC → 2, 1, 3.</summary>
public class PartnersControllerTests : IDisposable
{
    private const string Url = "/api/partners";
    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public PartnersControllerTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private static PartnerRequest Request(
        short pkid = 0, string name = "Oracle", string appKey = "ORA", string menu = "甲骨文 Oracle 課程",
        string detail = "甲骨文", int? order = 30, string? image = "oracle.png")
        => new()
        {
            Pkid = pkid, Name = name, AppKey = appKey, NameOnPartnerMenu = menu,
            NameOnCourseDetailPage = detail, DisplayOrder = order, ImageFilename = image,
        };

    private async Task<List<short>> QueryPkids(PartnerQuery query)
    {
        var res = await _client.PostAsJsonAsync($"{Url}/query", query);
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<List<Partner>>())!.Select(p => p.Pkid).ToList();
    }

    // ---------- List / filter ----------

    [Fact]
    public async Task GetAll_ReturnsAll_OrderedByDisplayOrderThenPkid()
    {
        var rows = (await _client.GetFromJsonAsync<List<Partner>>(Url))!;

        Assert.Equal([2, 1, 3], rows.Select(p => (int)p.Pkid));
        Assert.Equal("Cisco", rows[0].Name);
        Assert.Null(rows[0].ImageFilename);
    }

    [Fact]
    public async Task Query_WithEmptyFilter_ReturnsAll()
        => Assert.Equal([2, 1, 3], (await QueryPkids(new PartnerQuery())).Select(p => (int)p));

    [Theory]
    [InlineData("micro", new[] { 1 })]        // Name, case-insensitive
    [InlineData("CISCO", new[] { 2 })]        // AppKey / Name
    [InlineData("雲端", new[] { 3 })]          // NameOnPartnerMenu
    [InlineData("思科", new[] { 2 })]          // NameOnCourseDetailPage (and menu)
    [InlineData(".svg", new[] { 3 })]         // ImageFilename
    [InlineData("  aws ", new[] { 3 })]       // trimmed
    [InlineData("   ", new[] { 2, 1, 3 })]    // blank = no filter
    [InlineData("zzz", new int[0])]
    public async Task Query_ByKeyword_MatchesSearchedColumns(string keyword, int[] expected)
        => Assert.Equal(expected, (await QueryPkids(new PartnerQuery { Keyword = keyword })).Select(p => (int)p));

    // ---------- View ----------

    [Fact]
    public async Task GetById_Existing_ReturnsPartner()
    {
        var p = await _client.GetFromJsonAsync<Partner>($"{Url}/3");

        Assert.Equal(3, p!.Pkid);
        Assert.Equal("Amazon Web Services", p.Name);
        Assert.Equal("AWS", p.AppKey);
        Assert.Equal("AWS 雲端課程", p.NameOnPartnerMenu);
        Assert.Equal("AWS", p.NameOnCourseDetailPage);
        Assert.Equal(20, p.DisplayOrder);
        Assert.Equal("aws-logo.svg", p.ImageFilename);
    }

    [Theory]
    [InlineData("99")]
    [InlineData("40000")]   // outside smallint range
    [InlineData("-40000")]
    public async Task GetById_MissingOrOutOfRange_Returns404(string id)
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/{id}")).StatusCode);

    // ---------- Add ----------

    [Fact]
    public async Task Create_Valid_Returns201WithGeneratedPkid_AndTrimsValues()
    {
        var res = await _client.PostAsJsonAsync(Url,
            Request(name: "  Oracle ", appKey: " ORA ", menu: " 甲骨文課程 ", detail: " 甲骨文 ", order: 5, image: " ora.png "));

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var created = await res.Content.ReadFromJsonAsync<Partner>();
        Assert.Equal(4, created!.Pkid);
        Assert.Equal("/api/partners/4", res.Headers.Location!.AbsolutePath, ignoreCase: true);

        var fetched = await _client.GetFromJsonAsync<Partner>($"{Url}/4");
        Assert.Equal("Oracle", fetched!.Name);
        Assert.Equal("ORA", fetched.AppKey);
        Assert.Equal("甲骨文課程", fetched.NameOnPartnerMenu);
        Assert.Equal("甲骨文", fetched.NameOnCourseDetailPage);
        Assert.Equal(5, fetched.DisplayOrder);
        Assert.Equal("ora.png", fetched.ImageFilename);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Create_BlankImageFilename_IsStoredAsNull(string? image)
    {
        var res = await _client.PostAsJsonAsync(Url, Request(image: image));

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        Assert.Null((await res.Content.ReadFromJsonAsync<Partner>())!.ImageFilename);
    }

    [Fact]
    public async Task Create_ThenAppearsInListByDisplayOrder()
    {
        await _client.PostAsJsonAsync(Url, Request(order: 15));

        var rows = (await _client.GetFromJsonAsync<List<Partner>>(Url))!;
        Assert.Equal([2, 4, 1, 3], rows.Select(p => (int)p.Pkid));
    }

    public static TheoryData<PartnerRequest> InvalidRequests => new()
    {
        Request(name: ""),
        Request(name: "   "),
        Request(name: new string('x', 51)),
        Request(appKey: ""),
        Request(appKey: new string('x', 11)),
        Request(menu: "  "),
        Request(menu: new string('x', 201)),
        Request(detail: ""),
        Request(detail: new string('x', 51)),
        Request(order: null),
        Request(image: new string('x', 51)),
    };

    [Theory]
    [MemberData(nameof(InvalidRequests))]
    public async Task Create_Invalid_Returns400(PartnerRequest request)
        => Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, request)).StatusCode);

    // ---------- Edit ----------

    [Fact]
    public async Task Update_Existing_Returns204AndPersists()
    {
        var res = await _client.PutAsJsonAsync(Url,
            Request(pkid: 2, name: " Cisco Systems ", appKey: "CSCO", menu: "思科網路", detail: "思科", order: 1, image: "  "));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var fetched = await _client.GetFromJsonAsync<Partner>($"{Url}/2");
        Assert.Equal("Cisco Systems", fetched!.Name);
        Assert.Equal("CSCO", fetched.AppKey);
        Assert.Equal("思科網路", fetched.NameOnPartnerMenu);
        Assert.Equal(1, fetched.DisplayOrder);
        Assert.Null(fetched.ImageFilename);
    }

    [Fact]
    public async Task Update_Missing_Returns404()
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(Url, Request(pkid: 99))).StatusCode);

    [Theory]
    [MemberData(nameof(InvalidRequests))]
    public async Task Update_Invalid_Returns400(PartnerRequest request)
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
    public async Task Lookup_ReturnsSlimList_OrderedByDisplayOrder()
    {
        var items = (await _client.GetFromJsonAsync<List<PartnerLookup>>("/api/lookups/partners"))!;

        Assert.Equal([2, 1, 3], items.Select(i => (int)i.Pkid));
        Assert.Equal(["Cisco", "Microsoft", "Amazon Web Services"], items.Select(i => i.Name));
    }
}
