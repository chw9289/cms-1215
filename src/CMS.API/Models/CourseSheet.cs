namespace CMS.API.Models;

/// <summary>
/// 課程簡章 — what a customer may read about a course: the only input of the PDF renderer.
/// Internal fields (pkid, 簡介代碼, 科目代碼, 友善網址, 顯示順序, 上架狀態, 課程群組, 上下架日期, 備註, 其他資訊) have no
/// place here, so they cannot reach the PDF. Add a field only when customers are meant to see it.
/// </summary>
public sealed record CourseSheet
{
    public required string Title { get; init; }
    public string? OfficialTitle { get; init; }
    /// <summary>原廠.</summary>
    public string? PartnerName { get; init; }

    /// <summary>時數; null when the course has none.</summary>
    public short? Hour { get; init; }
    /// <summary>定價; null when the course has none.</summary>
    public decimal? ListPrice { get; init; }
    /// <summary>點數; null when the course has none.</summary>
    public decimal? LearningCredit { get; init; }

    public string? Objective { get; init; }
    public string? Target { get; init; }
    public string? Prerequisites { get; init; }
    public string? Material { get; init; }
    public string? Outline { get; init; }
    public string? TowardCertOrExam { get; init; }

    /// <summary>Finished link to the public course page (QR code). It holds the pkid and 簡介代碼, which that
    /// page already shows to everyone.</summary>
    public required string PublicUrl { get; init; }
    public required DateOnly GeneratedOn { get; init; }

    /// <summary>The one place that decides which course fields a customer sees. Blank text and zero amounts become
    /// null, so the sheet leaves them out.</summary>
    public static CourseSheet From(Course course, string publicUrl, DateOnly generatedOn) => new()
    {
        Title = course.Title.Trim(),
        OfficialTitle = NullIfBlank(course.OfficialTitle),
        PartnerName = NullIfBlank(course.Partner?.Name),
        Hour = course.Hour > 0 ? course.Hour : null,
        ListPrice = course.ListPrice > 0 ? course.ListPrice : null,
        LearningCredit = course.LearningCredit > 0 ? course.LearningCredit : null,
        Objective = NullIfBlank(course.Objective),
        Target = NullIfBlank(course.Target),
        Prerequisites = NullIfBlank(course.Prerequisites),
        Material = NullIfBlank(course.Material),
        Outline = NullIfBlank(course.Outline),
        TowardCertOrExam = NullIfBlank(course.TowardCertOrExam),
        PublicUrl = publicUrl,
        GeneratedOn = generatedOn,
    };

    private static string? NullIfBlank(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
}
