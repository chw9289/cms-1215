using System.Security.Claims;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

namespace CMS.API.Services;

/// <summary>
/// Bearer validation for tokens issued by <see cref="AccessTokenService"/>.
/// The validation key is the same SysConfig <c>appConfig.symmetricSecurityKey</c>, read per request
/// (only when a Bearer header is present), so rotating the key in the database revokes older tokens at once.
/// Each valid token is then checked against the database: a deleted or deactivated user is refused (401), and the
/// role claims are replaced by the user's current roles, so demoting or promoting a user takes effect at once.
/// A token issued before the user's last password change or reset is refused too.
/// </summary>
public static class JwtBearerSetup
{
    private static readonly object SigningKeyItem = new();

    public static void Configure(JwtBearerOptions options, IHttpContextAccessor httpContextAccessor)
    {
        // Keep the short claim names from the token ("role", "userName", "sub") as-is.
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = false,   // tokens carry no iss / aud
            ValidateAudience = false,
            ValidateLifetime = true,
            RequireExpirationTime = true,
            RequireSignedTokens = true,
            ValidateIssuerSigningKey = true,
            ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
            ClockSkew = TimeSpan.FromMinutes(1),
            NameClaimType = AccessTokenService.UserNameClaim,
            RoleClaimType = AccessTokenService.RoleClaim,
            // The resolver is synchronous, so the key is loaded asynchronously in OnMessageReceived first.
            IssuerSigningKeyResolver = (_, _, _, _) =>
                httpContextAccessor.HttpContext?.Items[SigningKeyItem] is SecurityKey key ? [key] : [],
        };
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = async context =>
            {
                var header = context.Request.Headers.Authorization.ToString();
                if (!header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) return;

                var tokens = context.HttpContext.RequestServices.GetRequiredService<AccessTokenService>();
                if (await tokens.GetSigningKeyAsync() is { } key)
                    context.HttpContext.Items[SigningKeyItem] = key;
                // No usable key → resolver returns nothing → token rejected with 401.
            },
            OnTokenValidated = RefreshFromDatabaseAsync,
        };
    }

    /// <summary>The token says who the caller is; the database says whether they may still act, and with which roles.</summary>
    public static async Task RefreshFromDatabaseAsync(TokenValidatedContext context)
    {
        var identity = context.Principal?.Identity as ClaimsIdentity;
        var userId = identity?.FindFirst(AccessTokenService.UserIdClaim)?.Value;
        var users = context.HttpContext.RequestServices.GetRequiredService<IAppUserRepository>();
        var user = userId is null ? null : await users.GetCredentialAsync(userId);
        if (identity is null || user is null || !user.IsActive)
        {
            context.Fail("The user no longer exists or is inactive.");
            return;
        }
        if (identity.FindFirst(AccessTokenService.PasswordStampClaim)?.Value
            != AccessTokenService.PasswordStamp(user.PasswordUpdatedTime))
        {
            context.Fail("The password has changed since this token was issued.");
            return;
        }

        foreach (var claim in identity.FindAll(AccessTokenService.RoleClaim).ToList()) identity.RemoveClaim(claim);
        identity.AddClaims(user.RoleIds.Select(r => new Claim(AccessTokenService.RoleClaim, r)));
    }
}
