namespace CMS.API.Models;

/// <summary>
/// POST /api/auth/change-password body. Carries only plain-text passwords over HTTPS: the user is the JWT's
/// <c>userId</c> claim, and no password hash is ever accepted from or returned to the client.
/// All fields are checked by the controller (not by attributes) so each failure gets its own message.
/// </summary>
public class ChangePasswordRequest
{
    public string? CurrentPassword { get; set; }
    public string? NewPassword { get; set; }
    public string? ConfirmPassword { get; set; }
}
