namespace CMS.API.Models;

/// <summary>Server-only login record (includes PasswordHash). Never serialize this to a response.</summary>
public class AppUserCredential
{
    public string UserId { get; set; } = string.Empty;
    public string UserName { get; set; } = string.Empty;
    public bool IsActive { get; set; }
    public string PasswordHash { get; set; } = string.Empty;
    /// <summary>When the password last changed (UTC); its value is the token's password stamp.</summary>
    public DateTime? PasswordUpdatedTime { get; set; }
    public List<string> RoleIds { get; set; } = [];
}
