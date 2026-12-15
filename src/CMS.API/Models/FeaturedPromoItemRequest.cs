using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>首頁上稿 — write DTO for create / update. Value-typed fields are nullable so an omitted value is a 400.</summary>
public class FeaturedPromoItemRequest
{
    /// <summary>Ignored on create (IDENTITY); identifies the row on update.</summary>
    public int Pkid { get; set; }

    [Required]
    public DateOnly? ScheduleOn { get; set; }

    [Required, Range(1, short.MaxValue)]
    public short? TrainingCenterPkid { get; set; }

    [Required, Range(1, FeaturedPromoItem.MaxSlot)]
    public byte? Slot { get; set; }

    [Required, Range(1, int.MaxValue)]
    public int? PromotionPkid { get; set; }

    [Required, StringLength(100)]
    public string Topic { get; set; } = string.Empty;

    [Required, StringLength(300)]
    public string Description { get; set; } = string.Empty;
}
