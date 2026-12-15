namespace CMS.API.Models;

/// <summary>角色 — response model.</summary>
public class AppRole
{
    public int Pkid { get; set; }
    public string RoleId { get; set; } = string.Empty;
    public string RoleName { get; set; } = string.Empty;
    public int PermissionLevel { get; set; }
    public string? Description { get; set; }

    /// <summary>Number of users assigned to this role (AppUserRole subquery count).</summary>
    public int UserCount { get; set; }

    /// <summary>Assigned UserIds (n-n via AppUserRole); populated on GET by id only.</summary>
    public List<string> UserIds { get; set; } = [];
}
