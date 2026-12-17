namespace CMS.API.Models;

/// <summary>選單項目 Menu item — one sidebar link to a page (full row, for Admin views).</summary>
public class MenuItem
{
    public int Pkid { get; set; }
    public int MenuGroupPkid { get; set; }
    public string LabelZh { get; set; } = string.Empty;
    public string LabelEn { get; set; } = string.Empty;

    /// <summary>Angular route, one segment with a leading slash, e.g. "/courses". Unique.</summary>
    public string Route { get; set; } = string.Empty;

    /// <summary>PrimeIcons class, e.g. "pi pi-book".</summary>
    public string? Icon { get; set; }

    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; }
}
