using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Services;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.Auth;

/// <summary>
/// PUT /api/auth/profile through the real JWT pipeline: the user is whoever the token says (helen),
/// never a userId in the body. Each test gets a fresh factory (and fresh in-memory data).
/// </summary>
public class ProfileTests : IDisposable
{
    private const string Url = "/api/auth/profile";
    private const string Password = "S3cret!pw";

    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };
    private readonly HttpClient _client;

    public ProfileTests()
    {
        _client = _factory.CreateClient();
        // Seed: admin@example.com (pkid 1), helen (pkid 2, active, Admin + Editor), jenny (pkid 3, inactive, User).
        _factory.AppUsers.SetPasswordHash("helen", DefaultPasswordHasher.ComputeHash(Password));
    }

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private async Task<string> LoginAsHelenAsync()
    {
        var res = await _client.PostAsJsonAsync("/api/auth/login", new { userId = "helen", password = Password });
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<LoginResponse>())!.AccessToken;
    }

    private async Task<HttpResponseMessage> PutProfileAsync(object body, string? token = null)
    {
        var req = new HttpRequestMessage(HttpMethod.Put, Url) { Content = JsonContent.Create(body) };
        token ??= await LoginAsHelenAsync();
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await _client.SendAsync(req);
    }

    private Task<AppUser?> UserAsync(int pkid) => _factory.AppUsers.GetByIdAsync(pkid);

    [Fact]
    public async Task UpdateProfile_UpdatesUserNameOfJwtUser_Trimmed()
    {
        var res = await PutProfileAsync(new { userName = "  Helen Wang  " });

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = (await res.Content.ReadFromJsonAsync<ProfileResponse>())!;
        Assert.Equal("helen", body.UserId);
        Assert.Equal("Helen Wang", body.UserName);

        Assert.Equal("Helen Wang", (await UserAsync(2))!.UserName);
        Assert.Equal("System Admin", (await UserAsync(1))!.UserName);
        Assert.Equal("Jenny Tsao", (await UserAsync(3))!.UserName);
    }

    [Fact]
    public async Task UpdateProfile_IgnoresUserIdRolesAndIsActiveInBody()
    {
        var res = await PutProfileAsync(new
        {
            userId = "jenny",
            pkid = 3,
            userName = "Renamed",
            roleIds = new[] { "User" },
            isActive = false,
        });

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("helen", (await res.Content.ReadFromJsonAsync<ProfileResponse>())!.UserId);

        var helen = (await UserAsync(2))!;
        Assert.Equal("helen", helen.UserId);
        Assert.Equal("Renamed", helen.UserName);
        Assert.True(helen.IsActive);
        Assert.Equal(["Admin", "Editor"], helen.RoleIds);

        var jenny = (await UserAsync(3))!;
        Assert.Equal("jenny", jenny.UserId);
        Assert.Equal("Jenny Tsao", jenny.UserName);
        Assert.Equal(["User"], jenny.RoleIds);
    }

    public static TheoryData<object> BlankUserNames => new()
    {
        new { userName = "" },
        new { userName = "   " },
        new { userName = "\t\n " },
        new { userName = (string?)null },
        new { userId = "helen" }, // userName missing
    };

    [Theory]
    [MemberData(nameof(BlankUserNames))]
    public async Task UpdateProfile_EmptyOrWhitespaceUserName_Returns400AndChangesNothing(object body)
    {
        var res = await PutProfileAsync(body);

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Equal("Helen Lin", (await UserAsync(2))!.UserName);
    }

    [Fact]
    public async Task UpdateProfile_UserNameOver200Chars_Returns400()
    {
        var res = await PutProfileAsync(new { userName = new string('x', 201) });

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Equal("Helen Lin", (await UserAsync(2))!.UserName);
    }

    [Fact]
    public async Task UpdateProfile_WithoutToken_Returns401()
    {
        var res = await _client.PutAsJsonAsync(Url, new { userId = "helen", userName = "Hacker" });

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        Assert.Equal("Helen Lin", (await UserAsync(2))!.UserName);
    }

    [Fact]
    public async Task UpdateProfile_UserDeletedAfterLogin_Returns401()
    {
        // The token outlives the user, but every request re-checks the user (JwtBearerSetup), so it is refused.
        var token = await LoginAsHelenAsync();
        await _factory.AppUsers.DeleteAsync(2);

        var res = await PutProfileAsync(new { userName = "Ghost" }, token);

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }
}
