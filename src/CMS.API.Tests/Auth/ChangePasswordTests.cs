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
/// POST /api/auth/change-password through the real JWT pipeline: the user is whoever the token says (helen),
/// never a userId in the body. Each test gets a fresh factory (and fresh in-memory data).
/// </summary>
public class ChangePasswordTests : IDisposable
{
    private const string Url = "/api/auth/change-password";
    private const string CurrentPassword = "S3cret!pw";
    private const string NewPassword = "N3w-Passw0rd";
    private const int HelenPkid = 2;

    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };
    private readonly HttpClient _client;
    private readonly DateTime? _originalUpdatedTime;

    public ChangePasswordTests()
    {
        _client = _factory.CreateClient();
        // Seed: admin@example.com (pkid 1), helen (pkid 2, active), jenny (pkid 3, inactive).
        _factory.AppUsers.SetPasswordHash("helen", DefaultPasswordHasher.ComputeHash(CurrentPassword));
        _originalUpdatedTime = _factory.AppUsers.GetByIdAsync(HelenPkid).Result!.PasswordUpdatedTime;
    }

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private async Task<string> LoginAsHelenAsync(string password = CurrentPassword)
    {
        var res = await _client.PostAsJsonAsync("/api/auth/login", new { userId = "helen", password });
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<LoginResponse>())!.AccessToken;
    }

    private async Task<HttpResponseMessage> PostAsync(object body, string? token = null)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, Url) { Content = JsonContent.Create(body) };
        token ??= await LoginAsHelenAsync();
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await _client.SendAsync(req);
    }

    private static object Body(string? current = CurrentPassword, string? next = NewPassword, string? confirm = null)
        => new { currentPassword = current, newPassword = next, confirmPassword = confirm ?? next };

    private string HelenHash => _factory.AppUsers.GetPasswordHash(HelenPkid)!;

    private async Task AssertUnchangedAsync()
    {
        Assert.Equal(DefaultPasswordHasher.ComputeHash(CurrentPassword), HelenHash);
        Assert.Equal(_originalUpdatedTime, (await _factory.AppUsers.GetByIdAsync(HelenPkid))!.PasswordUpdatedTime);
    }

    /// <summary>Asserts a 400 validation problem whose only error is <paramref name="message"/> on <paramref name="field"/>.</summary>
    private static async Task AssertValidationErrorAsync(HttpResponseMessage res, string field, string message)
    {
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var errors = doc.RootElement.GetProperty("errors");
        var property = Assert.Single(errors.EnumerateObject());
        Assert.Equal(field, property.Name);
        Assert.Equal([message], property.Value.EnumerateArray().Select(e => e.GetString()));
    }

    [Fact]
    public async Task ChangePassword_Valid_SetsSha256OfNewPasswordAndUpdatesTime()
    {
        var before = DateTime.UtcNow;

        var res = await PostAsync(Body());

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal(DefaultPasswordHasher.ComputeHash(NewPassword), HelenHash);
        // SHA-256("N3w-Passw0rd"), independently of the helper used above.
        Assert.Equal(Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData("N3w-Passw0rd"u8)), HelenHash);
        var updated = (await _factory.AppUsers.GetByIdAsync(HelenPkid))!.PasswordUpdatedTime;
        Assert.NotNull(updated);
        Assert.InRange(updated.Value, before, DateTime.UtcNow);

        // Other users are untouched.
        Assert.Equal("seed-hash-1", _factory.AppUsers.GetPasswordHash(1));
        Assert.Equal("seed-hash-3", _factory.AppUsers.GetPasswordHash(3));
    }

    [Fact]
    public async Task ChangePassword_Valid_NewPasswordLogsInAndOldOneNoLonger()
    {
        (await PostAsync(Body())).EnsureSuccessStatusCode();

        var oldLogin = await _client.PostAsJsonAsync("/api/auth/login", new { userId = "helen", password = CurrentPassword });
        Assert.Equal(HttpStatusCode.Unauthorized, oldLogin.StatusCode);
        Assert.False(string.IsNullOrEmpty(await LoginAsHelenAsync(NewPassword)));
    }

    [Fact]
    public async Task ChangePassword_ResponseCarriesNoHash()
    {
        var res = await PostAsync(Body());

        var text = await res.Content.ReadAsStringAsync();
        Assert.DoesNotContain(HelenHash, text);
        Assert.DoesNotContain(DefaultPasswordHasher.ComputeHash(NewPassword), text, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task ChangePassword_ReturnsANewToken_ThatWorks_WhileOtherSessionsEnd()
    {
        var otherSession = await LoginAsHelenAsync();
        var thisSession = await LoginAsHelenAsync();

        var res = await PostAsync(Body(), thisSession);
        var renewed = (await res.Content.ReadFromJsonAsync<LoginResponse>())!;

        Assert.Equal("helen", renewed.UserId);
        Assert.Equal(HttpStatusCode.OK, (await GetProfileProbeAsync(renewed.AccessToken)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await GetProfileProbeAsync(thisSession)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await GetProfileProbeAsync(otherSession)).StatusCode);
    }

    [Fact]
    public async Task ResetPassword_EndsTheTargetsSessions()
    {
        var helen = await LoginAsHelenAsync();
        _factory.UseKnownPassword("admin@example.com");
        var admin = await _client.LoginAsync("admin@example.com");

        var reset = await _client.SendAsync(HttpMethod.Post, "/api/auth/reset-password", admin, new { userId = "helen" });

        Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await GetProfileProbeAsync(helen)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GetProfileProbeAsync(admin)).StatusCode);
    }

    /// <summary>Any authenticated GET: is this token still accepted?</summary>
    private Task<HttpResponseMessage> GetProfileProbeAsync(string token)
        => _client.SendAsync(HttpMethod.Get, "/api/menu-groups/mine", token);

    [Theory]
    [InlineData("wrong-Passw0rd")]
    [InlineData("s3cret!pw")]   // case matters
    [InlineData("")]
    [InlineData(null)]
    public async Task ChangePassword_WrongCurrentPassword_Returns400AndChangesNothing(string? current)
    {
        var res = await PostAsync(Body(current: current));

        await AssertValidationErrorAsync(res, "CurrentPassword", AuthController.CurrentPasswordIncorrectMessage);
        await AssertUnchangedAsync();
    }

    [Fact]
    public async Task ChangePassword_WrongCurrentPassword_ChecksTheJwtUserNotABodyUserId()
    {
        // jenny's own password, with her userId in the body: still checked against helen (the token user).
        _factory.AppUsers.SetPasswordHash("jenny", DefaultPasswordHasher.ComputeHash("Jenny!pw1"));

        var res = await PostAsync(new { userId = "jenny", currentPassword = "Jenny!pw1", newPassword = NewPassword, confirmPassword = NewPassword });

        await AssertValidationErrorAsync(res, "CurrentPassword", AuthController.CurrentPasswordIncorrectMessage);
        await AssertUnchangedAsync();
        Assert.Equal(DefaultPasswordHasher.ComputeHash("Jenny!pw1"), _factory.AppUsers.GetPasswordHash(3));
    }

    [Fact]
    public async Task ChangePassword_CorrectCurrentWithBodyUserId_ChangesOnlyTheJwtUser()
    {
        var res = await PostAsync(new { userId = "jenny", pkid = 3, currentPassword = CurrentPassword, newPassword = NewPassword, confirmPassword = NewPassword });

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal(DefaultPasswordHasher.ComputeHash(NewPassword), HelenHash);
        Assert.Equal("seed-hash-3", _factory.AppUsers.GetPasswordHash(3));
    }

    [Theory]
    [InlineData("Ab1!xyz")]       // 7 chars, all 4 classes: too short
    [InlineData("Aa1!")]
    [InlineData("abcdefgh")]      // 1 class
    [InlineData("abcdefgh123")]   // 2 classes: lower + digit
    [InlineData("ABCDEFGH!!")]    // 2 classes: upper + symbol
    [InlineData("abcdEFGH")]      // 2 classes: lower + upper
    [InlineData("12345678!@")]    // 2 classes: digit + symbol
    [InlineData("abcd 1234")]     // space is not a symbol: 2 classes
    [InlineData("密碼密碼abc123")] // non-ASCII counts toward no class: 2 classes
    [InlineData("")]
    [InlineData(null)]
    public async Task ChangePassword_NewPasswordNotComplex_Returns400WithBilingualMessage(string? newPassword)
    {
        var res = await PostAsync(Body(next: newPassword));

        await AssertValidationErrorAsync(res, "NewPassword", PasswordPolicy.ComplexityMessage);
        await AssertUnchangedAsync();
    }

    [Fact]
    public async Task ChangePassword_ComplexityMessage_IsBilingual()
    {
        var res = await PostAsync(Body(next: "short"));

        var text = await res.Content.ReadAsStringAsync();
        Assert.Contains("密碼長度至少需 8 碼，且內容須至少包含四種字元的其中三種：大寫英文／小寫英文／數字／符號", text);
        Assert.Contains("Password must be at least 8 characters and contain at least 3 of the 4 classes", text);
    }

    [Theory]
    [InlineData("abcdef1!")]      // exactly 8: lower + digit + symbol
    [InlineData("ABCDEF1!")]      // upper + digit + symbol
    [InlineData("Abcdefgh1")]     // upper + lower + digit
    [InlineData("Abcdefg!")]      // upper + lower + symbol
    [InlineData("Ab1!Ab1!Ab1!")]  // all four
    [InlineData("pass word 1A")]  // spaces allowed: upper + lower + digit
    public async Task ChangePassword_NewPasswordMeetsPolicy_IsAccepted(string newPassword)
    {
        var res = await PostAsync(Body(next: newPassword));

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal(DefaultPasswordHasher.ComputeHash(newPassword), HelenHash);
    }

    [Theory]
    [InlineData("N3w-Passw0rd!")]
    [InlineData("n3w-passw0rd")]   // differs only in case
    [InlineData("N3w-Passw0rd ")]  // trailing space: not trimmed
    [InlineData("")]
    public async Task ChangePassword_ConfirmMismatch_Returns400AndChangesNothing(string confirm)
    {
        var res = await PostAsync(Body(confirm: confirm));

        await AssertValidationErrorAsync(res, "ConfirmPassword", AuthController.PasswordMismatchMessage);
        await AssertUnchangedAsync();
    }

    [Fact]
    public async Task ChangePassword_ConfirmMissing_Returns400AndChangesNothing()
    {
        var res = await PostAsync(new { currentPassword = CurrentPassword, newPassword = NewPassword });

        await AssertValidationErrorAsync(res, "ConfirmPassword", AuthController.PasswordMismatchMessage);
        await AssertUnchangedAsync();
    }

    [Fact]
    public async Task ChangePassword_CurrentPasswordIsCheckedFirst()
    {
        // Wrong current + weak new + mismatch: only the current-password error is reported.
        var res = await PostAsync(Body(current: "nope", next: "weak", confirm: "other"));

        await AssertValidationErrorAsync(res, "CurrentPassword", AuthController.CurrentPasswordIncorrectMessage);
        await AssertUnchangedAsync();
    }

    [Fact]
    public async Task ChangePassword_WithoutToken_Returns401AndChangesNothing()
    {
        var res = await _client.PostAsJsonAsync(Url, Body());

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        await AssertUnchangedAsync();
    }

    [Fact]
    public async Task ChangePassword_UserDeletedAfterLogin_Returns401()
    {
        var token = await LoginAsHelenAsync();
        await _factory.AppUsers.DeleteAsync(HelenPkid);

        var res = await PostAsync(Body(), token);

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }
}
