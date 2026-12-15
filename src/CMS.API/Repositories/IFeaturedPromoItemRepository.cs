using CMS.API.Models;

namespace CMS.API.Repositories;

/// <summary>Outcome of a featured-item create / update.</summary>
public enum FeaturedPromoSaveResult { Saved, NotFound, InvalidReference, SlotTaken }

/// <summary>Outcome of moving an item one slot up or down.</summary>
public enum SlotMoveResult { Moved, NotFound, OutOfRange }

public interface IFeaturedPromoItemRepository
{
    /// <summary>Items scheduled from <paramref name="from"/> to <paramref name="to"/> (inclusive), by ScheduleOn, TrainingCenter, Slot.</summary>
    Task<IEnumerable<FeaturedPromoItem>> QueryAsync(short? trainingCenterPkid, DateOnly from, DateOnly to);
    Task<FeaturedPromoItem?> GetByIdAsync(int pkid);
    Task<(FeaturedPromoSaveResult Result, int Pkid)> CreateAsync(FeaturedPromoItemRequest request);
    Task<FeaturedPromoSaveResult> UpdateAsync(FeaturedPromoItemRequest request);
    Task<bool> DeleteAsync(int pkid);
    /// <summary>Moves the item to Slot + <paramref name="offset"/> (±1), swapping with any item already there.</summary>
    Task<SlotMoveResult> MoveAsync(int pkid, int offset);
}
