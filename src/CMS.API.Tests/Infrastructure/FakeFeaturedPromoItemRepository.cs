using CMS.API.Models;
using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>In-memory IFeaturedPromoItemRepository mirroring the SQL repository: PromoCode is joined from
/// <see cref="Promotions"/>, unknown Promotion / TrainingCenter → InvalidReference (FK), and the unique
/// (ScheduleOn, TrainingCenter, Slot) index → SlotTaken. Also the seed for the training-center and promotion lookups.</summary>
public class FakeFeaturedPromoItemRepository : IFeaturedPromoItemRepository
{
    /// <summary>Seed, deliberately not in DisplayOrder (台北 10, 新竹 20, 台中 30, 高雄 40, 線上研討會 50).</summary>
    public static readonly IReadOnlyList<(short Pkid, string Name, int DisplayOrder)> TrainingCenters =
    [
        (5, "線上研討會", 50),
        (1, "台北", 10),
        (3, "台中", 30),
        (2, "新竹", 20),
        (4, "高雄", 40),
    ];

    public static readonly IReadOnlyList<PromotionLookup> Promotions =
    [
        new() { Pkid = 1, PromoCode = "20251204_SkillTrainAI", Topic = "成為能AI協作的程式設計師", Description = "轉職就業養成班，三大主流語言任你選" },
        new() { Pkid = 2, PromoCode = "251211_GoogleAI", Topic = "Google AI工具一次掌握", Description = "不需技術基礎！最新Google AI實戰課程" },
        new() { Pkid = 3, PromoCode = "20251215_n8n", Topic = "n8n自動化三部曲", Description = "從自動化新手到企業級AI架構師學習路徑" },
        new() { Pkid = 4, PromoCode = "240614_MSAI", Topic = "教你把AI變成實戰力", Description = "用GitHub Copilot、Azure AI、Microsoft 365 Copilot快速提升效率" },
        new() { Pkid = 5, PromoCode = "Promo%50", Topic = "五折優惠", Description = "限時五折" },
    ];

    private readonly object _lock = new();
    private int _nextPkid = 9;

    /// <summary>Seed around the week Mon 2026-03-16 … Sun 2026-03-22.</summary>
    private readonly List<FeaturedPromoItem> _rows =
    [
        Item(1, "2026-03-16", 1, 1, 1),
        Item(2, "2026-03-16", 1, 2, 2),
        Item(3, "2026-03-16", 1, 3, 3),
        Item(4, "2026-03-17", 1, 1, 3),
        Item(5, "2026-03-22", 1, 2, 2), // Sunday: last day of the week
        Item(6, "2026-03-15", 1, 1, 1), // Sunday of the previous week
        Item(7, "2026-03-23", 1, 1, 1), // Monday of the next week
        Item(8, "2026-03-16", 2, 1, 4), // other training center (新竹)
    ];

    private static FeaturedPromoItem Item(int pkid, string date, short center, byte slot, int promotion) => new()
    {
        Pkid = pkid, ScheduleOn = DateOnly.Parse(date), TrainingCenterPkid = center, Slot = slot,
        PromotionPkid = promotion, Topic = $"Topic {pkid}", Description = $"Description {pkid}",
    };

    private static FeaturedPromoItem Copy(FeaturedPromoItem f) => new()
    {
        Pkid = f.Pkid, ScheduleOn = f.ScheduleOn, TrainingCenterPkid = f.TrainingCenterPkid, Slot = f.Slot,
        PromotionPkid = f.PromotionPkid, PromoCode = Promotions.First(p => p.Pkid == f.PromotionPkid).PromoCode,
        Topic = f.Topic, Description = f.Description,
    };

    public Task<IEnumerable<FeaturedPromoItem>> QueryAsync(short? trainingCenterPkid, DateOnly from, DateOnly to)
    {
        lock (_lock)
            return Task.FromResult<IEnumerable<FeaturedPromoItem>>(_rows
                .Where(f => f.ScheduleOn >= from && f.ScheduleOn <= to)
                .Where(f => trainingCenterPkid is null || f.TrainingCenterPkid == trainingCenterPkid)
                .OrderBy(f => f.ScheduleOn).ThenBy(f => f.TrainingCenterPkid).ThenBy(f => f.Slot)
                .Select(Copy).ToList());
    }

    public Task<FeaturedPromoItem?> GetByIdAsync(int pkid)
    {
        lock (_lock)
        {
            var f = _rows.FirstOrDefault(x => x.Pkid == pkid);
            return Task.FromResult(f is null ? null : Copy(f));
        }
    }

    public Task<(FeaturedPromoSaveResult Result, int Pkid)> CreateAsync(FeaturedPromoItemRequest r)
    {
        lock (_lock)
        {
            if (Check(r, exceptPkid: null) is { } failure) return Task.FromResult((failure, 0));
            var f = new FeaturedPromoItem { Pkid = _nextPkid++ };
            Apply(f, r);
            _rows.Add(f);
            return Task.FromResult((FeaturedPromoSaveResult.Saved, f.Pkid));
        }
    }

    public Task<FeaturedPromoSaveResult> UpdateAsync(FeaturedPromoItemRequest r)
    {
        lock (_lock)
        {
            var f = _rows.FirstOrDefault(x => x.Pkid == r.Pkid);
            if (f is null) return Task.FromResult(FeaturedPromoSaveResult.NotFound);
            if (Check(r, exceptPkid: r.Pkid) is { } failure) return Task.FromResult(failure);
            Apply(f, r);
            return Task.FromResult(FeaturedPromoSaveResult.Saved);
        }
    }

    public Task<bool> DeleteAsync(int pkid)
    {
        lock (_lock)
            return Task.FromResult(_rows.RemoveAll(f => f.Pkid == pkid) > 0);
    }

    public Task<SlotMoveResult> MoveAsync(int pkid, int offset)
    {
        lock (_lock)
        {
            var f = _rows.FirstOrDefault(x => x.Pkid == pkid);
            if (f is null) return Task.FromResult(SlotMoveResult.NotFound);
            var target = f.Slot + offset;
            if (target is < 1 or > FeaturedPromoItem.MaxSlot) return Task.FromResult(SlotMoveResult.OutOfRange);

            var other = _rows.FirstOrDefault(x =>
                x.ScheduleOn == f.ScheduleOn && x.TrainingCenterPkid == f.TrainingCenterPkid && x.Slot == target);
            if (other is not null) other.Slot = f.Slot;
            f.Slot = (byte)target;
            return Task.FromResult(SlotMoveResult.Moved);
        }
    }

    /// <summary>FK and unique-index checks the database would enforce.</summary>
    private FeaturedPromoSaveResult? Check(FeaturedPromoItemRequest r, int? exceptPkid)
    {
        if (Promotions.All(p => p.Pkid != r.PromotionPkid) || TrainingCenters.All(c => c.Pkid != r.TrainingCenterPkid))
            return FeaturedPromoSaveResult.InvalidReference;
        if (_rows.Any(x => x.Pkid != exceptPkid && x.ScheduleOn == r.ScheduleOn
                && x.TrainingCenterPkid == r.TrainingCenterPkid && x.Slot == r.Slot))
            return FeaturedPromoSaveResult.SlotTaken;
        return null;
    }

    private static void Apply(FeaturedPromoItem f, FeaturedPromoItemRequest r)
    {
        f.ScheduleOn = r.ScheduleOn!.Value;
        f.TrainingCenterPkid = r.TrainingCenterPkid!.Value;
        f.Slot = r.Slot!.Value;
        f.PromotionPkid = r.PromotionPkid!.Value;
        f.Topic = r.Topic;
        f.Description = r.Description;
    }
}
