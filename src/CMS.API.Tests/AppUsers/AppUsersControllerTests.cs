using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using CMS.API.Services;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.AppUsers;

/// <summary>Endpoint tests for /api/app-users. Each test gets a fresh factory (and fresh in-memory data).</summary>
public class AppUsersControllerTests : IDisposable
{
    private const string Url = "/api/app-users";
    private static readonly string DefaultHash = DefaultPasswordHasher.ComputeHash(FakeSysConfigRepository.DefaultPassword);

    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public AppUsersControllerTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private async Task<List<AppUser>> QueryAsync(AppUserQuery query)
    {
        var res = await _client.PostAsJsonAsync($"{Url}/query", query);
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<List<AppUser>>())!;
    }

    // ---------- List / filter ----------

    [Fact]
    public async Task GetAll_ReturnsAllUsers_OrderedByUserId()
    {
        var users = (await _client.GetFromJsonAsync<List<AppUser>>(Url))!;

        Assert.Equal(["admin@example.com", "helen", "jenny"], users.Select(u => u.UserId));
        Assert.Equal(2, users.Single(u => u.UserId == "helen").RoleCount);
    }

    [Fact]
    public async Task Responses_NeverContainPasswordHash()
    {
        var list = await _client.GetStringAsync(Url);
        var one = await _client.GetStringAsync($"{Url}/1");
        var queried = await (await _client.PostAsJsonAsync($"{Url}/query", new AppUserQuery())).Content.ReadAsStringAsync();

        foreach (var json in new[] { list, one, queried })
        {
            Assert.DoesNotContain("passwordHash", json, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("seed-hash", json);
        }
        using var doc = JsonDocument.Parse(one);
        Assert.True(doc.RootElement.TryGetProperty("passwordUpdatedTime", out _));
    }

    [Fact]
    public async Task Query_WithEmptyFilter_ReturnsAll()
        => Assert.Equal(3, (await QueryAsync(new AppUserQuery())).Count);

    [Theory]
    [InlineData("example", new[] { "admin@example.com" })]  // matches UserId
    [InlineData("tsao", new[] { "jenny" })]                 // matches UserName, case-insensitive
    [InlineData("  helen ", new[] { "helen" })]             // trimmed
    [InlineData("zzz", new string[0])]
    public async Task Query_ByKeyword_MatchesUserIdOrUserName(string keyword, string[] expected)
        => Assert.Equal(expected, (await QueryAsync(new AppUserQuery { Keyword = keyword })).Select(u => u.UserId));

    [Theory]
    [InlineData(true, new[] { "admin@example.com", "helen" })]
    [InlineData(false, new[] { "jenny" })]
    public async Task Query_ByIsActive(bool isActive, string[] expected)
        => Assert.Equal(expected, (await QueryAsync(new AppUserQuery { IsActive = isActive })).Select(u => u.UserId));

    [Theory]
    [InlineData("Admin", new[] { "admin@example.com", "helen" })]
    [InlineData("Editor", new[] { "helen" })]
    [InlineData("Nobody", new string[0])]
    public async Task Query_ByRoleId(string roleId, string[] expected)
        => Assert.Equal(expected, (await QueryAsync(new AppUserQuery { RoleId = roleId })).Select(u => u.UserId));

    // PasswordUpdatedTime is stored in UTC; the browser sends the bounds of the user's local days as instants.
    // helen: 2026-03-05 23:30 UTC = 2026-03-06 07:30 in Taipei (+08:00).

    [Fact]
    public async Task Query_ByPasswordUpdatedRange_MatchesTheLocalDayTheBrowserMeant()
    {
        // Taipei's 2026-03-06 = [2026-03-05 16:00 UTC, 2026-03-06 16:00 UTC)
        var taipeiMarch6 = await QueryAsync(new AppUserQuery
        {
            PasswordUpdatedFrom = new DateTimeOffset(2026, 3, 6, 0, 0, 0, TimeSpan.FromHours(8)),
            PasswordUpdatedBefore = new DateTimeOffset(2026, 3, 7, 0, 0, 0, TimeSpan.FromHours(8)),
        });
        Assert.Equal(["helen"], taipeiMarch6.Select(u => u.UserId));

        // ...and not on Taipei's 2026-03-05, although that is the UTC date
        var taipeiMarch5 = await QueryAsync(new AppUserQuery
        {
            PasswordUpdatedFrom = new DateTimeOffset(2026, 3, 5, 0, 0, 0, TimeSpan.FromHours(8)),
            PasswordUpdatedBefore = new DateTimeOffset(2026, 3, 6, 0, 0, 0, TimeSpan.FromHours(8)),
        });
        Assert.Empty(taipeiMarch5);
    }

    [Fact]
    public async Task Query_PasswordUpdatedBefore_IsExclusive_AndNullTimesNeverMatch()
    {
        var at = new DateTimeOffset(2026, 3, 5, 23, 30, 0, TimeSpan.Zero);

        Assert.Equal(["admin@example.com"], (await QueryAsync(new AppUserQuery { PasswordUpdatedBefore = at })).Select(u => u.UserId));
        Assert.Equal(["helen"], (await QueryAsync(new AppUserQuery { PasswordUpdatedFrom = at })).Select(u => u.UserId));
        Assert.Equal(["admin@example.com", "helen"],
            (await QueryAsync(new AppUserQuery { PasswordUpdatedBefore = at.AddSeconds(1) })).Select(u => u.UserId).Order());
    }

    [Fact]
    public async Task Query_AcceptsIsoInstantsInAnyOffset()
    {
        var res = await _client.PostAsync($"{Url}/query", new StringContent(
            """{"passwordUpdatedFrom":"2026-03-05T16:00:00.000Z","passwordUpdatedBefore":"2026-03-07T00:00:00+08:00"}""",
            System.Text.Encoding.UTF8, "application/json"));

        res.EnsureSuccessStatusCode();
        Assert.Equal(["helen"], (await res.Content.ReadFromJsonAsync<List<AppUser>>())!.Select(u => u.UserId));
    }

    // ---------- View ----------

    [Fact]
    public async Task GetById_Existing_ReturnsUserWithRoleIds()
    {
        var user = await _client.GetFromJsonAsync<AppUser>($"{Url}/2");

        Assert.Equal("helen", user!.UserId);
        Assert.Equal("Helen Lin", user.UserName);
        Assert.True(user.IsActive);
        Assert.Equal(new DateTime(2026, 3, 5, 23, 30, 0), user.PasswordUpdatedTime);
        Assert.Equal(["Admin", "Editor"], user.RoleIds);
    }

    [Fact]
    public async Task GetById_Missing_Returns404()
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/999")).StatusCode);

    // ---------- Add ----------

    [Fact]
    public async Task Create_Valid_Returns201_StoresSha256OfDefaultPassword()
    {
        var before = DateTime.UtcNow.AddSeconds(-1);
        var req = new AppUserRequest { UserId = " miles ", UserName = " Miles Sun ", IsActive = true, RoleIds = ["User", "Editor"] };

        var res = await _client.PostAsJsonAsync(Url, req);

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var created = await res.Content.ReadFromJsonAsync<AppUser>();
        Assert.Equal($"/api/app-users/{created!.Pkid}", res.Headers.Location!.AbsolutePath, ignoreCase: true);
        Assert.Equal("miles", created.UserId);
        Assert.Equal("Miles Sun", created.UserName);
        Assert.Equal(["Editor", "User"], created.RoleIds);
        Assert.NotNull(created.PasswordUpdatedTime);
        Assert.True(created.PasswordUpdatedTime >= before);

        Assert.Equal(DefaultHash, _factory.AppUsers.GetPasswordHash(created.Pkid));
        Assert.Equal(64, DefaultHash.Length);
    }

    [Fact]
    public async Task Create_IgnoresClientSuppliedPasswordFields()
    {
        var res = await _client.PostAsJsonAsync(Url, new
        {
            userId = "sneaky", userName = "Sneaky", isActive = true, roleIds = Array.Empty<string>(),
            passwordHash = "attacker-chosen-hash", passwordUpdatedTime = "2000-01-01T00:00:00",
        });

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var created = await res.Content.ReadFromJsonAsync<AppUser>();
        Assert.Equal(DefaultHash, _factory.AppUsers.GetPasswordHash(created!.Pkid));
        Assert.NotEqual(new DateTime(2000, 1, 1), created.PasswordUpdatedTime);
    }

    [Fact]
    public async Task Create_DuplicateUserId_Returns409()
    {
        var res = await _client.PostAsJsonAsync(Url, new AppUserRequest { UserId = "HELEN", UserName = "Dup" });
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Theory]
    [InlineData("", "Name")]   // UserId required
    [InlineData("x", "")]      // UserName required
    public async Task Create_MissingRequiredFields_Returns400(string userId, string userName)
    {
        var res = await _client.PostAsJsonAsync(Url, new AppUserRequest { UserId = userId, UserName = userName });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Create_TooLongFields_Returns400()
    {
        var res = await _client.PostAsJsonAsync(Url,
            new AppUserRequest { UserId = new string('x', 201), UserName = new string('y', 201) });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Theory]
    [InlineData(null)]                                   // no appConfig row
    [InlineData("not json")]
    [InlineData("""{"siteName":"CMS"}""")]               // property missing
    [InlineData("""{"defaultPassword":""}""")]
    public async Task Create_DefaultPasswordNotConfigured_Returns500_AndCreatesNothing(string? configValue)
    {
        if (configValue is null) _factory.SysConfig.Values.Remove("appConfig");
        else _factory.SysConfig.Values["appConfig"] = configValue;

        var res = await _client.PostAsJsonAsync(Url, new AppUserRequest { UserId = "newbie", UserName = "Newbie" });

        Assert.Equal(HttpStatusCode.InternalServerError, res.StatusCode);
        Assert.Contains("defaultPassword", await res.Content.ReadAsStringAsync());
        Assert.Equal(3, (await _client.GetFromJsonAsync<List<AppUser>>(Url))!.Count);
    }

    // ---------- Edit ----------

    [Fact]
    public async Task Update_Existing_Returns204_UserIdAndPasswordUnchanged()
    {
        var req = new AppUserRequest { Pkid = 3, UserId = "renamed", UserName = " 曹珍妮 ", IsActive = true, RoleIds = ["Admin"] };

        var res = await _client.PutAsJsonAsync(Url, req);

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var fetched = await _client.GetFromJsonAsync<AppUser>($"{Url}/3");
        Assert.Equal("jenny", fetched!.UserId); // natural key is immutable
        Assert.Equal("曹珍妮", fetched.UserName);
        Assert.True(fetched.IsActive);
        Assert.Equal(["Admin"], fetched.RoleIds);
        Assert.Null(fetched.PasswordUpdatedTime);
        Assert.Equal("seed-hash-3", _factory.AppUsers.GetPasswordHash(3));
    }

    [Fact]
    public async Task Update_WithPasswordHashInBody_DoesNotChangeIt()
    {
        var res = await _client.PutAsJsonAsync(Url, new
        {
            pkid = 2, userId = "helen", userName = "Helen", isActive = true, roleIds = Array.Empty<string>(),
            passwordHash = "attacker-chosen-hash",
        });

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Equal("seed-hash-2", _factory.AppUsers.GetPasswordHash(2));
    }

    [Fact]
    public async Task Update_Missing_Returns404()
    {
        var res = await _client.PutAsJsonAsync(Url, new AppUserRequest { Pkid = 999, UserId = "x", UserName = "x" });
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    [Fact]
    public async Task Update_Invalid_Returns400()
    {
        var res = await _client.PutAsJsonAsync(Url, new AppUserRequest { Pkid = 1, UserId = "admin@example.com", UserName = "" });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    // ---------- Delete ----------

    [Fact]
    public async Task Delete_Existing_Returns204ThenGone()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/3")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/3")).StatusCode);
    }

    [Fact]
    public async Task Delete_Missing_Returns404()
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/999")).StatusCode);

    [Fact]
    public async Task Delete_UserWithARevokedApiKey_Returns409AndKeepsTheUser()
    {
        var key = (await _factory.ApiKeys.CreateAsync("jenny", "laptop", "hash", "cms_abcd", 10))!;
        await _factory.ApiKeys.RevokeAsync("jenny", key.Pkid);  // a revoked key keeps its row, so the FK still holds

        var res = await _client.DeleteAsync($"{Url}/3");

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(AppUserMessages.UserInUse, (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("message").GetString());
        Assert.Equal(HttpStatusCode.OK, (await _client.GetAsync($"{Url}/3")).StatusCode);
    }

    [Fact]
    public async Task Delete_UserWithTokenUsage_Returns409AndKeepsTheUser()
    {
        _factory.TokenUsage.Add("s1", "jenny", "p",
            new TokenUsageRow { UsageDate = new DateOnly(2026, 12, 1), Model = "claude-opus-5-5", InputTokens = 7 });

        var res = await _client.DeleteAsync($"{Url}/3");

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(AppUserMessages.UserInUse, (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("message").GetString());
        Assert.Equal(HttpStatusCode.OK, (await _client.GetAsync($"{Url}/3")).StatusCode);
    }

    // ---------- Lookup ----------

    [Fact]
    public async Task AppRolesLookup_ReturnsSlimListOrderedByRoleId()
    {
        var items = (await _client.GetFromJsonAsync<List<AppRoleLookup>>("/api/lookups/app-roles"))!;

        Assert.Equal(["Admin", "Editor", "User"], items.Select(r => r.RoleId));
        Assert.Equal("Administrator", items[0].RoleName);
    }
}
