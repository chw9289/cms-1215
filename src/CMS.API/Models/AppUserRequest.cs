using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>使用者 — write DTO for create / update.
/// Has no PasswordHash / PasswordUpdatedTime: those are server-managed only.</summary>
public class AppUserRequest
{
    /// <summary>Ignored on create; identifies the row on update.</summary>
    public int Pkid { get; set; }

    /// <summary>Natural key (FK target of AppUserRole). Set on create; immutable on update.</summary>
    [Required, StringLength(200)]
    public string UserId { get; set; } = string.Empty;

    [Required, StringLength(200)]
    public string UserName { get; set; } = string.Empty;

    /// <summary>DB default DF_AppUser_IsActive = 1.</summary>
    public bool IsActive { get; set; } = true;

    /// <summary>Assigned RoleIds (n-n via AppUserRole).</summary>
    public List<string> RoleIds { get; set; } = [];
}
