using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Services;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.Auth;

/// <summary>
/// Passwords stored before salting (unsalted SHA-256 hex) keep working, and the first successful login replaces
/// them with a salted hash without ending any session.
/// </summary>
public class LegacyPasswordHashTests : IDisposable
{
    private const string Password = "S3cret!pw";
    private const int HelenPkid = 2;
    private static readonly string LegacyHash = PasswordHasher.LegacySha256Hex(Password);

    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };
    private readonly HttpClient _client;

    public LegacyPasswordHashTests()
    {
        _client = _factory.CreateClient();
        _factory.AppUsers.SetPasswordHash("helen", LegacyHash);
    }

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private Task<HttpResponseMessage> LoginAsync(string password)
        => _client.PostAsJsonAsync("/api/auth/login", new { userId = "helen", password });

    private string? StoredHash => _factory.AppUsers.GetPasswordHash(HelenPkid);
    private DateTime? UpdatedTime => _factory.AppUsers.GetByIdAsync(HelenPkid).Result!.PasswordUpdatedTime;

    [Fact]
    public async Task Login_OldHash_SignsInAndStoresASaltedHashOfTheSamePassword()
    {
        var updatedBefore = UpdatedTime;

        var res = await LoginAsync(Password);

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.StartsWith("pbkdf2-sha256$", StoredHash);
        Assert.True(_factory.HasPassword(HelenPkid, Password));
        Assert.Equal(updatedBefore, UpdatedTime); // the password did not change: 密碼更新時間 stays, no session ends
    }

    [Fact]
    public async Task Login_OldHash_TokenIssuedBeforeTheUpgradeStillWorks()
    {
        var first = (await (await LoginAsync(Password)).Content.ReadFromJsonAsync<LoginResponse>())!.AccessToken;
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(Password)).StatusCode); // now against the new hash

        var req = new HttpRequestMessage(HttpMethod.Get, "/api/menu-groups/mine");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", first);
        Assert.Equal(HttpStatusCode.OK, (await _client.SendAsync(req)).StatusCode);
    }

    [Fact]
    public async Task Login_OldHash_WrongPassword_Is401AndLeavesTheHash()
    {
        var res = await LoginAsync("wrong-Passw0rd");

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        Assert.Equal(LegacyHash, StoredHash);
    }

    [Fact]
    public async Task Login_OldHashInUpperCaseHex_StillSignsIn()
    {
        _factory.AppUsers.SetPasswordHash("helen", LegacyHash.ToUpperInvariant());

        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(Password)).StatusCode);
    }

    [Fact]
    public async Task Login_FewerIterationsThanNow_IsUpgradedToo()
    {
        _factory.AppUsers.SetPasswordHash("helen", new PasswordHasher(iterations: 10).Hash(Password));

        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(Password)).StatusCode);
        Assert.StartsWith($"pbkdf2-sha256${_factory.Hasher.Iterations}$", StoredHash);
    }

    [Fact]
    public async Task Login_CurrentHash_IsNotRewritten()
    {
        var current = _factory.Hasher.Hash(Password);
        _factory.AppUsers.SetPasswordHash("helen", current);

        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(Password)).StatusCode);
        Assert.Equal(current, StoredHash);
    }

    [Fact]
    public async Task UpgradeAfterAPasswordChange_DoesNotOverwriteTheNewPassword()
    {
        var changed = _factory.Hasher.Hash("Changed-Passw0rd");
        _factory.AppUsers.SetPasswordHash("helen", changed);

        // What login does when it proved the old hash, if the password changed in between:
        await _factory.AppUsers.UpgradePasswordHashAsync("helen", LegacyHash, _factory.Hasher.Hash(Password));

        Assert.Equal(changed, StoredHash);
    }

    [Fact]
    public async Task ChangePassword_OldHashForTheCurrentPassword_IsAccepted()
    {
        // Sign in, then put the old-format hash back, as if the account was never upgraded.
        var token = (await (await LoginAsync(Password)).Content.ReadFromJsonAsync<LoginResponse>())!.AccessToken;
        _factory.AppUsers.SetPasswordHash("helen", LegacyHash);
        var req = new HttpRequestMessage(HttpMethod.Post, "/api/auth/change-password")
        {
            Content = JsonContent.Create(new { currentPassword = Password, newPassword = "N3w-Passw0rd", confirmPassword = "N3w-Passw0rd" }),
        };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var res = await _client.SendAsync(req);

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.True(_factory.HasPassword(HelenPkid, "N3w-Passw0rd"));
        Assert.StartsWith("pbkdf2-sha256$", StoredHash);
    }
}
