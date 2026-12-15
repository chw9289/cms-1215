using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>課程群組 — write DTO for create / update.</summary>
public class CourseGroupRequest
{
    /// <summary>Ignored on create (IDENTITY); identifies the row on update.</summary>
    public short Pkid { get; set; }

    [Required, StringLength(100)]
    public string Description { get; set; } = string.Empty;
}
