using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Controllers;
using CMS.API.Models;
using CMS.API.Services;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.Auth;

/// <summary>
/// POST /api/auth/reset-password through the real JWT pipeline, so the Admin check runs against the role
/// claims of a token issued by /api/auth/login. Each test gets a fresh factory (and fresh in-memory data).
/// Seed: admin@example.com (pkid 1, Admin), helen (pkid 2, Admin + Editor), jenny (pkid 3, User, inactive).
/// </summary>
public class ResetPasswordTests : IDisposable
{
    private const string Url = "/api/auth/reset-password";
    private const string CallerPassword = "S3cret!pw";
    private const int JennyPkid = 3;

    /// <summary>Differs from the fake's seed default, to prove the value is read from SysConfig per request.</summary>
    private const string RuntimeDefaultPassword = "Runtime#Default-9";

    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };
    private readonly HttpClient _client;
    private readonly DateTime? _jennyOriginalTime;

    public ResetPasswordTests()
    {
        _client = _factory.CreateClient();
        _factory.AppUsers.SetPasswordHash("helen", DefaultPasswordHasher.ComputeHash(CallerPassword));
        _jennyOriginalTime = _factory.AppUsers.GetByIdAsync(JennyPkid).Result!.PasswordUpdatedTime;
    }

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private void SetAppConfig(string? defaultPassword)
    {
        var json = defaultPassword is null
            ? $$"""{ "symmetricSecurityKey": "{{FakeSysConfigRepository.SigningKey}}" }"""
            : $$"""{ "defaultPassword": "{{defaultPassword}}", "symmetricSecurityKey": "{{FakeSysConfigRepository.SigningKey}}" }""";
        _factory.SysConfig.Values["appConfig"] = json;
    }

    /// <summary>Adds an active user with the given roles whose password is <see cref="CallerPassword"/>.</summary>
    private async Task AddUserAsync(string userId, params string[] roles)
        => await _factory.AppUsers.CreateAsync(
            new AppUserRequest { UserId = userId, UserName = userId, IsActive = true, RoleIds = [.. roles] },
            DefaultPasswordHasher.ComputeHash(CallerPassword));

    private async Task<string> LoginAsync(string userId)
    {
        var res = await _client.PostAsJsonAsync("/api/auth/login", new { userId, password = CallerPassword });
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<LoginResponse>())!.AccessToken;
    }

    private async Task<HttpResponseMessage> PostAsync(object body, string? token)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, Url) { Content = JsonContent.Create(body) };
        if (token is not null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await _client.SendAsync(req);
    }

    private string? JennyHash => _factory.AppUsers.GetPasswordHash(JennyPkid);

    private async Task AssertJennyUnchangedAsync()
    {
        Assert.Equal("seed-hash-3", JennyHash);
        Assert.Equal(_jennyOriginalTime, (await _factory.AppUsers.GetByIdAsync(JennyPkid))!.PasswordUpdatedTime);
    }

    // ---------- Admin ----------

    [Fact]
    public async Task Admin_ResetsHashToSha256OfSysConfigDefault_UpdatesTime_ReturnsNoBody()
    {
        SetAppConfig(RuntimeDefaultPassword);
        var token = await LoginAsync("helen");
        var before = DateTime.UtcNow.AddSeconds(-1);

        var res = await PostAsync(new { userId = "jenny" }, token);

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Equal(DefaultPasswordHasher.ComputeHash(RuntimeDefaultPassword), JennyHash);
        Assert.NotEqual(DefaultPasswordHasher.ComputeHash(FakeSysConfigRepository.DefaultPassword), JennyHash);
        var time = (await _factory.AppUsers.GetByIdAsync(JennyPkid))!.PasswordUpdatedTime;
        Assert.NotNull(time);
        Assert.True(time >= before && time <= DateTime.UtcNow.AddSeconds(1));

        // Nothing comes back: no password, no hash.
        var body = await res.Content.ReadAsStringAsync();
        Assert.Equal(string.Empty, body);
        Assert.DoesNotContain(RuntimeDefaultPassword, body);
        Assert.DoesNotContain(JennyHash!, body, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Admin_TargetUserCanThenLogInWithTheDefaultPassword()
    {
        SetAppConfig(RuntimeDefaultPassword);
        await AddUserAsync("bob", "Editor");
        _factory.AppUsers.SetPasswordHash("bob", DefaultPasswordHasher.ComputeHash("old-Passw0rd"));

        var res = await PostAsync(new { userId = "bob" }, await LoginAsync("helen"));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var login = await _client.PostAsJsonAsync("/api/auth/login", new { userId = "bob", password = RuntimeDefaultPassword });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
    }

    [Fact]
    public async Task Admin_RoleMatchesIgnoringCase()
    {
        await AddUserAsync("carol", "admin");

        var res = await PostAsync(new { userId = "jenny" }, await LoginAsync("carol"));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Equal(DefaultPasswordHasher.ComputeHash(FakeSysConfigRepository.DefaultPassword), JennyHash);
    }

    [Fact]
    public async Task Admin_IgnoresExtraBodyFields_NeverTakesAPasswordOrHashFromTheClient()
    {
        var token = await LoginAsync("helen");

        var res = await PostAsync(
            new { userId = "jenny", password = "client-chosen", passwordHash = "client-hash", pkid = 1 }, token);

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Equal(DefaultPasswordHasher.ComputeHash(FakeSysConfigRepository.DefaultPassword), JennyHash);
        Assert.Equal("seed-hash-1", _factory.AppUsers.GetPasswordHash(1));
    }

    [Fact]
    public async Task Admin_UnknownUser_Returns404()
    {
        var res = await PostAsync(new { userId = "nobody" }, await LoginAsync("helen"));

        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
        await AssertJennyUnchangedAsync();
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Admin_MissingUserId_Returns400(string? userId)
    {
        var res = await PostAsync(new { userId }, await LoginAsync("helen"));

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var error = Assert.Single(doc.RootElement.GetProperty("errors").EnumerateObject());
        Assert.Equal(nameof(ResetPasswordRequest.UserId), error.Name);
        Assert.Equal(AuthController.UserIdRequiredMessage, error.Value[0].GetString());
    }

    [Fact]
    public async Task Admin_DefaultPasswordNotConfigured_Returns500_AndKeepsHash()
    {
        var token = await LoginAsync("helen");
        SetAppConfig(defaultPassword: null); // signing key kept, so the token is still valid

        var res = await PostAsync(new { userId = "jenny" }, token);

        Assert.Equal(HttpStatusCode.InternalServerError, res.StatusCode);
        await AssertJennyUnchangedAsync();
    }

    // ---------- Not Admin ----------

    [Fact]
    public async Task NonAdmin_Returns403_AndChangesNothing()
    {
        await AddUserAsync("bob", "Editor", "User");

        var res = await PostAsync(new { userId = "jenny" }, await LoginAsync("bob"));

        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
        await AssertJennyUnchangedAsync();
    }

    [Fact]
    public async Task NonAdmin_CannotResetThemselvesEither()
    {
        await AddUserAsync("bob");
        var bobHash = DefaultPasswordHasher.ComputeHash(CallerPassword);

        var res = await PostAsync(new { userId = "bob" }, await LoginAsync("bob"));

        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
        Assert.Equal(bobHash, _factory.AppUsers.GetPasswordHash(4));
    }

    [Fact]
    public async Task NoToken_Returns401_AndChangesNothing()
    {
        var res = await PostAsync(new { userId = "jenny" }, token: null);

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        await AssertJennyUnchangedAsync();
    }

    // ---------- Old route ----------

    [Fact]
    public async Task OldAppUsersResetRoute_IsGone()
    {
        var req = new HttpRequestMessage(HttpMethod.Post, $"/api/app-users/{JennyPkid}/reset-password");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await LoginAsync("helen"));

        var res = await _client.SendAsync(req);

        Assert.False(res.IsSuccessStatusCode);
        await AssertJennyUnchangedAsync();
    }
}
