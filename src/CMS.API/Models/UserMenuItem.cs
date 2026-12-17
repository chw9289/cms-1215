namespace CMS.API.Models;

/// <summary>A menu item the signed-in user may see (GET /api/menu-groups/mine).</summary>
public class UserMenuItem
{
    public int Pkid { get; set; }
    public string LabelZh { get; set; } = string.Empty;
    public string LabelEn { get; set; } = string.Empty;
    public string Route { get; set; } = string.Empty;
    public string? Icon { get; set; }
}
