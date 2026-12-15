using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>角色 — write DTO for create / update.</summary>
public class AppRoleRequest
{
    /// <summary>Ignored on create; identifies the row on update.</summary>
    public int Pkid { get; set; }

    /// <summary>Natural key. Set on create; immutable on update.</summary>
    [Required, StringLength(200)]
    public string RoleId { get; set; } = string.Empty;

    [Required, StringLength(200)]
    public string RoleName { get; set; } = string.Empty;

    public int PermissionLevel { get; set; } = 100;

    [StringLength(400)]
    public string? Description { get; set; }

    /// <summary>Assigned UserIds (n-n via AppUserRole).</summary>
    public List<string> UserIds { get; set; } = [];
}
