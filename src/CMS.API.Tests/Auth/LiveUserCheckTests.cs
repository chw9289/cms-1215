using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.Auth;

/// <summary>
/// A token proves who the caller is; whether they may still act, and with which roles, is read from the database
/// on every request. Deactivating, deleting, demoting or promoting a user takes effect without waiting for the
/// token (24h) to expire.
/// </summary>
public class LiveUserCheckTests : IDisposable
{
    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };

    public void Dispose() => _factory.Dispose();

    private async Task<(HttpClient client, int pkid)> SignInAsync(string userId, params string[] roles)
    {
        var client = await _factory.CreateClientAsAsync(userId, roles);
        var pkid = (await _factory.AppUsers.GetAllAsync()).Single(u => u.UserId == userId).Pkid;
        return (client, pkid);
    }

    private Task SetAsync(int pkid, string userId, bool isActive, params string[] roles)
        => _factory.AppUsers.UpdateAsync(new() { Pkid = pkid, UserId = userId, UserName = userId, IsActive = isActive, RoleIds = [.. roles] });

    [Fact]
    public async Task DeactivatedUser_IsRefusedAtOnce_EvenWithAValidToken()
    {
        var (client, pkid) = await SignInAsync("bob", "Editor");
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/menu-groups/mine")).StatusCode);

        await SetAsync(pkid, "bob", isActive: false, "Editor");

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/menu-groups/mine")).StatusCode);
    }

    [Fact]
    public async Task DeletedUser_IsRefusedAtOnce()
    {
        var (client, pkid) = await SignInAsync("bob", "Editor");

        await _factory.AppUsers.DeleteAsync(pkid);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/menu-groups/mine")).StatusCode);
    }

    [Fact]
    public async Task DemotedAdmin_LosesAdminAtOnce_AndCannotGiveThemselvesAdminBack()
    {
        var (client, pkid) = await SignInAsync("ann", "Admin");
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/app-users")).StatusCode);

        await SetAsync(pkid, "ann", isActive: true, "Editor");

        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/app-users")).StatusCode);
        var res = await client.PutAsJsonAsync("/api/app-users",
            new { pkid, userId = "ann", userName = "ann", isActive = true, roleIds = new[] { "Editor", "Admin" } });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
        Assert.Equal(["Editor"], (await _factory.AppUsers.GetByIdAsync(pkid))!.RoleIds);
    }

    [Fact]
    public async Task MyMenu_ReportsTheCurrentRoles_SoTheAppCanFollowARoleChange()
    {
        var (client, pkid) = await SignInAsync("ann", "Admin");

        await SetAsync(pkid, "ann", isActive: true, "Editor");

        var mine = (await client.GetFromJsonAsync<UserMenu>("/api/menu-groups/mine"))!;
        Assert.Equal(["Editor"], mine.Roles);
    }

    [Fact]
    public async Task PromotedUser_GetsAdminWithoutSigningInAgain()
    {
        var (client, pkid) = await SignInAsync("bob", "Editor");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/app-users")).StatusCode);

        await SetAsync(pkid, "bob", isActive: true, "Editor", "Admin");

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/app-users")).StatusCode);
    }
}
