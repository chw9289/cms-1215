using System.Net;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.Auth;

/// <summary>
/// /api/app-users and /api/app-roles assign roles, so they are Admin only: a non-Admin must not be able to give
/// anyone (themselves included) the Admin role. Their lookups (account and role lists) are Admin only too.
/// </summary>
public class RoleAdministrationAuthorizationTests : IDisposable
{
    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };

    public void Dispose() => _factory.Dispose();

    public static TheoryData<string, string> Endpoints() => new()
    {
        { "GET", "/api/app-users" },
        { "POST", "/api/app-users/query" },
        { "GET", "/api/app-users/1" },
        { "POST", "/api/app-users" },
        { "PUT", "/api/app-users" },
        { "DELETE", "/api/app-users/3" },
        { "GET", "/api/app-roles" },
        { "POST", "/api/app-roles/query" },
        { "GET", "/api/app-roles/2" },
        { "POST", "/api/app-roles" },
        { "PUT", "/api/app-roles" },
        { "DELETE", "/api/app-roles/3" },
    };

    private static object? Body(string method, string url) => method switch
    {
        "PUT" when url.Contains("users") => new { pkid = 4, userId = "bob", userName = "bob", isActive = true, roleIds = new[] { "Editor", "Admin" } },
        "PUT" => new { pkid = 1, roleId = "Admin", roleName = "Administrator", permissionLevel = 1, userIds = new[] { "admin@example.com", "helen", "bob" } },
        "POST" when url.EndsWith("query") => new { },
        "POST" when url.Contains("users") => new { userId = "mallory", userName = "m", isActive = true, roleIds = new[] { "Admin" } },
        "POST" => new { roleId = "Root", roleName = "Root", permissionLevel = 1, userIds = new[] { "bob" } },
        _ => null,
    };

    [Theory]
    [MemberData(nameof(Endpoints))]
    public async Task NonAdmin_Returns403(string method, string url)
    {
        using var client = await _factory.CreateClientAsAsync("bob", "Editor", "User");

        var res = await client.SendAsync(new HttpMethod(method), url, token: null, Body(method, url));

        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task NonAdmin_CannotMakeThemselvesAdmin()
    {
        using var client = await _factory.CreateClientAsAsync("bob", "Editor");

        await client.SendAsync(HttpMethod.Put, "/api/app-users", token: null, Body("PUT", "/api/app-users"));
        await client.SendAsync(HttpMethod.Put, "/api/app-roles", token: null, Body("PUT", "/api/app-roles"));

        Assert.Equal(["Editor"], (await _factory.AppUsers.GetByIdAsync(4))!.RoleIds);
        Assert.DoesNotContain("bob", (await _factory.AppRoles.GetByIdAsync(1))!.UserIds);
    }

    [Theory]
    [InlineData("/api/app-users")]
    [InlineData("/api/app-roles")]
    public async Task Admin_Returns200(string url)
    {
        using var client = await _factory.CreateClientAsAsync("ann", "Admin");

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(url)).StatusCode);
    }

    [Theory]
    [InlineData("/api/lookups/app-users")]
    [InlineData("/api/lookups/app-roles")]
    public async Task UserAndRoleLookups_AreAdminOnly(string url)
    {
        using var editor = await _factory.CreateClientAsAsync("bob", "Editor");
        using var admin = await _factory.CreateClientAsAsync("ann", "Admin");

        Assert.Equal(HttpStatusCode.Forbidden, (await editor.GetAsync(url)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync(url)).StatusCode);
    }

    [Fact]
    public async Task OtherLookups_StayOpenToEverySignedInUser()
    {
        using var client = await _factory.CreateClientAsAsync("bob", "Editor");

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/lookups/course-groups")).StatusCode);
    }
}
