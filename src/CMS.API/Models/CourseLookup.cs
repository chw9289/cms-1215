namespace CMS.API.Models;

/// <summary>Slim Course item for dropdowns (label: CourseId + ' ' + Title).</summary>
public class CourseLookup
{
    public int Pkid { get; set; }
    public string CourseId { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
}
