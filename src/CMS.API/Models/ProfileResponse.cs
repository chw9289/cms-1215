namespace CMS.API.Models;

/// <summary>The signed-in user's profile after PUT /api/auth/profile.</summary>
public class ProfileResponse
{
    public string UserId { get; set; } = string.Empty;
    public string UserName { get; set; } = string.Empty;
}
