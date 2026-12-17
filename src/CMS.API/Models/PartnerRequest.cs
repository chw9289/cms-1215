using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>合作廠商 — write DTO for create / update.</summary>
public class PartnerRequest
{
    /// <summary>Ignored on create (IDENTITY); identifies the row on update.</summary>
    public short Pkid { get; set; }

    [Required, StringLength(50)]
    public string Name { get; set; } = string.Empty;

    /// <summary>varchar(10).</summary>
    [Required, StringLength(10)]
    public string AppKey { get; set; } = string.Empty;

    [Required, StringLength(200)]
    public string NameOnPartnerMenu { get; set; } = string.Empty;

    [Required, StringLength(50)]
    public string NameOnCourseDetailPage { get; set; } = string.Empty;

    /// <summary>Nullable so an omitted value is a 400 rather than a silent 0.</summary>
    [Required]
    public int? DisplayOrder { get; set; }

    /// <summary>varchar(50); blank is stored as NULL.</summary>
    [StringLength(50)]
    public string? ImageFilename { get; set; }
}
