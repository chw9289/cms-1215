namespace CMS.API.Models;

/// <summary>角色 — search DTO.</summary>
public class AppRoleQuery
{
    /// <summary>LIKE on RoleId, RoleName.</summary>
    public string? Keyword { get; set; }
    public int? PermissionLevelFrom { get; set; }
    public int? PermissionLevelTo { get; set; }
}
