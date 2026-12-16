using System.Security.Cryptography;
using System.Text;
using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>
/// Login (anonymous: the only endpoint outside the global "authenticated user" fallback policy)
/// and the signed-in user's own profile (requires a JWT, like every other endpoint).
/// </summary>
[ApiController]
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
    [AllowAnonymous]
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

    /// <summary>
    /// Updates the signed-in user's UserName (trimmed, required). The user is the JWT's <c>userId</c> claim —
    /// never a value from the body, which carries only UserName — so UserId, roles and IsActive cannot change here.
    /// The current token is not reissued: its <c>userName</c> claim stays as issued until the next login.
    /// </summary>
    [HttpPut("profile")]
    [ProducesResponseType<ProfileResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ProfileResponse>> UpdateProfile([FromBody] ProfileUpdateRequest request)
    {
        var userId = User.FindFirst(AccessTokenService.UserIdClaim)?.Value;
        if (string.IsNullOrEmpty(userId)) return Unauthorized();

        var userName = request.UserName?.Trim();
        if (string.IsNullOrEmpty(userName))
        {
            ModelState.AddModelError(nameof(ProfileUpdateRequest.UserName), "UserName is required.");
            return ValidationProblem(ModelState);
        }

        if (!await users.UpdateUserNameAsync(userId, userName)) return NotFound();
        return Ok(new ProfileResponse { UserId = userId, UserName = userName });
    }

    /// <summary>
    /// Changes the signed-in user's password (user = the JWT's <c>userId</c> claim, never the body). In order:
    /// the current password must hash (SHA-256) to the stored PasswordHash, the new password must pass
    /// <see cref="PasswordPolicy"/>, and the confirmation must match. Any failure is a 400 validation problem
    /// keyed by the offending field, and nothing changes. A wrong current password is 400, not 401, so the
    /// client does not mistake it for an expired session and sign out. On success PasswordHash = SHA-256(new)
    /// and PasswordUpdatedTime = now (UTC); 204. The current token stays valid.
    /// </summary>
    [HttpPost("change-password")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
    {
        var userId = User.FindFirst(AccessTokenService.UserIdClaim)?.Value;
        if (string.IsNullOrEmpty(userId)) return Unauthorized();

        var credential = await users.GetCredentialAsync(userId);
        if (credential is null) return NotFound();

        if (string.IsNullOrEmpty(request.CurrentPassword)
            || !HashEquals(credential.PasswordHash, DefaultPasswordHasher.ComputeHash(request.CurrentPassword)))
            return PasswordError(nameof(ChangePasswordRequest.CurrentPassword), CurrentPasswordIncorrectMessage);

        if (!PasswordPolicy.IsComplex(request.NewPassword))
            return PasswordError(nameof(ChangePasswordRequest.NewPassword), PasswordPolicy.ComplexityMessage);

        if (!string.Equals(request.NewPassword, request.ConfirmPassword, StringComparison.Ordinal))
            return PasswordError(nameof(ChangePasswordRequest.ConfirmPassword), PasswordMismatchMessage);

        if (!await users.ChangePasswordAsync(credential.UserId, DefaultPasswordHasher.ComputeHash(request.NewPassword!)))
            return NotFound();
        return NoContent();
    }

    public const string CurrentPasswordIncorrectMessage = "目前密碼不正確 (Current password is incorrect.)";
    public const string PasswordMismatchMessage = "新密碼與確認新密碼不一致 (New password and confirmation do not match.)";

    private ActionResult PasswordError(string field, string message)
    {
        ModelState.AddModelError(field, message);
        return ValidationProblem(ModelState);
    }

    private UnauthorizedObjectResult InvalidCredentials() => Unauthorized(new { message = InvalidCredentialsMessage });

    /// <summary>Constant-time compare of hex hashes, ignoring hex letter case in the stored value.</summary>
    private static bool HashEquals(string storedHash, string suppliedHash)
        => CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(storedHash.Trim().ToLowerInvariant()),
            Encoding.UTF8.GetBytes(suppliedHash));
}
