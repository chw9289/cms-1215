using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

namespace CMS.API.Services;

/// <summary>
/// Bearer validation for tokens issued by <see cref="AccessTokenService"/>.
/// The validation key is the same SysConfig <c>appConfig.symmetricSecurityKey</c>, read per request
/// (only when a Bearer header is present), so rotating the key in the database revokes older tokens at once.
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
        };
    }
}
