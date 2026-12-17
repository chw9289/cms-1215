using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>發布狀態 — write DTO for create / update.</summary>
public class PublishStatusRequest
{
    /// <summary>User-supplied tinyint key. Required on create; identifies the row on update (never changed).
    /// Nullable so an omitted value is a 400 rather than a silent 0.</summary>
    [Required, Range(0, 255)]
    public int? Pkid { get; set; }

    [Required, StringLength(50)]
    public string Description { get; set; } = string.Empty;

    public bool IsDraft { get; set; }
    public bool IsPublished { get; set; }
    public bool IsDiscontinued { get; set; }
}
