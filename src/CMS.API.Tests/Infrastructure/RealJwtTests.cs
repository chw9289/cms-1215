using System.Net;

namespace CMS.API.Tests.Infrastructure;

/// <summary>The shared real-JWT helper: users it creates sign in for real and carry their roles in the token.</summary>
public class RealJwtTests : IDisposable
{
    /// <summary>Admin-only endpoint, so the response shows which role claims the token carried.</summary>
    private const string AdminOnlyUrl = "/api/auth/reset-password";

    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };

    public void Dispose() => _factory.Dispose();

    [Fact]
    public async Task CreateClientAs_AdminRole_PassesAdminPolicy()
    {
        using var client = await _factory.CreateClientAsAsync("ann", "Admin");

        var res = await client.SendAsync(HttpMethod.Post, AdminOnlyUrl, token: null, new { userId = "jenny" });

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
    }

    [Fact]
    public async Task CreateClientAs_OtherRoles_IsSignedInButNotAdmin()
    {
        using var client = await _factory.CreateClientAsAsync("bob", "Editor", "User");

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/menu-groups/mine")).StatusCode);
        var res = await client.SendAsync(HttpMethod.Post, AdminOnlyUrl, token: null, new { userId = "jenny" });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task UseKnownPassword_LetsASeededUserLogIn()
    {
        _factory.UseKnownPassword("helen");
        using var client = _factory.CreateClient();

        var token = await client.LoginAsync("helen");

        var res = await client.SendAsync(HttpMethod.Post, AdminOnlyUrl, token, new { userId = "jenny" });
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
    }

    [Fact]
    public async Task SendAsync_WithoutToken_Returns401()
    {
        using var client = _factory.CreateClient();

        var res = await client.SendAsync(HttpMethod.Get, "/api/app-roles", token: null);

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task AddUser_WithoutRealJwt_Throws()
    {
        using var factory = new CmsApiFactory();

        await Assert.ThrowsAsync<InvalidOperationException>(() => factory.AddUserAsync("bob", "Editor"));
    }
}
