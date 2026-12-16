namespace CMS.API.Models;

/// <summary>POST /api/auth/login body. Both fields nullable so a missing value yields the generic 401, not a 400.</summary>
public class LoginRequest
{
    public string? UserId { get; set; }
    public string? Password { get; set; }
}
