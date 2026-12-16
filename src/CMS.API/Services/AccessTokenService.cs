using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using CMS.API.Repositories;
using Microsoft.IdentityModel.Tokens;

namespace CMS.API.Services;

/// <summary>
/// Issues HS256-signed JWT access tokens. The signing secret is read on every call from
/// <c>SysConfig</c> row <c>configKey = 'appConfig'</c>, JSON property <c>symmetricSecurityKey</c> (UTF-8 bytes).
/// </summary>
public class AccessTokenService(ISysConfigRepository sysConfig)
{
    public const string ConfigKey = "appConfig";
    public const string KeyProperty = "symmetricSecurityKey";
    public const string UserIdClaim = "userId";
    public const string UserNameClaim = "userName";
    public const string RoleClaim = "role";

    /// <summary>
    /// The user's PasswordUpdatedTime when the token was issued. A token whose stamp no longer matches the
    /// database (the password was changed or reset since) is refused, so a password change ends other sessions.
    /// </summary>
    public const string PasswordStampClaim = "pwdStamp";

    public static string PasswordStamp(DateTime? passwordUpdatedTime) => (passwordUpdatedTime?.Ticks ?? 0).ToString();

    /// <summary>HS256 needs a key of at least 256 bits.</summary>
    public const int MinKeyBytes = 32;

    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(24);

    /// <summary>The signed JWT, or null when the signing key is missing or shorter than <see cref="MinKeyBytes"/>.</summary>
    public async Task<string?> CreateTokenAsync(
        string userId, string userName, IEnumerable<string> roleIds, DateTime? passwordUpdatedTime)
    {
        var signingKey = await GetSigningKeyAsync();
        if (signingKey is null) return null;

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, userId),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N")),
            new(UserIdClaim, userId),
            new(UserNameClaim, userName),
            new(PasswordStampClaim, PasswordStamp(passwordUpdatedTime)),
        };
        claims.AddRange(roleIds
            .Where(r => !string.IsNullOrWhiteSpace(r))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(r => new Claim(RoleClaim, r)));

        var now = DateTime.UtcNow;
        var descriptor = new SecurityTokenDescriptor
        {
            Subject = new ClaimsIdentity(claims),
            IssuedAt = now,
            NotBefore = now,
            Expires = now.Add(Lifetime),
            SigningCredentials = new SigningCredentials(signingKey, SecurityAlgorithms.HmacSha256),
        };
        return new JwtSecurityTokenHandler().CreateEncodedJwt(descriptor);
    }

    /// <summary>The current signing / validation key from SysConfig (read on every call), or null when not usable.</summary>
    public async Task<SymmetricSecurityKey?> GetSigningKeyAsync()
        => TryReadSigningKey(await sysConfig.GetValueAsync(ConfigKey), out var keyBytes)
            ? new SymmetricSecurityKey(keyBytes)
            : null;

    /// <summary>Reads <c>symmetricSecurityKey</c> from the appConfig JSON; false when missing, blank, too short or malformed.</summary>
    public static bool TryReadSigningKey(string? configJson, out byte[] key)
    {
        key = [];
        if (string.IsNullOrWhiteSpace(configJson)) return false;
        try
        {
            using var doc = JsonDocument.Parse(configJson);
            if (doc.RootElement.ValueKind == JsonValueKind.Object
                && doc.RootElement.TryGetProperty(KeyProperty, out var value)
                && value.ValueKind == JsonValueKind.String
                && !string.IsNullOrWhiteSpace(value.GetString()))
            {
                var bytes = Encoding.UTF8.GetBytes(value.GetString()!);
                if (bytes.Length < MinKeyBytes) return false;
                key = bytes;
                return true;
            }
        }
        catch (JsonException)
        {
            // malformed config → treated as not configured
        }
        return false;
    }
}
