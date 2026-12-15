namespace CMS.API.Models;

/// <summary>發布狀態 — response model.</summary>
public class PublishStatus
{
    /// <summary>tinyint, not IDENTITY — user-supplied on create, immutable afterwards (FK target).</summary>
    public byte Pkid { get; set; }
    public string Description { get; set; } = string.Empty;
    public bool IsDraft { get; set; }
    public bool IsPublished { get; set; }
    public bool IsDiscontinued { get; set; }
}
