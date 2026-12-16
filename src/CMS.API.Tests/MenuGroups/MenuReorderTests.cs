using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.MenuGroups;

/// <summary>
/// PUT /api/menu-groups/order and PUT /api/menu-groups/{id}/item-order (Admin via TestAuthHandler).
/// Seed groups: 1 首頁, 2 系統管理, 3 課程管理. Course items: 5 /courses, 6 /partners, 7 /course-groups.
/// </summary>
public class MenuReorderTests : IDisposable
{
    private const string GroupOrder = "/api/menu-groups/order";
    private static string ItemOrder(int group) => $"/api/menu-groups/{group}/item-order";

    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public MenuReorderTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private async Task<List<MenuGroup>> TreeAsync() => (await _client.GetFromJsonAsync<List<MenuGroup>>("/api/menu-groups"))!;

    private static async Task AssertOrderErrorAsync(HttpResponseMessage res, string message)
    {
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        Assert.Equal(message, doc.RootElement.GetProperty("errors").GetProperty("order")[0].GetString());
    }

    // ---------- Groups ----------

    [Fact]
    public async Task GroupOrder_RewritesDisplayOrder_AndTheTreeFollows()
    {
        var res = await _client.PutAsJsonAsync(GroupOrder, new[] { 3, 1, 2 });

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var tree = await TreeAsync();
        Assert.Equal(["Course", "Home", "Admin"], tree.Select(g => g.LabelEn));
        Assert.Equal([1, 2, 3], tree.Select(g => g.DisplayOrder));
    }

    [Fact]
    public async Task GroupOrder_IncludesInactiveGroups()
    {
        _factory.Menu.SetGroupActive(FakeMenuRepository.HomeGroup, false);

        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync(GroupOrder, new[] { 2, 3, 1 })).StatusCode);
        Assert.Equal(3, _factory.Menu.Group(FakeMenuRepository.HomeGroup).DisplayOrder);
    }

    [Fact]
    public async Task GroupOrder_UserMenuFollows()
    {
        await _client.PutAsJsonAsync(GroupOrder, new[] { 3, 2, 1 });

        var mine = (await _client.GetFromJsonAsync<List<UserMenuGroup>>("/api/menu-groups/mine"))!;
        Assert.Equal(["Course", "Admin", "Home"], mine.Select(g => g.LabelEn));
    }

    [Theory]
    [InlineData(new[] { 1, 2 })]          // missing a group
    [InlineData(new[] { 1, 2, 3, 3 })]    // repeated
    [InlineData(new[] { 1, 2, 2 })]       // repeated, right length
    [InlineData(new[] { 1, 2, 3, 99 })]   // unknown
    [InlineData(new[] { 1, 2, 99 })]      // unknown, right length
    [InlineData(new int[0])]
    public async Task GroupOrder_NotEveryGroupExactlyOnce_Returns400_AndChangesNothing(int[] order)
    {
        await AssertOrderErrorAsync(await _client.PutAsJsonAsync(GroupOrder, order), MenuMessages.GroupOrderMismatch);

        Assert.Equal(["Home", "Admin", "Course"], (await TreeAsync()).Select(g => g.LabelEn));
    }

    [Fact]
    public async Task GroupOrder_NoBody_Returns400()
    {
        var res = await _client.PutAsync(GroupOrder, JsonContent.Create<int[]?>(null));

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    // ---------- Items ----------

    [Fact]
    public async Task ItemOrder_RewritesTheGroupsItems_AndTheTreeFollows()
    {
        var res = await _client.PutAsJsonAsync(ItemOrder(FakeMenuRepository.CourseGroup), new[] { 7, 5, 6 });

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var course = (await TreeAsync()).Single(g => g.Pkid == FakeMenuRepository.CourseGroup);
        Assert.Equal(["/course-groups", "/courses", "/partners"], course.Items.Select(i => i.Route));
        Assert.Equal([1, 2, 3], course.Items.Select(i => i.DisplayOrder));
    }

    [Fact]
    public async Task ItemOrder_LeavesOtherGroupsAlone()
    {
        await _client.PutAsJsonAsync(ItemOrder(FakeMenuRepository.CourseGroup), new[] { 7, 6, 5 });

        var admin = (await TreeAsync()).Single(g => g.Pkid == FakeMenuRepository.AdminGroup);
        Assert.Equal(["/app-roles", "/app-users", "/publish-statuses", "/menu-groups", "/menu-authorizations"], admin.Items.Select(i => i.Route));
    }

    [Theory]
    [InlineData(new[] { 5, 6 })]          // missing an item
    [InlineData(new[] { 5, 6, 7, 7 })]    // repeated
    [InlineData(new[] { 5, 6, 2 })]       // an item of another group
    [InlineData(new[] { 5, 6, 7, 99 })]   // unknown
    public async Task ItemOrder_NotEveryItemOfTheGroupExactlyOnce_Returns400(int[] order)
    {
        await AssertOrderErrorAsync(
            await _client.PutAsJsonAsync(ItemOrder(FakeMenuRepository.CourseGroup), order), MenuMessages.ItemOrderMismatch);

        var course = (await TreeAsync()).Single(g => g.Pkid == FakeMenuRepository.CourseGroup);
        Assert.Equal(["/courses", "/partners", "/course-groups"], course.Items.Select(i => i.Route));
    }

    [Fact]
    public async Task ItemOrder_EmptyGroup_AcceptsEmptyList()
    {
        var group = _factory.Menu.AddGroup("報表", "Reports", null, 9);

        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync(ItemOrder(group), Array.Empty<int>())).StatusCode);
    }

    [Fact]
    public async Task ItemOrder_UnknownGroup_Returns404()
    {
        Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(ItemOrder(99), new[] { 5 })).StatusCode);
    }
}

/// <summary>Reorder is Admin-only like the rest of the Menu editor.</summary>
public class MenuReorderAuthorizationTests : IDisposable
{
    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };

    public void Dispose() => _factory.Dispose();

    [Theory]
    [InlineData("/api/menu-groups/order", new[] { 3, 2, 1 })]
    [InlineData("/api/menu-groups/3/item-order", new[] { 7, 6, 5 })]
    public async Task NonAdmin_Returns403_AndChangesNothing(string url, int[] order)
    {
        using var client = await _factory.CreateClientAsAsync("bob", "Editor");

        Assert.Equal(HttpStatusCode.Forbidden, (await client.PutAsJsonAsync(url, order)).StatusCode);
        Assert.Equal(1, _factory.Menu.Group(FakeMenuRepository.HomeGroup).DisplayOrder);
        Assert.Equal(1, _factory.Menu.Item(5).DisplayOrder);
    }

    [Theory]
    [InlineData("/api/menu-groups/order")]
    [InlineData("/api/menu-groups/3/item-order")]
    public async Task NoToken_Returns401(string url)
    {
        using var client = _factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PutAsJsonAsync(url, new[] { 1 })).StatusCode);
    }
}
