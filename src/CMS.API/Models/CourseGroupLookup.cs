namespace CMS.API.Models;

/// <summary>Slim CourseGroup item for dropdowns.</summary>
public class CourseGroupLookup
{
    public short Pkid { get; set; }
    public string Description { get; set; } = string.Empty;
}
