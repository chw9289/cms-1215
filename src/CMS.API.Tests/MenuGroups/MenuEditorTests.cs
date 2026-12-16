using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.MenuGroups;

/// <summary>
/// Menu editor endpoints: create / update / delete for /api/menu-groups and /api/menu-items. Requests are signed in
/// as Admin (TestAuthHandler); non-Admin and anonymous callers are covered in <see cref="MenuEditorAuthorizationTests"/>.
/// </summary>
public class MenuEditorTests : IDisposable
{
    private const string Groups = "/api/menu-groups";
    private const string Items = "/api/menu-items";

    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public MenuEditorTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private FakeMenuRepository Menu => _factory.Menu;

    private static object Group(string zh = "報表", string en = "Reports", string? icon = "pi pi-chart-bar", bool isActive = true)
        => new { labelZh = zh, labelEn = en, icon, isActive };

    private static object Item(int group, string route = "/sales-reports", string zh = "銷售", string en = "Sales",
        string? icon = "pi pi-dollar", bool isActive = true)
        => new { menuGroupPkid = group, labelZh = zh, labelEn = en, route, icon, isActive };

    private static async Task AssertFieldErrorAsync(HttpResponseMessage res, string field, string message)
    {
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var errors = doc.RootElement.GetProperty("errors");
        Assert.True(errors.TryGetProperty(field, out var list), $"no error for {field}: {errors}");
        Assert.Contains(message, list.EnumerateArray().Select(e => e.GetString()));
    }

    private static async Task<string?> MessageAsync(HttpResponseMessage res)
        => (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("message").GetString();

    // ---------- Groups: create ----------

    [Fact]
    public async Task CreateGroup_Returns201_GoesLast_TrimmedAndActive()
    {
        var res = await _client.PostAsJsonAsync(Groups, Group(zh: " 報表 ", en: " Reports ", icon: "  pi pi-chart-bar "));

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var created = (await res.Content.ReadFromJsonAsync<MenuGroup>())!;
        Assert.Equal(("報表", "Reports", "pi pi-chart-bar", 4, true),
            (created.LabelZh, created.LabelEn, created.Icon, created.DisplayOrder, created.IsActive));
        Assert.Empty(created.Items);
        Assert.Equal($"/api/menu-groups/{created.Pkid}", res.Headers.Location?.OriginalString);
        Assert.Equal("Reports", Menu.Group(created.Pkid).LabelEn);
    }

    [Fact]
    public async Task CreateGroup_BlankIcon_StoredAsNull_InactiveKept()
    {
        var created = await (await _client.PostAsJsonAsync(Groups, Group(icon: "  ", isActive: false)))
            .Content.ReadFromJsonAsync<MenuGroup>();

        Assert.Null(created!.Icon);
        Assert.False(Menu.Group(created.Pkid).IsActive);
    }

    [Theory]
    [InlineData("", "Reports", "LabelZh", MenuMessages.LabelZhRequired)]
    [InlineData("報表", "  ", "LabelEn", MenuMessages.LabelEnRequired)]
    public async Task CreateGroup_MissingLabel_Returns400(string zh, string en, string field, string message)
    {
        await AssertFieldErrorAsync(await _client.PostAsJsonAsync(Groups, Group(zh, en)), field, message);
    }

    [Fact]
    public async Task CreateGroup_LabelTooLong_Returns400()
    {
        var res = await _client.PostAsJsonAsync(Groups, Group(zh: new string('字', 101)));

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    // ---------- Groups: update ----------

    [Fact]
    public async Task UpdateGroup_ChangesLabelsIconActive_KeepsOrderAndItems()
    {
        var res = await _client.PutAsJsonAsync($"{Groups}/{FakeMenuRepository.CourseGroup}",
            Group(zh: "課程", en: "Courses", icon: null, isActive: false));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var g = Menu.Group(FakeMenuRepository.CourseGroup);
        Assert.Equal(("課程", "Courses", (string?)null, false, 3, 3),
            (g.LabelZh, g.LabelEn, g.Icon, g.IsActive, g.DisplayOrder, g.Items.Count));
    }

    [Fact]
    public async Task UpdateGroup_Missing_Returns404()
    {
        Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync($"{Groups}/999", Group())).StatusCode);
    }

    [Fact]
    public async Task UpdateGroup_Invalid_Returns400()
    {
        await AssertFieldErrorAsync(
            await _client.PutAsJsonAsync($"{Groups}/{FakeMenuRepository.HomeGroup}", Group(zh: " ")),
            "LabelZh", MenuMessages.LabelZhRequired);
    }

    // ---------- Groups: delete ----------

    [Fact]
    public async Task DeleteGroup_Empty_Returns204()
    {
        var pkid = Menu.AddGroup("報表", "Reports", null, 9);

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Groups}/{pkid}")).StatusCode);
        Assert.False(Menu.HasGroup(pkid));
    }

    [Fact]
    public async Task DeleteGroup_WithItems_Returns409_AndKeepsEverything()
    {
        var res = await _client.DeleteAsync($"{Groups}/{FakeMenuRepository.CourseGroup}");

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(MenuMessages.GroupNotEmpty("課程管理", 3), await MessageAsync(res));
        Assert.Equal(3, Menu.Group(FakeMenuRepository.CourseGroup).Items.Count);
    }

    [Fact]
    public async Task DeleteGroup_WithOnlyInactiveItems_StillReturns409()
    {
        Menu.SetItemActive("/featured-promo-items", false);

        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync($"{Groups}/{FakeMenuRepository.HomeGroup}")).StatusCode);
    }

    [Fact]
    public async Task DeleteGroup_Missing_Returns404()
    {
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Groups}/999")).StatusCode);
    }

    // ---------- Items: create ----------

    [Fact]
    public async Task CreateItem_Returns201_GoesLastInItsGroup_Trimmed()
    {
        var res = await _client.PostAsJsonAsync(Items,
            Item(FakeMenuRepository.CourseGroup, route: " /sales-reports ", zh: " 銷售 ", icon: " "));

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var created = (await res.Content.ReadFromJsonAsync<MenuItem>())!;
        Assert.Equal((FakeMenuRepository.CourseGroup, "銷售", "/sales-reports", (string?)null, 4, true),
            (created.MenuGroupPkid, created.LabelZh, created.Route, created.Icon, created.DisplayOrder, created.IsActive));
        Assert.Equal($"/api/menu-items/{created.Pkid}", res.Headers.Location?.OriginalString);
    }

    [Fact]
    public async Task CreateItem_GetsNoGrants()
    {
        var created = await (await _client.PostAsJsonAsync(Items, Item(FakeMenuRepository.CourseGroup)))
            .Content.ReadFromJsonAsync<MenuItem>();

        Assert.Empty(Menu.GrantedRoles(created!.Pkid));
    }

    [Fact]
    public async Task CreateItem_InEmptyGroup_GetsOrder1()
    {
        var group = Menu.AddGroup("報表", "Reports", null, 9);

        var created = await (await _client.PostAsJsonAsync(Items, Item(group))).Content.ReadFromJsonAsync<MenuItem>();

        Assert.Equal(1, created!.DisplayOrder);
    }

    [Theory]
    [InlineData("courses")]
    [InlineData("/courses/new")]
    [InlineData("/courses?tab=1")]
    [InlineData("/")]
    [InlineData("/課程")]
    [InlineData("/a b")]
    [InlineData("/Courses")]   // Angular matches routes case-sensitively; every page path is lowercase
    public async Task CreateItem_BadRouteFormat_Returns400(string route)
    {
        await AssertFieldErrorAsync(
            await _client.PostAsJsonAsync(Items, Item(FakeMenuRepository.CourseGroup, route: route)),
            "Route", MenuMessages.RouteFormat);
    }

    [Theory]
    [InlineData("/x")]
    [InlineData("/sales_reports-2")]
    public async Task CreateItem_GoodRouteFormats_Accepted(string route)
    {
        var res = await _client.PostAsJsonAsync(Items, Item(FakeMenuRepository.CourseGroup, route: route));

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
    }

    [Fact]
    public async Task CreateItem_MissingFields_Returns400()
    {
        var res = await _client.PostAsJsonAsync(Items, Item(FakeMenuRepository.CourseGroup, route: "", zh: "", en: ""));

        await AssertFieldErrorAsync(res, "Route", MenuMessages.RouteRequired);
        await AssertFieldErrorAsync(res, "LabelZh", MenuMessages.LabelZhRequired);
    }

    [Theory]
    [InlineData("/courses")]
    public async Task CreateItem_RouteTaken_Returns409(string route)
    {
        var res = await _client.PostAsJsonAsync(Items, Item(FakeMenuRepository.HomeGroup, route: route));

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(MenuMessages.RouteExists(route), await MessageAsync(res));
    }

    [Fact]
    public async Task CreateItem_UnknownGroup_Returns400()
    {
        await AssertFieldErrorAsync(await _client.PostAsJsonAsync(Items, Item(999)), "MenuGroupPkid", MenuMessages.GroupNotFound);
    }

    // ---------- Items: update ----------

    [Fact]
    public async Task UpdateItem_SameGroup_ChangesFields_KeepsOrderAndGrants()
    {
        var pkid = Menu.ItemPkid("/partners");

        var res = await _client.PutAsJsonAsync($"{Items}/{pkid}",
            Item(FakeMenuRepository.CourseGroup, route: "/vendors", zh: "廠商", en: "Vendor", icon: null, isActive: false));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var item = Menu.Item(pkid);
        Assert.Equal(("/vendors", "廠商", "Vendor", (string?)null, false, 2),
            (item.Route, item.LabelZh, item.LabelEn, item.Icon, item.IsActive, item.DisplayOrder));
        Assert.Equal(["User", "Editor"], Menu.GrantedRoles(pkid));
    }

    [Fact]
    public async Task UpdateItem_MovedToAnotherGroup_GoesLastThere()
    {
        var pkid = Menu.ItemPkid("/partners");

        var res = await _client.PutAsJsonAsync($"{Items}/{pkid}", Item(FakeMenuRepository.HomeGroup, route: "/partners", zh: "合作廠商", en: "Partner"));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Equal((FakeMenuRepository.HomeGroup, 2), (Menu.Item(pkid).MenuGroupPkid, Menu.Item(pkid).DisplayOrder));
        Assert.Equal(2, Menu.Group(FakeMenuRepository.CourseGroup).Items.Count);
    }

    [Fact]
    public async Task UpdateItem_KeepingItsOwnRoute_IsNotAConflict()
    {
        var pkid = Menu.ItemPkid("/partners");

        var res = await _client.PutAsJsonAsync($"{Items}/{pkid}", Item(FakeMenuRepository.CourseGroup, route: " /partners "));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
    }

    [Fact]
    public async Task UpdateItem_RouteOfAnotherItem_Returns409_AndChangesNothing()
    {
        var pkid = Menu.ItemPkid("/partners");

        var res = await _client.PutAsJsonAsync($"{Items}/{pkid}", Item(FakeMenuRepository.CourseGroup, route: "/courses"));

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal("/partners", Menu.Item(pkid).Route);
    }

    [Fact]
    public async Task UpdateItem_Missing_Returns404()
    {
        Assert.Equal(HttpStatusCode.NotFound,
            (await _client.PutAsJsonAsync($"{Items}/999", Item(FakeMenuRepository.CourseGroup))).StatusCode);
    }

    [Fact]
    public async Task UpdateItem_UnknownGroup_Returns400()
    {
        var res = await _client.PutAsJsonAsync($"{Items}/{Menu.ItemPkid("/partners")}", Item(999, route: "/partners"));

        await AssertFieldErrorAsync(res, "MenuGroupPkid", MenuMessages.GroupNotFound);
    }

    [Fact]
    public async Task UpdateItem_BadRoute_Returns400()
    {
        var res = await _client.PutAsJsonAsync($"{Items}/{Menu.ItemPkid("/partners")}",
            Item(FakeMenuRepository.CourseGroup, route: "/partners/list"));

        await AssertFieldErrorAsync(res, "Route", MenuMessages.RouteFormat);
    }

    // ---------- Items: delete ----------

    [Fact]
    public async Task DeleteItem_Returns204_AndRemovesItsGrants()
    {
        var pkid = Menu.ItemPkid("/partners");
        Assert.NotEmpty(Menu.GrantedRoles(pkid));

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Items}/{pkid}")).StatusCode);

        Assert.False(Menu.HasItem(pkid));
        Assert.Empty(Menu.GrantedRoles(pkid));
    }

    [Fact]
    public async Task DeleteItem_Missing_Returns404()
    {
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Items}/999")).StatusCode);
    }

    [Fact]
    public async Task DeleteLastItem_ThenGroup_Works()
    {
        Assert.Equal(HttpStatusCode.NoContent,
            (await _client.DeleteAsync($"{Items}/{Menu.ItemPkid("/featured-promo-items")}")).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Groups}/{FakeMenuRepository.HomeGroup}")).StatusCode);
    }

    // ---------- Seed ----------

    [Fact]
    public async Task Seed_HasTheMenuEditorItem_UnderAdmin_WithNoGrants()
    {
        var tree = (await _client.GetFromJsonAsync<List<MenuGroup>>(Groups))!;

        var editor = Assert.Single(tree.SelectMany(g => g.Items), i => i.Route == "/menu-groups");
        Assert.Equal((FakeMenuRepository.AdminGroup, "選單管理", "Menu"), (editor.MenuGroupPkid, editor.LabelZh, editor.LabelEn));
        Assert.Empty(Menu.GrantedRoles(editor.Pkid));
    }
}

/// <summary>Every menu editor endpoint is Admin-only: 403 for other roles, 401 without a token, nothing changes.</summary>
public class MenuEditorAuthorizationTests : IDisposable
{
    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };

    public void Dispose() => _factory.Dispose();

    public static TheoryData<string, string> WriteEndpoints() => new()
    {
        { "POST", "/api/menu-groups" },
        { "PUT", "/api/menu-groups/3" },
        { "DELETE", "/api/menu-groups/3" },
        { "POST", "/api/menu-items" },
        { "PUT", "/api/menu-items/6" },
        { "DELETE", "/api/menu-items/6" },
    };

    private static object Body(string url) => url.Contains("items")
        ? new { menuGroupPkid = 3, labelZh = "x", labelEn = "x", route = "/hacked", isActive = true }
        : new { labelZh = "x", labelEn = "x", isActive = true };

    [Theory]
    [MemberData(nameof(WriteEndpoints))]
    public async Task NonAdmin_Returns403_AndChangesNothing(string method, string url)
    {
        // Even a role granted the 選單管理 item: the editor stays Admin-only.
        _factory.Menu.Grant("Editor", _factory.Menu.ItemPkid("/menu-groups"));
        using var client = await _factory.CreateClientAsAsync("bob", "Editor", "User");

        var res = await client.SendAsync(new HttpMethod(method), url, token: null, method == "DELETE" ? null : Body(url));

        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
        Assert.Equal("Partner", _factory.Menu.Item(6).LabelEn);
        Assert.Equal("課程管理", _factory.Menu.Group(3).LabelZh);
        Assert.Equal(3, (await _factory.Menu.GetTreeAsync()).Count);
        Assert.Equal(9, (await _factory.Menu.GetTreeAsync()).Sum(g => g.Items.Count));
    }

    [Theory]
    [MemberData(nameof(WriteEndpoints))]
    public async Task NoToken_Returns401(string method, string url)
    {
        using var client = _factory.CreateClient();

        var res = await client.SendAsync(new HttpMethod(method), url, token: null, method == "DELETE" ? null : Body(url));

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task AdminWithRealToken_CanWrite()
    {
        using var client = await _factory.CreateClientAsAsync("ann", "Admin");

        var res = await client.SendAsync(HttpMethod.Post, "/api/menu-groups", token: null, Body("/api/menu-groups"));

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
    }
}
