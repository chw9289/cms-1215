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
/// and the signed-in user's own profile (requires a JWT, like every other endpoint), plus the Admin-only
/// reset of another user's password to the default.
/// </summary>
[ApiController]
[Route("api/auth")]
public class AuthController(IAppUserRepository users, AccessTokenService tokens, DefaultPasswordHasher passwords)
    : ControllerBase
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

        var token = await tokens.CreateTokenAsync(
            credential.UserId, credential.UserName, credential.RoleIds, credential.PasswordUpdatedTime);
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
    /// and PasswordUpdatedTime = now (UTC), which ends every other session (their tokens carry the old password
    /// stamp); 200 with a new <see cref="LoginResponse"/> so this session carries on.
    /// </summary>
    [HttpPost("change-password")]
    [ProducesResponseType<LoginResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LoginResponse>> ChangePassword([FromBody] ChangePasswordRequest request)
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

        if (!await users.SetPasswordAsync(credential.UserId, DefaultPasswordHasher.ComputeHash(request.NewPassword!)))
            return NotFound();

        var updated = await users.GetCredentialAsync(credential.UserId);
        if (updated is null) return NotFound();
        var token = await tokens.CreateTokenAsync(updated.UserId, updated.UserName, updated.RoleIds, updated.PasswordUpdatedTime);
        if (token is null)
            return Problem(SigningKeyMissing, statusCode: StatusCodes.Status500InternalServerError);
        return Ok(new LoginResponse { UserId = updated.UserId, UserName = updated.UserName, AccessToken = token });
    }

    /// <summary>
    /// Admin only (<see cref="AuthPolicies.Admin"/>: 401 without a token, 403 without the Admin role, enforced
    /// before the body is read). Resets the AppUser with the body's UserId (trimmed, required; matched like the
    /// DB collation) to the default password: reads SysConfig appConfig.defaultPassword at request time, sets
    /// PasswordHash = SHA-256(defaultPassword) and PasswordUpdatedTime = now (UTC). Returns 204 with no body —
    /// no password or hash ever leaves the server. 400 missing UserId, 404 unknown user, 500 default password
    /// not configured (nothing changes on any failure). The target's existing tokens stop working (their password stamp no longer matches).
    /// </summary>
    [HttpPost("reset-password")]
    [Authorize(Policy = AuthPolicies.Admin)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest request)
    {
        var userId = request.UserId?.Trim();
        if (string.IsNullOrEmpty(userId))
            return PasswordError(nameof(ResetPasswordRequest.UserId), UserIdRequiredMessage);
        // A reset ends the target's sessions; for one's own account that would sign the Admin out mid-task.
        if (string.Equals(userId, User.FindFirst(AccessTokenService.UserIdClaim)?.Value, StringComparison.OrdinalIgnoreCase))
            return PasswordError(nameof(ResetPasswordRequest.UserId), AppUserMessages.ResetOwnPassword);

        var passwordHash = await passwords.GetDefaultPasswordHashAsync();
        if (passwordHash is null)
            return Problem(DefaultPasswordHasher.NotConfiguredMessage, statusCode: StatusCodes.Status500InternalServerError);

        return await users.SetPasswordAsync(userId, passwordHash) ? NoContent() : NotFound();
    }

    public const string UserIdRequiredMessage = "請指定使用者帳號 (UserId is required.)";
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
