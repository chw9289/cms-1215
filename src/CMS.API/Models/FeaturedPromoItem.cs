namespace CMS.API.Models;

/// <summary>首頁上稿 — response model. One promotion placed in a slot of a day's featured list for a training center.</summary>
public class FeaturedPromoItem
{
    /// <summary>Slots per day / training center are numbered 1..MaxSlot.</summary>
    public const byte MaxSlot = 3;

    /// <summary>int IDENTITY.</summary>
    public int Pkid { get; set; }
    public DateOnly ScheduleOn { get; set; }
    public short TrainingCenterPkid { get; set; }
    public byte Slot { get; set; }
    public int PromotionPkid { get; set; }
    /// <summary>Promotion2.PromoCode, looked up from Promotion_pkid.</summary>
    public string PromoCode { get; set; } = string.Empty;
    public string Topic { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
}
