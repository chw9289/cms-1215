namespace CMS.API.Models;

/// <summary>課程群組 — response model.</summary>
public class CourseGroup
{
    /// <summary>smallint IDENTITY.</summary>
    public short Pkid { get; set; }
    public string Description { get; set; } = string.Empty;
}
