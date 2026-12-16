using System.Security.Claims;
using System.Text.Encodings.Web;
using CMS.API.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CMS.API.Tests.Infrastructure;

/// <summary>
/// Signs every request in as a fixed admin user, so feature tests exercise endpoints without minting JWTs
/// (and keep working when a test rewrites SysConfig appConfig). Real JWT validation is covered by
/// tests that build <see cref="CmsApiFactory"/> with <c>UseRealJwt = true</c>.
/// </summary>
public class TestAuthHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "Test";
    public const string UserId = "test-user";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var identity = new ClaimsIdentity(
        [
            new Claim("sub", UserId),
            new Claim(AccessTokenService.UserIdClaim, UserId),
            new Claim(AccessTokenService.UserNameClaim, "Test User"),
            new Claim(AccessTokenService.RoleClaim, "Admin"),
        ], SchemeName, AccessTokenService.UserNameClaim, AccessTokenService.RoleClaim);
        return Task.FromResult(AuthenticateResult.Success(
            new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName)));
    }
}
