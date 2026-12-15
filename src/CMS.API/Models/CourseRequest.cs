using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>課程 — write DTO for create / update.
/// Numeric / date fields are nullable so an omitted value is a 400 rather than a silent default.</summary>
public class CourseRequest
{
    /// <summary>Ignored on create (IDENTITY); identifies the row on update.</summary>
    public int Pkid { get; set; }

    [Required, StringLength(200)]
    public string Title { get; set; } = string.Empty;

    [StringLength(300)]
    public string? OfficialTitle { get; set; }

    /// <summary>varchar(50).</summary>
    [Required, StringLength(50)]
    public string CourseId { get; set; } = string.Empty;

    /// <summary>varchar(50).</summary>
    [Required, StringLength(50)]
    public string ProdCourseId { get; set; } = string.Empty;

    [Required, StringLength(100)]
    public string FriendlyUrl { get; set; } = string.Empty;

    [Required]
    public int? DisplayOrder { get; set; }

    [Required]
    public short? PartnerPkid { get; set; }

    public short? CourseGroupPkid { get; set; }

    [Required]
    public byte? PublishStatusPkid { get; set; }

    [Required]
    public DateOnly? ScheduleOn { get; set; }

    /// <summary>Must not be before ScheduleOn (checked by the controller).</summary>
    [Required]
    public DateOnly? ScheduleOff { get; set; }

    [Required, Range(0, short.MaxValue)]
    public short? Hour { get; set; }

    /// <summary>decimal(9,0): whole number (checked by the controller).</summary>
    [Required, Range(typeof(decimal), "0", "999999999")]
    public decimal? ListPrice { get; set; }

    /// <summary>decimal(9,1): at most one decimal place (checked by the controller).</summary>
    [Required, Range(typeof(decimal), "0", "99999999.9")]
    public decimal? LearningCredit { get; set; }

    public bool CanRepeat { get; set; }

    [StringLength(500)]
    public string? Material { get; set; }

    [StringLength(4000)]
    public string? Objective { get; set; }

    [StringLength(500)]
    public string? Target { get; set; }

    [StringLength(4000)]
    public string? Prerequisites { get; set; }

    /// <summary>nvarchar(max).</summary>
    public string? Outline { get; set; }

    /// <summary>nvarchar(max).</summary>
    public string? TowardCertOrExam { get; set; }

    [StringLength(4000)]
    public string? Note { get; set; }

    [StringLength(4000)]
    public string? OtherInfo { get; set; }

    /// <summary>CourseInCertification — replaced as a whole on save.</summary>
    public List<int> CertificationPkids { get; set; } = [];

    /// <summary>CourseJobCategories — replaced as a whole on save.</summary>
    public List<short> JobCategoryPkids { get; set; } = [];
}
