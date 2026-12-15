using System.Data;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;
using Microsoft.Data.SqlClient;

namespace CMS.API.Repositories;

public class FeaturedPromoItemRepository(IDbConnectionFactory db) : IFeaturedPromoItemRepository
{
    private const string SelectSql = """
        SELECT f.pkid AS Pkid, f.ScheduleOn, f.TrainingCenter_pkid AS TrainingCenterPkid, f.Slot,
               f.Promotion_pkid AS PromotionPkid, p.PromoCode, f.Topic, f.Description
        FROM FeaturedPromoItem f
        JOIN Promotion2 p ON p.pkid = f.Promotion_pkid
        """;

    /// <summary>SQL Server error number for a FOREIGN KEY / REFERENCE constraint violation.</summary>
    private const int ForeignKeyViolation = 547;
    /// <summary>UNIQUE constraint / unique index violation (IX_FeaturedPromoItem_UniqueDateLocSlot).</summary>
    private const int UniqueConstraintViolation = 2627;
    private const int UniqueIndexViolation = 2601;

    public async Task<IEnumerable<FeaturedPromoItem>> QueryAsync(short? trainingCenterPkid, DateOnly from, DateOnly to)
    {
        var sql = SelectSql + " WHERE f.ScheduleOn BETWEEN @from AND @to"
            + (trainingCenterPkid is null ? "" : " AND f.TrainingCenter_pkid = @trainingCenterPkid")
            + " ORDER BY f.ScheduleOn, f.TrainingCenter_pkid, f.Slot";

        using var conn = db.CreateConnection();
        return await conn.QueryAsync<FeaturedPromoItem>(sql, new { from, to, trainingCenterPkid });
    }

    public async Task<FeaturedPromoItem?> GetByIdAsync(int pkid)
    {
        using var conn = db.CreateConnection();
        return await conn.QuerySingleOrDefaultAsync<FeaturedPromoItem>(SelectSql + " WHERE f.pkid = @pkid", new { pkid });
    }

    public async Task<(FeaturedPromoSaveResult Result, int Pkid)> CreateAsync(FeaturedPromoItemRequest request)
    {
        using var conn = db.CreateConnection();
        try
        {
            var pkid = await conn.ExecuteScalarAsync<int>("""
                INSERT INTO FeaturedPromoItem (ScheduleOn, TrainingCenter_pkid, Slot, Promotion_pkid, Topic, Description)
                VALUES (@ScheduleOn, @TrainingCenterPkid, @Slot, @PromotionPkid, @Topic, @Description);
                SELECT CAST(SCOPE_IDENTITY() AS int);
                """, ToParams(request));
            return (FeaturedPromoSaveResult.Saved, pkid);
        }
        catch (SqlException ex) when (Classify(ex) is { } failure)
        {
            return (failure, 0);
        }
    }

    public async Task<FeaturedPromoSaveResult> UpdateAsync(FeaturedPromoItemRequest request)
    {
        using var conn = db.CreateConnection();
        try
        {
            var affected = await conn.ExecuteAsync("""
                UPDATE FeaturedPromoItem
                SET ScheduleOn = @ScheduleOn, TrainingCenter_pkid = @TrainingCenterPkid, Slot = @Slot,
                    Promotion_pkid = @PromotionPkid, Topic = @Topic, Description = @Description
                WHERE pkid = @Pkid
                """, ToParams(request));
            return affected > 0 ? FeaturedPromoSaveResult.Saved : FeaturedPromoSaveResult.NotFound;
        }
        catch (SqlException ex) when (Classify(ex) is { } failure)
        {
            return failure;
        }
    }

    public async Task<bool> DeleteAsync(int pkid)
    {
        using var conn = db.CreateConnection();
        return await conn.ExecuteAsync("DELETE FROM FeaturedPromoItem WHERE pkid = @pkid", new { pkid }) > 0;
    }

    public async Task<SlotMoveResult> MoveAsync(int pkid, int offset)
    {
        using var conn = db.CreateConnection();
        conn.Open();
        using var tx = conn.BeginTransaction(IsolationLevel.Serializable);

        var item = await conn.QuerySingleOrDefaultAsync<FeaturedPromoItem>("""
            SELECT pkid AS Pkid, ScheduleOn, TrainingCenter_pkid AS TrainingCenterPkid, Slot
            FROM FeaturedPromoItem WITH (UPDLOCK)
            WHERE pkid = @pkid
            """, new { pkid }, tx);
        if (item is null) return SlotMoveResult.NotFound;

        var target = item.Slot + offset;
        if (target is < 1 or > FeaturedPromoItem.MaxSlot) return SlotMoveResult.OutOfRange;

        // One statement swaps both rows, so the unique (ScheduleOn, TrainingCenter_pkid, Slot) index
        // is only checked against the final state. A free target slot simply matches no second row.
        await conn.ExecuteAsync("""
            UPDATE FeaturedPromoItem
            SET Slot = CASE WHEN pkid = @pkid THEN @target ELSE @slot END
            WHERE ScheduleOn = @ScheduleOn AND TrainingCenter_pkid = @TrainingCenterPkid AND Slot IN (@slot, @target)
            """, new { pkid, target = (byte)target, slot = item.Slot, item.ScheduleOn, item.TrainingCenterPkid }, tx);

        tx.Commit();
        return SlotMoveResult.Moved;
    }

    private static FeaturedPromoSaveResult? Classify(SqlException ex) => ex.Number switch
    {
        ForeignKeyViolation => FeaturedPromoSaveResult.InvalidReference, // unknown Promotion2 / TrainingCenter
        UniqueConstraintViolation or UniqueIndexViolation => FeaturedPromoSaveResult.SlotTaken,
        _ => null,
    };

    private static object ToParams(FeaturedPromoItemRequest r) => new
    {
        r.Pkid,
        ScheduleOn = r.ScheduleOn!.Value,
        TrainingCenterPkid = r.TrainingCenterPkid!.Value,
        Slot = r.Slot!.Value,
        PromotionPkid = r.PromotionPkid!.Value,
        r.Topic,
        r.Description,
    };
}
