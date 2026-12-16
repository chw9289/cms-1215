namespace CMS.API.Models;

/// <summary>使用者 — search DTO. Every filter is optional.</summary>
public class AppUserQuery
{
    /// <summary>LIKE on UserId, UserName.</summary>
    public string? Keyword { get; set; }
    public bool? IsActive { get; set; }

    /// <summary>Users assigned to this role (AppUserRole).</summary>
    public string? RoleId { get; set; }

    /// <summary>
    /// PasswordUpdatedTime range as instants, [From, Before). PasswordUpdatedTime is stored in UTC while the user
    /// picks days in their own time zone, so the browser sends the start of the first day and the start of the
    /// day after the last one (e.g. <c>2026-03-05T16:00:00Z</c> for Taipei's 2026-03-06).
    /// </summary>
    public DateTimeOffset? PasswordUpdatedFrom { get; set; }
    public DateTimeOffset? PasswordUpdatedBefore { get; set; }
}
