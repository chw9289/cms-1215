using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using CMS.API.Models;
using CMS.API.Services;
using CMS.API.Tests.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;

namespace CMS.API.Tests.Auth;

/// <summary>Runs the real JWT bearer pipeline (no test auth handler): every endpoint but login needs a valid token.</summary>
public class JwtAuthenticationTests : IDisposable
{
    private const string Password = "S3cret!pw";
    private const string ProtectedUrl = "/api/app-roles";

    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };
    private readonly HttpClient _client;

    public JwtAuthenticationTests()
    {
        _client = _factory.CreateClient();
        _factory.AppUsers.SetPasswordHash("helen", DefaultPasswordHasher.ComputeHash(Password));
    }

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private async Task<string> LoginAsync()
    {
        var res = await _client.PostAsJsonAsync("/api/auth/login", new { userId = "helen", password = Password });
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<LoginResponse>())!.AccessToken;
    }

    private Task<HttpResponseMessage> GetWithTokenAsync(string? token, string url = ProtectedUrl)
    {
        var req = new HttpRequestMessage(HttpMethod.Get, url);
        if (token is not null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return _client.SendAsync(req);
    }

    /// <summary>Mints a token the way AccessTokenService does, with overridable key and times.</summary>
    private static string MintToken(string key, DateTime issuedAt, DateTime expires, string algorithm = SecurityAlgorithms.HmacSha256)
        => new JwtSecurityTokenHandler().CreateEncodedJwt(new SecurityTokenDescriptor
        {
            Subject = new ClaimsIdentity([new Claim("sub", "helen"), new Claim(AccessTokenService.UserIdClaim, "helen"), new Claim(AccessTokenService.RoleClaim, "Admin"),
                new Claim(AccessTokenService.PasswordStampClaim, AccessTokenService.PasswordStamp(new DateTime(2026, 3, 5, 23, 30, 0)))]),
            IssuedAt = issuedAt,
            NotBefore = issuedAt,
            Expires = expires,
            SigningCredentials = new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)), algorithm),
        });

    // ---------- Every endpoint is protected ----------

    private static bool IsLoginEndpoint(Endpoint e)
        => e.Metadata.GetMetadata<ControllerActionDescriptor>() is { ControllerName: "Auth", ActionName: "Login" };

    [Fact]
    public void OnlyLoginAllowsAnonymous()
    {
        var endpoints = _factory.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>().ToList();

        Assert.Single(endpoints, IsLoginEndpoint);
        Assert.NotNull(endpoints.Single(IsLoginEndpoint).Metadata.GetMetadata<IAllowAnonymous>());
        Assert.All(endpoints.Where(e => !IsLoginEndpoint(e)), e =>
            Assert.True(e.Metadata.GetMetadata<IAllowAnonymous>() is null, $"{e.DisplayName} allows anonymous access"));
    }

    [Fact]
    public async Task EveryEndpointButLogin_WithoutToken_Returns401()
    {
        var endpoints = _factory.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .OfType<RouteEndpoint>()
            .Where(e => !IsLoginEndpoint(e))
            .SelectMany(e => (e.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods ?? ["GET"])
                .Select(method => (method, path: "/" + string.Join("/", e.RoutePattern.PathSegments
                    .Select(s => string.Concat(s.Parts.Select(p => p switch
                    {
                        Microsoft.AspNetCore.Routing.Patterns.RoutePatternLiteralPart lit => lit.Content,
                        Microsoft.AspNetCore.Routing.Patterns.RoutePatternParameterPart => "1",
                        _ => "",
                    })))))))
            .ToList();

        Assert.True(endpoints.Count > 20, $"expected the controller endpoints to be discovered, got {endpoints.Count}");
        foreach (var (method, path) in endpoints)
        {
            var req = new HttpRequestMessage(new HttpMethod(method), path);
            if (method is "POST" or "PUT" or "PATCH") req.Content = JsonContent.Create(new { });
            var res = await _client.SendAsync(req);
            Assert.True(res.StatusCode == HttpStatusCode.Unauthorized, $"{method} {path} returned {(int)res.StatusCode}");
        }
    }

    [Fact]
    public async Task NoToken_Returns401WithBearerChallenge()
    {
        var res = await GetWithTokenAsync(null);

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        Assert.Contains(res.Headers.WwwAuthenticate, h => h.Scheme == "Bearer");
    }

    [Fact]
    public async Task SwaggerDocument_IsAnonymous_AndDeclaresBearerScheme()
    {
        var res = await _client.GetAsync("/swagger/v1/swagger.json");

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var json = await res.Content.ReadAsStringAsync();
        Assert.Contains("\"securitySchemes\"", json);
        Assert.Contains("\"bearer\"", json);
    }

    [Theory]
    [InlineData("/api/auth/login")]
    [InlineData("/api/Auth/login")] // routes are case-insensitive
    public async Task Login_IsAnonymous(string url)
    {
        var res = await _client.PostAsJsonAsync(url, new { userId = "helen", password = Password });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task Login_IgnoresAnInvalidBearerToken()
    {
        var req = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login")
        {
            Content = JsonContent.Create(new { userId = "helen", password = Password }),
        };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", "expired-or-garbage");
        Assert.Equal(HttpStatusCode.OK, (await _client.SendAsync(req)).StatusCode);
    }

    // ---------- Valid token ----------

    [Fact]
    public async Task TokenFromLogin_GrantsAccess()
    {
        var token = await LoginAsync();

        Assert.Equal(HttpStatusCode.OK, (await GetWithTokenAsync(token)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GetWithTokenAsync(token, "/api/app-users")).StatusCode);
    }

    [Fact]
    public async Task TokenFromLogin_GrantsAccessToWriteEndpoints()
    {
        var token = await LoginAsync();
        var req = new HttpRequestMessage(HttpMethod.Post, "/api/app-users/query") { Content = JsonContent.Create(new { }) };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        Assert.Equal(HttpStatusCode.OK, (await _client.SendAsync(req)).StatusCode);
    }

    [Fact]
    public async Task CorsPreflight_FromAngularDevServer_SucceedsWithoutToken()
    {
        var req = new HttpRequestMessage(HttpMethod.Options, ProtectedUrl);
        req.Headers.Add("Origin", "http://localhost:4200");
        req.Headers.Add("Access-Control-Request-Method", "GET");
        req.Headers.Add("Access-Control-Request-Headers", "authorization");

        var res = await _client.SendAsync(req);

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Equal("http://localhost:4200", res.Headers.GetValues("Access-Control-Allow-Origin").Single());
    }

    // ---------- Rejected tokens ----------

    [Theory]
    [InlineData("not-a-jwt")]
    [InlineData("eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJoZWxlbiIsImV4cCI6NDEwMjQ0NDgwMH0.")] // alg=none, unsigned
    public async Task MalformedOrUnsignedToken_Returns401(string token)
        => Assert.Equal(HttpStatusCode.Unauthorized, (await GetWithTokenAsync(token)).StatusCode);

    [Fact]
    public async Task TokenSignedWithOtherKey_Returns401()
    {
        var token = MintToken("some-other-key-that-is-long-enough-123456", DateTime.UtcNow, DateTime.UtcNow.AddHours(1));
        Assert.Equal(HttpStatusCode.Unauthorized, (await GetWithTokenAsync(token)).StatusCode);
    }

    [Fact]
    public async Task TokenWithSysConfigKey_ButNotFromLogin_IsAccepted()
    {
        // sanity check for the negative tests: MintToken itself produces valid tokens with the right key
        var token = MintToken(FakeSysConfigRepository.SigningKey, DateTime.UtcNow, DateTime.UtcNow.AddHours(1));
        Assert.Equal(HttpStatusCode.OK, (await GetWithTokenAsync(token)).StatusCode);
    }

    [Fact]
    public async Task ExpiredToken_Returns401()
    {
        var issued = DateTime.UtcNow.AddHours(-25);
        var token = MintToken(FakeSysConfigRepository.SigningKey, issued, issued.AddHours(24));
        Assert.Equal(HttpStatusCode.Unauthorized, (await GetWithTokenAsync(token)).StatusCode);
    }

    [Fact]
    public async Task TokenSignedWithOtherHmacAlgorithm_Returns401()
    {
        var token = MintToken(FakeSysConfigRepository.SigningKey + new string('x', 40),
            DateTime.UtcNow, DateTime.UtcNow.AddHours(1), SecurityAlgorithms.HmacSha512);
        Assert.Equal(HttpStatusCode.Unauthorized, (await GetWithTokenAsync(token)).StatusCode);
    }

    [Fact]
    public async Task TamperedPayload_Returns401()
    {
        var parts = (await LoginAsync()).Split('.');
        var payload = Base64UrlEncoder.Decode(parts[1]).Replace("\"Admin\"", "\"Root\"");
        var tampered = $"{parts[0]}.{Base64UrlEncoder.Encode(payload)}.{parts[2]}";

        Assert.Equal(HttpStatusCode.Unauthorized, (await GetWithTokenAsync(tampered)).StatusCode);
    }

    // ---------- Key is read from SysConfig per request ----------

    [Fact]
    public async Task RotatingSysConfigKey_RevokesExistingTokens()
    {
        var token = await LoginAsync();
        Assert.Equal(HttpStatusCode.OK, (await GetWithTokenAsync(token)).StatusCode);

        _factory.SysConfig.Values["appConfig"] = """{ "symmetricSecurityKey": "rotated-signing-key-ABCDEFGHIJKLMNOPQRSTUV" }""";

        Assert.Equal(HttpStatusCode.Unauthorized, (await GetWithTokenAsync(token)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GetWithTokenAsync(await LoginAsync())).StatusCode);
    }

    [Fact]
    public async Task SigningKeyRemovedFromSysConfig_Returns401NotServerError()
    {
        var token = await LoginAsync();
        _factory.SysConfig.Values.Remove("appConfig");

        Assert.Equal(HttpStatusCode.Unauthorized, (await GetWithTokenAsync(token)).StatusCode);
    }
}
