namespace CMS.API.Models;

/// <summary>使用者 — search DTO. Every filter is optional; the date range is inclusive.</summary>
public class AppUserQuery
{
    /// <summary>LIKE on UserId, UserName.</summary>
    public string? Keyword { get; set; }
    public bool? IsActive { get; set; }

    /// <summary>Users assigned to this role (AppUserRole).</summary>
    public string? RoleId { get; set; }

    public DateOnly? PasswordUpdatedFrom { get; set; }
    public DateOnly? PasswordUpdatedTo { get; set; }
}
