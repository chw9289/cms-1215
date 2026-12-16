namespace CMS.API.Models;

/// <summary>
/// POST /api/auth/reset-password body (Admin only): just the target AppUser's UserId. No password or hash is
/// ever sent or returned — the server sets PasswordHash to SHA-256 of SysConfig appConfig.defaultPassword.
/// </summary>
public class ResetPasswordRequest
{
    public string? UserId { get; set; }
}
