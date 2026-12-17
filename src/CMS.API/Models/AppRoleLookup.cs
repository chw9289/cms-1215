namespace CMS.API.Models;

/// <summary>Slim AppRole item for dropdowns.</summary>
public class AppRoleLookup
{
    public int Pkid { get; set; }
    public string RoleId { get; set; } = string.Empty;
    public string RoleName { get; set; } = string.Empty;
}
