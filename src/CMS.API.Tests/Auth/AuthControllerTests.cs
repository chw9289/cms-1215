using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using CMS.API.Controllers;
using CMS.API.Models;
using CMS.API.Services;
using CMS.API.Tests.Infrastructure;
using Microsoft.IdentityModel.Tokens;

namespace CMS.API.Tests.Auth;

/// <summary>Endpoint tests for POST /api/auth/login. Each test gets a fresh factory (and fresh in-memory data).</summary>
public class AuthControllerTests : IDisposable
{
    private const string Url = "/api/auth/login";
    private const string Password = "S3cret!pw";

    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public AuthControllerTests()
    {
        _client = _factory.CreateClient();
        // helen: active, roles Admin + Editor. jenny: inactive, role User.
        _factory.AppUsers.SetPasswordHash("helen", _factory.Hasher.Hash(Password));
        _factory.AppUsers.SetPasswordHash("jenny", _factory.Hasher.Hash(Password));
    }

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private Task<HttpResponseMessage> LoginAsync(object body, string url = Url) => _client.PostAsJsonAsync(url, body);

    private async Task<string> StoredHashAsync(string userId) => (await _factory.AppUsers.GetCredentialAsync(userId))!.PasswordHash;

    private static JwtSecurityToken ValidateToken(string token, string signingKey)
    {
        var handler = new JwtSecurityTokenHandler { MapInboundClaims = false };
        handler.ValidateToken(token, new TokenValidationParameters
        {
            ValidateIssuer = false,
            ValidateAudience = false,
            ValidateLifetime = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey)),
        }, out var validated);
        return (JwtSecurityToken)validated;
    }

    // ---------- Success ----------

    [Fact]
    public async Task Login_ValidActiveUser_ReturnsProfileAndToken()
    {
        var res = await LoginAsync(new { userId = "helen", password = Password });

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = (await res.Content.ReadFromJsonAsync<LoginResponse>())!;
        Assert.Equal("helen", body.UserId);
        Assert.Equal("Helen Lin", body.UserName);
        Assert.False(string.IsNullOrWhiteSpace(body.AccessToken));
    }

    [Fact]
    public async Task Login_RouteIsCaseInsensitive()
    {
        var res = await LoginAsync(new { userId = "helen", password = Password }, "/api/Auth/login");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task Login_ResponseHasOnlyProfileFields_AndNeverPasswordHash()
    {
        var json = await (await LoginAsync(new { userId = "helen", password = Password })).Content.ReadAsStringAsync();

        Assert.DoesNotContain("passwordHash", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(await StoredHashAsync("helen"), json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(Password, json);
        using var doc = JsonDocument.Parse(json);
        Assert.Equal(["userId", "userName", "accessToken"],
            doc.RootElement.EnumerateObject().Select(p => p.Name));
    }

    [Fact]
    public async Task Login_TokenDoesNotCarryPasswordHash()
    {
        var body = (await (await LoginAsync(new { userId = "helen", password = Password }))
            .Content.ReadFromJsonAsync<LoginResponse>())!;
        var token = new JwtSecurityTokenHandler().ReadJwtToken(body.AccessToken);
        var stored = await StoredHashAsync("helen");

        Assert.DoesNotContain(token.Claims, c =>
            c.Value.Contains(stored, StringComparison.OrdinalIgnoreCase)
            || c.Type.Contains("password", StringComparison.OrdinalIgnoreCase));
    }

    // ---------- Token contents ----------

    [Fact]
    public async Task Login_TokenIsSignedWithSysConfigKey_AndCarriesUserAndRoleClaims()
    {
        var body = (await (await LoginAsync(new { userId = "helen", password = Password }))
            .Content.ReadFromJsonAsync<LoginResponse>())!;

        var token = ValidateToken(body.AccessToken, FakeSysConfigRepository.SigningKey);

        Assert.Equal(SecurityAlgorithms.HmacSha256, token.Header.Alg);
        Assert.Equal("helen", token.Subject);
        Assert.Equal("helen", token.Claims.Single(c => c.Type == AccessTokenService.UserIdClaim).Value);
        Assert.Equal("Helen Lin", token.Claims.Single(c => c.Type == AccessTokenService.UserNameClaim).Value);
        Assert.Equal(["Admin", "Editor"],
            token.Claims.Where(c => c.Type == AccessTokenService.RoleClaim).Select(c => c.Value).Order());
    }

    [Fact]
    public async Task Login_UserWithoutRoles_HasNoRoleClaims()
    {
        _factory.AppUsers.SetPasswordHash("admin@example.com", _factory.Hasher.Hash(Password));
        var pkid = (await _factory.AppUsers.GetAllAsync()).Single(u => u.UserId == "admin@example.com").Pkid;
        await _factory.AppUsers.UpdateAsync(new AppUserRequest
            { Pkid = pkid, UserId = "admin@example.com", UserName = "System Admin", IsActive = true, RoleIds = [] });

        var body = (await (await LoginAsync(new { userId = "admin@example.com", password = Password }))
            .Content.ReadFromJsonAsync<LoginResponse>())!;
        var token = ValidateToken(body.AccessToken, FakeSysConfigRepository.SigningKey);

        Assert.DoesNotContain(token.Claims, c => c.Type == AccessTokenService.RoleClaim);
    }

    [Fact]
    public async Task Login_TokenExpiresTwentyFourHoursAfterIssue()
    {
        var before = DateTime.UtcNow;
        var body = (await (await LoginAsync(new { userId = "helen", password = Password }))
            .Content.ReadFromJsonAsync<LoginResponse>())!;
        var after = DateTime.UtcNow;

        var token = new JwtSecurityTokenHandler().ReadJwtToken(body.AccessToken);

        Assert.Equal(TimeSpan.FromHours(24), token.ValidTo - token.IssuedAt);
        // JWT times are whole seconds, so allow one second of truncation either side.
        Assert.InRange(token.ValidTo, before.AddHours(24).AddSeconds(-1), after.AddHours(24).AddSeconds(1));
    }

    [Fact]
    public async Task Login_SigningKeyIsReadFromSysConfigAtRuntime()
    {
        const string rotatedKey = "rotated-signing-key-ABCDEFGHIJKLMNOPQRSTUV";
        _factory.SysConfig.Values["appConfig"] = $$"""{ "symmetricSecurityKey": "{{rotatedKey}}" }""";

        var body = (await (await LoginAsync(new { userId = "helen", password = Password }))
            .Content.ReadFromJsonAsync<LoginResponse>())!;

        ValidateToken(body.AccessToken, rotatedKey);
        Assert.ThrowsAny<SecurityTokenException>(() => ValidateToken(body.AccessToken, FakeSysConfigRepository.SigningKey));
    }

    // ---------- Failure: all return the same generic 401 ----------

    public static TheoryData<string?, string?> BadCredentials => new()
    {
        { "helen", "wrong-password" },     // wrong password
        { "nobody", Password },            // unknown UserId
        { "jenny", Password },             // IsActive = 0 (correct password)
        { "HELEN", Password },             // UserId must match exactly
        { " helen", Password },            // ...not trimmed either
        { "helen", Password.ToUpper() },   // password is case-sensitive
        { "helen", "" },
        { "", Password },
        { null, Password },
        { "helen", null },
    };

    [Theory]
    [MemberData(nameof(BadCredentials))]
    public async Task Login_BadCredentials_Return401WithGenericMessage(string? userId, string? password)
    {
        var res = await LoginAsync(new { userId, password });

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        var json = await res.Content.ReadAsStringAsync();
        using var doc = JsonDocument.Parse(json);
        Assert.Equal(AuthController.InvalidCredentialsMessage, doc.RootElement.GetProperty("message").GetString());
        Assert.DoesNotContain("accessToken", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("passwordHash", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Login_FailureBodiesAreIdentical_ForWrongPasswordUnknownUserAndInactive()
    {
        var bodies = new List<string>();
        foreach (var (userId, password) in new[] { ("helen", "nope"), ("nobody", Password), ("jenny", Password) })
            bodies.Add(await (await LoginAsync(new { userId, password })).Content.ReadAsStringAsync());

        Assert.Single(bodies.Distinct());
    }

    // ---------- Misconfiguration ----------

    [Theory]
    [InlineData(null)]                                             // no appConfig row
    [InlineData("""{ "defaultPassword": "x" }""")]                 // key property missing
    [InlineData("""{ "symmetricSecurityKey": "too-short" }""")]    // < 32 bytes for HS256
    [InlineData("not json")]
    public async Task Login_SigningKeyMissingOrInvalid_Returns500WithoutToken(string? configValue)
    {
        if (configValue is null) _factory.SysConfig.Values.Remove("appConfig");
        else _factory.SysConfig.Values["appConfig"] = configValue;

        var res = await LoginAsync(new { userId = "helen", password = Password });

        Assert.Equal(HttpStatusCode.InternalServerError, res.StatusCode);
        Assert.DoesNotContain("accessToken", await res.Content.ReadAsStringAsync(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Login_BadCredentials_Return401EvenWhenSigningKeyMissing()
    {
        _factory.SysConfig.Values.Remove("appConfig");
        var res = await LoginAsync(new { userId = "helen", password = "wrong" });
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }
}
