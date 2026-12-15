using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>首頁上稿 — search DTO: one training center, one Monday–Sunday week.</summary>
public class FeaturedPromoItemQuery
{
    /// <summary>TrainingCenter_pkid; null = every training center.</summary>
    public short? TrainingCenterPkid { get; set; }

    /// <summary>Any day of the wanted week; the search covers that week's Monday through Sunday.</summary>
    [Required]
    public DateOnly? WeekOf { get; set; }

    /// <summary>Monday of the week containing <paramref name="day"/>.</summary>
    public static DateOnly WeekStart(DateOnly day) => day.AddDays(-(((int)day.DayOfWeek + 6) % 7));
}
