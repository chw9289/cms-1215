namespace CMS.API.Models;

/// <summary>課程 — response model.</summary>
public class Course
{
    /// <summary>int IDENTITY.</summary>
    public int Pkid { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? OfficialTitle { get; set; }
    /// <summary>簡介代碼 — varchar(50).</summary>
    public string CourseId { get; set; } = string.Empty;
    /// <summary>科目代碼 — varchar(50).</summary>
    public string ProdCourseId { get; set; } = string.Empty;
    public string FriendlyUrl { get; set; } = string.Empty;
    public int DisplayOrder { get; set; }
    public short PartnerPkid { get; set; }
    public short? CourseGroupPkid { get; set; }
    public byte PublishStatusPkid { get; set; }
    public DateOnly ScheduleOn { get; set; }
    public DateOnly ScheduleOff { get; set; }
    public short Hour { get; set; }
    public decimal ListPrice { get; set; }
    public decimal LearningCredit { get; set; }
    public bool CanRepeat { get; set; }

    // Long text: null in list results (GetAll / Query), populated by GetById.
    public string? Material { get; set; }
    public string? Objective { get; set; }
    public string? Target { get; set; }
    public string? Prerequisites { get; set; }
    public string? Outline { get; set; }
    public string? TowardCertOrExam { get; set; }
    public string? Note { get; set; }
    public string? OtherInfo { get; set; }

    // FK nav objects (multi-mapped from the JOINs).
    public PartnerLookup? Partner { get; set; }
    /// <summary>Null when CourseGroup_pkid is NULL.</summary>
    public CourseGroupLookup? CourseGroup { get; set; }
    public PublishStatusLookup? PublishStatus { get; set; }

    // N-N: populated by GetById only (empty in list results).
    public List<int> CertificationPkids { get; set; } = [];
    public List<short> JobCategoryPkids { get; set; } = [];
}
