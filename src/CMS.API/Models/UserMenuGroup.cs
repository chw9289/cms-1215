namespace CMS.API.Models;

/// <summary>A menu group as the signed-in user sees it (GET /api/menu-groups/mine): only visible items, in order.</summary>
public class UserMenuGroup
{
    public int Pkid { get; set; }
    public string LabelZh { get; set; } = string.Empty;
    public string LabelEn { get; set; } = string.Empty;
    public string? Icon { get; set; }
    public List<UserMenuItem> Items { get; set; } = [];
}
