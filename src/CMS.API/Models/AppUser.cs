namespace CMS.API.Models;

/// <summary>使用者 — response model. PasswordHash is intentionally absent: it never leaves the server.</summary>
public class AppUser
{
    public int Pkid { get; set; }
    public string UserId { get; set; } = string.Empty;
    public string UserName { get; set; } = string.Empty;
    public bool IsActive { get; set; }

    /// <summary>UTC; set by the server on create and on reset-password.</summary>
    public DateTime? PasswordUpdatedTime { get; set; }

    /// <summary>Number of roles assigned to this user (AppUserRole subquery count).</summary>
    public int RoleCount { get; set; }

    /// <summary>Assigned RoleIds (n-n via AppUserRole); populated on GET by id only.</summary>
    public List<string> RoleIds { get; set; } = [];
}
