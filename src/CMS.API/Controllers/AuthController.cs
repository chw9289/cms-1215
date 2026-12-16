using System.Security.Cryptography;
using System.Text;
using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>Anonymous: the only controller outside the global "authenticated user" fallback policy.</summary>
[ApiController]
[AllowAnonymous]
[Route("api/auth")]
public class AuthController(IAppUserRepository users, AccessTokenService tokens) : ControllerBase
{
    public const string InvalidCredentialsMessage = "Invalid credentials";
    private const string SigningKeyMissing =
        "JWT 簽章金鑰未設定或長度不足（SysConfig appConfig.symmetricSecurityKey，至少 32 bytes）";

    /// <summary>
    /// Checks UserId (exact, case-sensitive), IsActive = 1 and PasswordHash = SHA-256(password).
    /// Any failure returns the same 401 so the caller cannot tell which check failed.
    /// </summary>
    [HttpPost("login")]
    [ProducesResponseType<LoginResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<LoginResponse>> Login([FromBody] LoginRequest request)
    {
        if (string.IsNullOrEmpty(request.UserId) || string.IsNullOrEmpty(request.Password))
            return InvalidCredentials();

        var credential = await users.GetCredentialAsync(request.UserId);
        // Hash even when the user is unknown so response time does not reveal whether the UserId exists.
        var suppliedHash = DefaultPasswordHasher.ComputeHash(request.Password);

        if (credential is null
            || !string.Equals(credential.UserId, request.UserId, StringComparison.Ordinal)
            || !credential.IsActive
            || !HashEquals(credential.PasswordHash, suppliedHash))
            return InvalidCredentials();

        var token = await tokens.CreateTokenAsync(credential.UserId, credential.UserName, credential.RoleIds);
        if (token is null)
            return Problem(SigningKeyMissing, statusCode: StatusCodes.Status500InternalServerError);

        return Ok(new LoginResponse
        {
            UserId = credential.UserId,
            UserName = credential.UserName,
            AccessToken = token,
        });
    }

    private UnauthorizedObjectResult InvalidCredentials() => Unauthorized(new { message = InvalidCredentialsMessage });

    /// <summary>Constant-time compare of hex hashes, ignoring hex letter case in the stored value.</summary>
    private static bool HashEquals(string storedHash, string suppliedHash)
        => CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(storedHash.Trim().ToLowerInvariant()),
            Encoding.UTF8.GetBytes(suppliedHash));
}
