using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.MenuGroups;

/// <summary>
/// GET /api/menu-groups/mine and GET /api/menu-groups through the real JWT pipeline, so visibility follows the
/// role claims of a real token. Seed (FakeMenuRepository, like database/menu.sql): 首頁 + 課程管理 items granted to
/// User and Editor; 系統管理 items granted to nobody. Each test gets a fresh factory.
/// </summary>
public class MenuGroupsControllerTests : IDisposable
{
    private const string MineUrl = "/api/menu-groups/mine";
    private const string TreeUrl = "/api/menu-groups";

    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };

    public void Dispose() => _factory.Dispose();

    private FakeMenuRepository Menu => _factory.Menu;

    private async Task<List<UserMenuGroup>> MineAsync(string userId, params string[] roles)
    {
        using var client = await _factory.CreateClientAsAsync(userId, roles);
        return (await client.GetFromJsonAsync<UserMenu>(MineUrl))!.Groups;
    }

    private static List<string> Routes(List<UserMenuGroup> menu) => [.. menu.SelectMany(g => g.Items).Select(i => i.Route)];

    // ---------- /mine: Admin ----------

    [Fact]
    public async Task Mine_Admin_SeesEveryActiveItem_InDisplayOrder_WithLabelsAndIcons()
    {
        var menu = await MineAsync("ann", "Admin");

        Assert.Equal(["Home", "Admin", "Course"], menu.Select(g => g.LabelEn));
        Assert.Equal(
            ["/featured-promo-items", "/app-roles", "/app-users", "/publish-statuses", "/menu-groups", "/menu-authorizations", "/courses", "/partners", "/course-groups"],
            Routes(menu));
        var admin = menu[1];
        Assert.Equal(("系統管理", "pi pi-shield"), (admin.LabelZh, admin.Icon));
        var roles = admin.Items[0];
        Assert.Equal(("角色", "AppRole", "pi pi-id-card"), (roles.LabelZh, roles.LabelEn, roles.Icon));
        Assert.Equal(Menu.ItemPkid("/app-roles"), roles.Pkid);
    }

    [Fact]
    public async Task Mine_AdminRole_MatchesIgnoringCase_AndNeedsNoGrants()
    {
        var menu = await MineAsync("ann", "admin");

        Assert.Contains("/publish-statuses", Routes(menu));
        Assert.Equal(9, Routes(menu).Count);
    }

    [Fact]
    public async Task Mine_Admin_DoesNotSeeInactiveItemsOrGroups()
    {
        Menu.SetItemActive("/app-users", false);
        Menu.SetGroupActive(FakeMenuRepository.CourseGroup, false);

        var menu = await MineAsync("ann", "Admin");

        Assert.Equal(["Home", "Admin"], menu.Select(g => g.LabelEn));
        Assert.DoesNotContain("/app-users", Routes(menu));
        Assert.DoesNotContain("/courses", Routes(menu));
    }

    // ---------- /mine: other roles ----------

    [Fact]
    public async Task Mine_UserRole_SeesGrantedItemsOnly_AdminGroupDropped()
    {
        var menu = await MineAsync("bob", "User");

        Assert.Equal(["Home", "Course"], menu.Select(g => g.LabelEn));
        Assert.Equal(["/featured-promo-items", "/courses", "/partners", "/course-groups"], Routes(menu));
    }

    [Fact]
    public async Task Mine_SeveralRoles_SeeTheUnionOfTheirGrants()
    {
        foreach (var route in new[] { "/featured-promo-items", "/partners", "/course-groups" })
        {
            Menu.Revoke("User", Menu.ItemPkid(route));
            Menu.Revoke("Editor", Menu.ItemPkid(route));
        }
        Menu.Revoke("Editor", Menu.ItemPkid("/courses"));
        Menu.Grant("Editor", Menu.ItemPkid("/app-roles"));

        Assert.Equal(["/courses"], Routes(await MineAsync("bob", "User")));
        Assert.Equal(["/app-roles"], Routes(await MineAsync("carol", "Editor")));
        Assert.Equal(["/app-roles", "/courses"], Routes(await MineAsync("dave", "User", "Editor")));
    }

    [Fact]
    public async Task Mine_GrantedTwiceThroughTwoRoles_ShowsOnce()
    {
        var menu = await MineAsync("bob", "User", "Editor");

        Assert.Equal(4, Routes(menu).Count);
        Assert.Equal(Routes(menu).Distinct(), Routes(menu));
    }

    [Fact]
    public async Task Mine_RoleClaim_MatchesGrantsIgnoringCase()
    {
        Assert.Equal(4, Routes(await MineAsync("bob", "uSeR")).Count);
    }

    [Fact]
    public async Task Mine_NoRoles_ReturnsEmptyMenu()
    {
        Assert.Empty(await MineAsync("nobody"));
    }

    [Fact]
    public async Task Mine_RoleWithoutGrants_ReturnsEmptyMenu()
    {
        await _factory.AppRoles.CreateAsync(new AppRoleRequest { RoleId = "Viewer", RoleName = "Viewer", PermissionLevel = 100 });

        Assert.Empty(await MineAsync("vic", "Viewer"));
    }

    [Fact]
    public async Task Mine_GroupWithNoVisibleItem_IsLeftOut()
    {
        Menu.Revoke("User", Menu.ItemPkid("/featured-promo-items"));

        var menu = await MineAsync("bob", "User");

        Assert.Equal(["Course"], menu.Select(g => g.LabelEn));
    }

    [Fact]
    public async Task Mine_GrantedButInactive_IsHidden()
    {
        Menu.SetItemActive("/partners", false);
        Menu.SetGroupActive(FakeMenuRepository.HomeGroup, false);

        var menu = await MineAsync("bob", "User");

        Assert.Equal(["/courses", "/course-groups"], Routes(menu));
    }

    [Fact]
    public async Task Mine_OrdersGroupsAndItemsByDisplayOrder_ThenPkid()
    {
        Menu.SetGroupOrder(FakeMenuRepository.CourseGroup, 0);
        Menu.SetItemOrder("/course-groups", 0);
        Menu.SetItemOrder("/partners", 1); // ties /courses (1): lower pkid first

        var menu = await MineAsync("bob", "User");

        Assert.Equal(["Course", "Home"], menu.Select(g => g.LabelEn));
        Assert.Equal(["/course-groups", "/courses", "/partners"], menu[0].Items.Select(i => i.Route));
    }

    [Fact]
    public async Task Mine_NewGroupAndItem_ShowOnceGranted()
    {
        var group = Menu.AddGroup("報表", "Reports", "pi pi-chart-bar", 4);
        var item = Menu.AddItem(group, "銷售", "Sales", "/sales-reports", null, 1);

        Assert.DoesNotContain("Reports", (await MineAsync("bob", "User")).Select(g => g.LabelEn));

        Menu.Grant("User", item);
        using var client = _factory.CreateClient();
        var token = await client.LoginAsync("bob");
        var menu = await (await client.SendAsync(HttpMethod.Get, MineUrl, token)).Content.ReadFromJsonAsync<UserMenu>();

        var reports = Assert.Single(menu!.Groups, g => g.LabelEn == "Reports");
        var sales = Assert.Single(reports.Items);
        Assert.Equal(("/sales-reports", (string?)null), (sales.Route, sales.Icon));
    }

    [Fact]
    public async Task Mine_NoToken_Returns401()
    {
        using var client = _factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(HttpMethod.Get, MineUrl, token: null)).StatusCode);
    }

    // ---------- Full tree (Admin) ----------

    [Fact]
    public async Task Tree_Admin_GetsEverything_IncludingInactive_InDisplayOrder()
    {
        Menu.SetItemActive("/app-users", false);
        Menu.SetGroupActive(FakeMenuRepository.HomeGroup, false);
        Menu.SetGroupOrder(FakeMenuRepository.CourseGroup, 0);
        using var client = await _factory.CreateClientAsAsync("ann", "Admin");

        var tree = (await client.GetFromJsonAsync<List<MenuGroup>>(TreeUrl))!;

        Assert.Equal(["Course", "Home", "Admin"], tree.Select(g => g.LabelEn));
        Assert.False(tree[1].IsActive);
        var admin = tree[2];
        Assert.Equal(["/app-roles", "/app-users", "/publish-statuses", "/menu-groups", "/menu-authorizations"], admin.Items.Select(i => i.Route));
        var users = admin.Items[1];
        Assert.False(users.IsActive);
        Assert.Equal((FakeMenuRepository.AdminGroup, 2), (users.MenuGroupPkid, users.DisplayOrder));
    }

    [Fact]
    public async Task Tree_NonAdmin_Returns403()
    {
        using var client = await _factory.CreateClientAsAsync("bob", "User", "Editor");

        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(TreeUrl)).StatusCode);
    }

    [Fact]
    public async Task Tree_NoToken_Returns401()
    {
        using var client = _factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(HttpMethod.Get, TreeUrl, token: null)).StatusCode);
    }
}
