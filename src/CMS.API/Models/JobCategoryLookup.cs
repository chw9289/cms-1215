namespace CMS.API.Models;

/// <summary>Slim JobCategory item for dropdowns.</summary>
public class JobCategoryLookup
{
    public short Pkid { get; set; }
    public string Description { get; set; } = string.Empty;
}
