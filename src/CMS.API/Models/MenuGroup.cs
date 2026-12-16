namespace CMS.API.Models;

/// <summary>選單群組 Menu group — a sidebar heading holding menu items (full row, for Admin views).</summary>
public class MenuGroup
{
    public int Pkid { get; set; }
    public string LabelZh { get; set; } = string.Empty;
    public string LabelEn { get; set; } = string.Empty;

    /// <summary>PrimeIcons class, e.g. "pi pi-book".</summary>
    public string? Icon { get; set; }

    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; }

    /// <summary>The group's menu items, active and inactive, ordered by DisplayOrder.</summary>
    public List<MenuItem> Items { get; set; } = [];
}
