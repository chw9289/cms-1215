using System.ComponentModel.DataAnnotations;

namespace CMS.API.Services;

/// <summary>Configuration section <c>PublicSite</c>: the public website the course sheet's QR code points at.</summary>
public class PublicSiteOptions
{
    public const string Section = "PublicSite";

    /// <summary>Site address without a path, e.g. https://www.uuu.com.tw.</summary>
    [Required, Url]
    public string BaseUrl { get; set; } = string.Empty;
}

/// <summary>
/// Link to a course's public page. The API's copy of <c>courseShowUrl</c> in the Angular app
/// (features/courses/course-detail/course-detail.ts): both are pinned to the same example links
/// (CourseLinkTests and course-detail.spec.ts), so change them together.
/// </summary>
public static class CourseLink
{
    public static string Show(string baseUrl, int pkid, string courseId)
        => $"{baseUrl.TrimEnd('/')}/Course/Show/{pkid}/{EncodeUriComponent(courseId)}";

    /// <summary>JavaScript's encodeURIComponent: Uri.EscapeDataString also escapes ! ' ( ) *, which it leaves alone.</summary>
    private static string EncodeUriComponent(string value)
        => Uri.EscapeDataString(value)
            .Replace("%21", "!").Replace("%27", "'").Replace("%28", "(").Replace("%29", ")").Replace("%2A", "*");
}
