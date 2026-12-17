using System.Buffers.Text;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace CMS.API.Services;

/// <summary>
/// Personal API keys (AppUserApiKey), sent in the <see cref="HeaderName"/> header. Only endpoints that name
/// <see cref="SchemeName"/> in <c>[Authorize(AuthenticationSchemes = ...)]</c> accept them (today only
/// <c>PUT /api/token-usage-reports/{sessionId}</c>); everything else keeps the JWT default scheme, so a key can't read anything.
/// </summary>
public static class ApiKeyAuthentication
{
    public const string SchemeName = "ApiKey";
    public const string HeaderName = "X-Api-Key";
    /// <summary>Claim holding the AppUserApiKey pkid the request was authenticated with.</summary>
    public const string ApiKeyIdClaim = "apiKeyId";

    public const string KeyPrefix = "cms_";
    public const int DisplayPrefixLength = 12;
    public const int MaxActiveKeysPerUser = 10;

    /// <summary>A new key: "cms_" + 32 random bytes, base64url without padding.</summary>
    public static string NewKey() => KeyPrefix + Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));

    /// <summary>What is stored and looked up: SHA-256 of the key, lowercase hex (64 chars).</summary>
    public static string Hash(string key) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(key)));

    public static string DisplayPrefix(string key) => key[..Math.Min(DisplayPrefixLength, key.Length)];
}

public class ApiKeyAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder,
    IApiKeyRepository keys, IAppUserRepository users)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var key = Request.Headers[ApiKeyAuthentication.HeaderName].ToString();
        if (string.IsNullOrWhiteSpace(key)) return AuthenticateResult.NoResult();

        var credential = await keys.FindByHashAsync(ApiKeyAuthentication.Hash(key.Trim()));
        if (credential is null) return AuthenticateResult.Fail("Unknown API key.");
        if (credential.RevokedAt is not null) return AuthenticateResult.Fail("The API key has been revoked.");

        var user = await users.GetCredentialAsync(credential.UserId);
        if (user is null || !user.IsActive) return AuthenticateResult.Fail("The user no longer exists or is inactive.");

        var identity = new ClaimsIdentity(
        [
            new Claim(AccessTokenService.UserIdClaim, user.UserId),
            new Claim(AccessTokenService.UserNameClaim, user.UserName),
            new Claim(ApiKeyAuthentication.ApiKeyIdClaim, credential.Pkid.ToString()),
        ], Scheme.Name, AccessTokenService.UserNameClaim, AccessTokenService.RoleClaim);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name));
    }
}
