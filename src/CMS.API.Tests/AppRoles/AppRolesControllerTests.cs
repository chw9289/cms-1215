using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.AppRoles;

/// <summary>Endpoint tests for /api/app-roles. Each test gets a fresh factory (and fresh in-memory data).</summary>
public class AppRolesControllerTests : IDisposable
{
    private const string Url = "/api/app-roles";
    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public AppRolesControllerTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    // ---------- List / filter ----------

    [Fact]
    public async Task GetAll_ReturnsAllRoles_OrderedByRoleId()
    {
        var roles = await _client.GetFromJsonAsync<List<AppRole>>(Url);

        Assert.NotNull(roles);
        Assert.Equal(["Admin", "Editor", "User"], roles.Select(r => r.RoleId));
        Assert.Equal(2, roles.Single(r => r.RoleId == "Admin").UserCount);
    }

    [Fact]
    public async Task Query_WithEmptyFilter_ReturnsAll()
    {
        var res = await _client.PostAsJsonAsync($"{Url}/query", new AppRoleQuery());

        res.EnsureSuccessStatusCode();
        var roles = await res.Content.ReadFromJsonAsync<List<AppRole>>();
        Assert.Equal(3, roles!.Count);
    }

    [Theory]
    [InlineData("adm", new[] { "Admin" })]          // matches RoleId
    [InlineData("content", new[] { "Editor" })]     // matches RoleName, case-insensitive
    [InlineData("  user ", new[] { "User" })]       // trimmed
    [InlineData("zzz", new string[0])]
    public async Task Query_ByKeyword_MatchesRoleIdOrRoleName(string keyword, string[] expected)
    {
        var res = await _client.PostAsJsonAsync($"{Url}/query", new AppRoleQuery { Keyword = keyword });

        res.EnsureSuccessStatusCode();
        var roles = await res.Content.ReadFromJsonAsync<List<AppRole>>();
        Assert.Equal(expected, roles!.Select(r => r.RoleId));
    }

    [Fact]
    public async Task Query_ByPermissionLevelRange_FiltersInclusive()
    {
        var res = await _client.PostAsJsonAsync($"{Url}/query",
            new AppRoleQuery { PermissionLevelFrom = 1, PermissionLevelTo = 50 });

        var roles = await res.Content.ReadFromJsonAsync<List<AppRole>>();
        Assert.Equal(["Admin", "Editor"], roles!.Select(r => r.RoleId));
    }

    // ---------- View ----------

    [Fact]
    public async Task GetById_Existing_ReturnsRoleWithUserIds()
    {
        var role = await _client.GetFromJsonAsync<AppRole>($"{Url}/1");

        Assert.NotNull(role);
        Assert.Equal("Admin", role.RoleId);
        Assert.Equal("Administrator", role.RoleName);
        Assert.Equal(1, role.PermissionLevel);
        Assert.Equal(["admin@example.com", "helen"], role.UserIds);
    }

    [Fact]
    public async Task GetById_Missing_Returns404()
    {
        var res = await _client.GetAsync($"{Url}/999");
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    // ---------- Add ----------

    [Fact]
    public async Task Create_Valid_Returns201AndPersists()
    {
        var req = new AppRoleRequest
        {
            RoleId = "Auditor", RoleName = "稽核人員", PermissionLevel = 80,
            Description = "唯讀稽核", UserIds = ["helen", "jenny"]
        };

        var res = await _client.PostAsJsonAsync(Url, req);

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var created = await res.Content.ReadFromJsonAsync<AppRole>();
        Assert.NotNull(created);
        Assert.True(created.Pkid > 0);
        Assert.Equal($"/api/app-roles/{created.Pkid}", res.Headers.Location!.AbsolutePath, ignoreCase: true);

        var fetched = await _client.GetFromJsonAsync<AppRole>($"{Url}/{created.Pkid}");
        Assert.Equal("Auditor", fetched!.RoleId);
        Assert.Equal("稽核人員", fetched.RoleName);
        Assert.Equal(80, fetched.PermissionLevel);
        Assert.Equal(["helen", "jenny"], fetched.UserIds);
    }

    [Fact]
    public async Task Create_DuplicateRoleId_Returns409()
    {
        var res = await _client.PostAsJsonAsync(Url,
            new AppRoleRequest { RoleId = "admin", RoleName = "Dup", PermissionLevel = 1 });

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Theory]
    [InlineData("", "Name")]   // RoleId required
    [InlineData("X", "")]      // RoleName required
    public async Task Create_MissingRequiredFields_Returns400(string roleId, string roleName)
    {
        var res = await _client.PostAsJsonAsync(Url,
            new AppRoleRequest { RoleId = roleId, RoleName = roleName });

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Create_TooLongRoleId_Returns400()
    {
        var res = await _client.PostAsJsonAsync(Url,
            new AppRoleRequest { RoleId = new string('x', 201), RoleName = "Long" });

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    // ---------- Edit ----------

    [Fact]
    public async Task Update_Existing_Returns204AndPersists_RoleIdUnchanged()
    {
        var req = new AppRoleRequest
        {
            Pkid = 2, RoleId = "Renamed", RoleName = "一般會員", PermissionLevel = 90,
            Description = null, UserIds = ["helen"]
        };

        var res = await _client.PutAsJsonAsync(Url, req);

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var fetched = await _client.GetFromJsonAsync<AppRole>($"{Url}/2");
        Assert.Equal("User", fetched!.RoleId); // natural key is immutable
        Assert.Equal("一般會員", fetched.RoleName);
        Assert.Equal(90, fetched.PermissionLevel);
        Assert.Null(fetched.Description);
        Assert.Equal(["helen"], fetched.UserIds);
    }

    [Fact]
    public async Task Update_Missing_Returns404()
    {
        var res = await _client.PutAsJsonAsync(Url,
            new AppRoleRequest { Pkid = 999, RoleId = "X", RoleName = "X" });

        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    [Fact]
    public async Task Update_Invalid_Returns400()
    {
        var res = await _client.PutAsJsonAsync(Url,
            new AppRoleRequest { Pkid = 1, RoleId = "Admin", RoleName = "" });

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    // ---------- Delete ----------

    [Fact]
    public async Task Delete_Existing_Returns204ThenGone()
    {
        var res = await _client.DeleteAsync($"{Url}/3");

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/3")).StatusCode);
    }

    [Fact]
    public async Task Delete_Missing_Returns404()
    {
        var res = await _client.DeleteAsync($"{Url}/999");
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    // ---------- CORS ----------

    [Theory]
    [InlineData("http://localhost:4200", true)]
    [InlineData("http://127.0.0.1:4200", true)]
    [InlineData("https://evil.example.com", false)]
    public async Task Cors_AllowsOnlyLocalhostOrigins(string origin, bool allowed)
    {
        using var req = new HttpRequestMessage(HttpMethod.Options, Url);
        req.Headers.Add("Origin", origin);
        req.Headers.Add("Access-Control-Request-Method", "GET");

        var res = await _client.SendAsync(req);

        Assert.Equal(allowed, res.Headers.Contains("Access-Control-Allow-Origin"));
    }
}
