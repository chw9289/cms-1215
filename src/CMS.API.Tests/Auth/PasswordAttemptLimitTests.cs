using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using CMS.API.Models;
using CMS.API.Services;
using CMS.API.Tests.Infrastructure;
using Microsoft.AspNetCore.Http;

namespace CMS.API.Tests.Auth;

/// <summary>
/// Login and change-password allow <see cref="Limit"/> attempts per client per window, then answer 429.
/// Login counts per client IP (the test server has one), change-password per signed-in user.
/// </summary>
public class PasswordAttemptLimitTests : IDisposable
{
    private const int Limit = 3;
    private const string Password = "S3cret!pw";

    private readonly CmsApiFactory _factory = new() { UseRealJwt = true, PasswordAttemptLimit = Limit };
    private readonly HttpClient _client;

    public PasswordAttemptLimitTests()
    {
        _client = _factory.CreateClient();
        _factory.UseKnownPassword("helen");
        _factory.UseKnownPassword("admin@example.com");
    }

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private Task<HttpResponseMessage> LoginAsync(string userId, string password)
        => _client.PostAsJsonAsync("/api/auth/login", new { userId, password });

    private async Task<string> TokenAsync(string userId)
    {
        var res = await LoginAsync(userId, Password);
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<LoginResponse>())!.AccessToken;
    }

    private Task<HttpResponseMessage> ChangePasswordAsync(string token, string current)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, "/api/auth/change-password")
        {
            Content = JsonContent.Create(new { currentPassword = current, newPassword = "N3w-Passw0rd", confirmPassword = "N3w-Passw0rd" }),
        };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return _client.SendAsync(req);
    }

    private static async Task AssertTooManyAsync(HttpResponseMessage res, int windowSeconds = 60)
    {
        Assert.Equal(HttpStatusCode.TooManyRequests, res.StatusCode);
        var retryAfter = res.Headers.RetryAfter?.Delta?.TotalSeconds;
        Assert.InRange(retryAfter ?? 0, 1, windowSeconds);
        using var body = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        Assert.Equal(PasswordAttemptLimits.TooManyMessage((int)retryAfter!), body.RootElement.GetProperty("message").GetString());
    }

    [Fact]
    public async Task Login_PastTheLimit_Is429EvenWithTheRightPassword()
    {
        for (var i = 0; i < Limit; i++)
            Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync("helen", "wrong-" + i)).StatusCode);

        var res = await LoginAsync("helen", Password);

        await AssertTooManyAsync(res);
    }

    [Fact]
    public async Task Login_CountsPerClientNotPerUserId()
    {
        for (var i = 0; i < Limit; i++) await LoginAsync($"guess-{i}", "wrong");

        await AssertTooManyAsync(await LoginAsync("admin@example.com", Password));
    }

    [Fact]
    public async Task Login_UnderTheLimit_SignsIn()
    {
        for (var i = 0; i < Limit - 1; i++) await LoginAsync("helen", "wrong-" + i);

        Assert.Equal(HttpStatusCode.OK, (await LoginAsync("helen", Password)).StatusCode);
    }

    [Fact]
    public async Task ChangePassword_PastTheLimit_Is429ForThatUserOnly()
    {
        var helen = await TokenAsync("helen");
        var admin = await TokenAsync("admin@example.com"); // 2 of the 3 login attempts of this client

        for (var i = 0; i < Limit; i++)
            Assert.Equal(HttpStatusCode.BadRequest, (await ChangePasswordAsync(helen, "wrong-" + i)).StatusCode);

        await AssertTooManyAsync(await ChangePasswordAsync(helen, Password));
        Assert.True(_factory.HasPassword(2, Password)); // nothing changed
        Assert.Equal(HttpStatusCode.BadRequest, (await ChangePasswordAsync(admin, "wrong")).StatusCode);
    }

    [Fact]
    public async Task OtherEndpoints_AreNotLimited()
    {
        var token = await TokenAsync("helen");
        for (var i = 0; i < Limit; i++) await LoginAsync("helen", "wrong");

        for (var i = 0; i < Limit + 2; i++)
        {
            var req = new HttpRequestMessage(HttpMethod.Get, "/api/menu-groups/mine");
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            Assert.Equal(HttpStatusCode.OK, (await _client.SendAsync(req)).StatusCode);
        }
    }

    [Fact]
    public void PartitionKey_IsTheSignedInUserElseTheClientIp()
    {
        var anonymous = new DefaultHttpContext();
        anonymous.Connection.RemoteIpAddress = IPAddress.Parse("203.0.113.7");
        Assert.Equal("ip:203.0.113.7", PasswordAttemptLimits.PartitionKey(anonymous));

        var signedIn = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(AccessTokenService.UserIdClaim, "Helen")], "test")),
        };
        signedIn.Connection.RemoteIpAddress = IPAddress.Parse("203.0.113.7");
        Assert.Equal("user:helen", PasswordAttemptLimits.PartitionKey(signedIn));

        Assert.Equal("ip:unknown", PasswordAttemptLimits.PartitionKey(new DefaultHttpContext()));
    }
}
