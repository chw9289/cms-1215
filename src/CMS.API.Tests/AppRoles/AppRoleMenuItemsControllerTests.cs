using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.AppRoles;

/// <summary>
/// GET / PUT /api/app-roles/{id}/menu-items (menu authorization), through the real JWT pipeline.
/// Roles: 1 Admin, 2 User, 3 Editor. Seed grants: User and Editor see every 首頁 + 課程管理 item
/// (1 /featured-promo-items, 5 /courses, 6 /partners, 7 /course-groups).
/// </summary>
public class AppRoleMenuItemsControllerTests : IDisposable
{
    private const int AdminRole = 1, UserRole = 2, EditorRole = 3;
    private static string Url(int rolePkid) => $"/api/app-roles/{rolePkid}/menu-items";

    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };

    public void Dispose() => _factory.Dispose();

    private FakeMenuRepository Menu => _factory.Menu;

    private Task<HttpClient> AdminAsync() => _factory.CreateClientAsAsync("ann", "Admin");

    private async Task<List<string>> MineAsync(string userId, params string[] roles)
    {
        using var client = await _factory.CreateClientAsAsync(userId, roles);
        var menu = (await client.GetFromJsonAsync<List<UserMenuGroup>>("/api/menu-groups/mine"))!;
        return [.. menu.SelectMany(g => g.Items).Select(i => i.Route)];
    }

    private static async Task AssertErrorAsync(HttpResponseMessage res, string key, string message)
    {
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        Assert.Equal(message, doc.RootElement.GetProperty("errors").GetProperty(key)[0].GetString());
    }

    // ---------- GET ----------

    [Fact]
    public async Task Get_ReturnsTheRolesGrantedItemPkids_Ascending()
    {
        using var client = await AdminAsync();

        Assert.Equal([1, 5, 6, 7], await client.GetFromJsonAsync<List<int>>(Url(UserRole)));
    }

    [Fact]
    public async Task Get_AdminRole_HasNoGrants()
    {
        using var client = await AdminAsync();

        Assert.Empty((await client.GetFromJsonAsync<List<int>>(Url(AdminRole)))!);
    }

    [Fact]
    public async Task Get_UnknownRole_Returns404()
    {
        using var client = await AdminAsync();

        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Url(99))).StatusCode);
    }

    // ---------- PUT ----------

    [Fact]
    public async Task Put_ReplacesTheWholeSet_AndUsersSeeItOnTheirNextLoad()
    {
        using var client = await AdminAsync();

        var res = await client.PutAsJsonAsync(Url(EditorRole), new[] { Menu.ItemPkid("/app-roles"), Menu.ItemPkid("/courses") });

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Equal([2, 5], await client.GetFromJsonAsync<List<int>>(Url(EditorRole)));
        Assert.Equal(["/app-roles", "/courses"], await MineAsync("carol", "Editor"));
        Assert.Equal([1, 5, 6, 7], await client.GetFromJsonAsync<List<int>>(Url(UserRole))); // other roles untouched
    }

    [Fact]
    public async Task Put_EmptyList_RemovesEveryGrant()
    {
        using var client = await AdminAsync();

        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync(Url(UserRole), Array.Empty<int>())).StatusCode);

        Assert.Empty(await MineAsync("bob", "User"));
    }

    [Fact]
    public async Task Put_RepeatedPkids_AreStoredOnce()
    {
        using var client = await AdminAsync();

        await client.PutAsJsonAsync(Url(EditorRole), new[] { 5, 5, 6 });

        Assert.Equal([5, 6], await client.GetFromJsonAsync<List<int>>(Url(EditorRole)));
    }

    [Fact]
    public async Task Put_InactiveItem_CanBeGranted_ButStaysHidden()
    {
        Menu.SetItemActive("/partners", false);
        using var client = await AdminAsync();

        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync(Url(UserRole), new[] { 5, 6 })).StatusCode);

        Assert.Equal([5, 6], await client.GetFromJsonAsync<List<int>>(Url(UserRole)));
        Assert.Equal(["/courses"], await MineAsync("bob", "User"));
    }

    [Fact]
    public async Task Put_UnknownItem_Returns400_AndChangesNothing()
    {
        using var client = await AdminAsync();

        var res = await client.PutAsJsonAsync(Url(UserRole), new[] { 5, 98, 99 });

        await AssertErrorAsync(res, "menuItemPkids", MenuMessages.UnknownItems([98, 99]));
        Assert.Equal([1, 5, 6, 7], await client.GetFromJsonAsync<List<int>>(Url(UserRole)));
    }

    [Fact]
    public async Task Put_AdminRole_Returns400()
    {
        using var client = await AdminAsync();

        var res = await client.PutAsJsonAsync(Url(AdminRole), new[] { 5 });

        await AssertErrorAsync(res, "roleId", MenuMessages.AdminNeedsNoGrants);
        Assert.Empty((await client.GetFromJsonAsync<List<int>>(Url(AdminRole)))!);
    }

    [Fact]
    public async Task Put_UnknownRole_Returns404()
    {
        using var client = await AdminAsync();

        Assert.Equal(HttpStatusCode.NotFound, (await client.PutAsJsonAsync(Url(99), new[] { 5 })).StatusCode);
    }

    [Fact]
    public async Task Put_NoBody_Returns400()
    {
        using var client = await AdminAsync();

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsync(Url(UserRole), JsonContent.Create<int[]?>(null))).StatusCode);
    }

    // ---------- Role delete cascades ----------

    [Fact]
    public async Task DeletingARole_RemovesItsMenuGrants()
    {
        using var client = await AdminAsync();

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/app-roles/{EditorRole}")).StatusCode);

        Assert.DoesNotContain("Editor", Menu.GrantedRoles(Menu.ItemPkid("/courses")));
        Assert.Contains("User", Menu.GrantedRoles(Menu.ItemPkid("/courses")));
    }

    // ---------- Seed ----------

    [Fact]
    public async Task Seed_HasTheMenuAuthorizationItem_UnderAdmin_WithNoGrants()
    {
        using var client = await AdminAsync();
        var tree = (await client.GetFromJsonAsync<List<MenuGroup>>("/api/menu-groups"))!;

        var item = Assert.Single(tree.SelectMany(g => g.Items), i => i.Route == "/menu-authorizations");
        Assert.Equal((FakeMenuRepository.AdminGroup, "選單權限", "Menu Auth"), (item.MenuGroupPkid, item.LabelZh, item.LabelEn));
        Assert.Empty(Menu.GrantedRoles(item.Pkid));
    }

    // ---------- Authorization ----------

    [Fact]
    public async Task NonAdmin_Returns403_ForBoth_AndChangesNothing()
    {
        using var client = await _factory.CreateClientAsAsync("bob", "User", "Editor");

        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(Url(UserRole))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PutAsJsonAsync(Url(UserRole), new[] { 2 })).StatusCode);
        Assert.DoesNotContain("User", Menu.GrantedRoles(2));
    }

    [Fact]
    public async Task NoToken_Returns401()
    {
        using var client = _factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(Url(UserRole))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PutAsJsonAsync(Url(UserRole), new[] { 2 })).StatusCode);
    }
}
