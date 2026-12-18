using System.Text;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;
using Microsoft.Data.SqlClient;

namespace CMS.API.Repositories;

public class PublishStatusRepository(IDbConnectionFactory db) : IPublishStatusRepository
{
    private const string SelectSql = """
        SELECT s.pkid AS Pkid, s.Description, s.IsDraft, s.IsPublished, s.IsDiscontinued
        FROM PublishStatus s
        """;

    private const string OrderBy = " ORDER BY s.pkid ASC";

    /// <summary>SQL Server error number for a FOREIGN KEY / REFERENCE constraint violation.</summary>
    private const int ForeignKeyViolation = 547;

    public async Task<IEnumerable<PublishStatus>> GetAllAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<PublishStatus>(SelectSql + OrderBy);
    }

    public async Task<IEnumerable<PublishStatus>> QueryAsync(PublishStatusQuery query)
    {
        var sql = new StringBuilder(SelectSql).Append(" WHERE 1 = 1");
        var p = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(query.Keyword))
        {
            sql.Append(" AND s.Description LIKE @Keyword");
            p.Add("Keyword", SqlLike.Contains(query.Keyword));
        }
        if (query.IsDraft.HasValue)
        {
            sql.Append(" AND s.IsDraft = @IsDraft");
            p.Add("IsDraft", query.IsDraft);
        }
        if (query.IsPublished.HasValue)
        {
            sql.Append(" AND s.IsPublished = @IsPublished");
            p.Add("IsPublished", query.IsPublished);
        }
        if (query.IsDiscontinued.HasValue)
        {
            sql.Append(" AND s.IsDiscontinued = @IsDiscontinued");
            p.Add("IsDiscontinued", query.IsDiscontinued);
        }
        sql.Append(OrderBy);

        using var conn = db.CreateConnection();
        return await conn.QueryAsync<PublishStatus>(sql.ToString(), p);
    }

    public async Task<PublishStatus?> GetByIdAsync(byte pkid)
    {
        using var conn = db.CreateConnection();
        return await conn.QuerySingleOrDefaultAsync<PublishStatus>(SelectSql + " WHERE s.pkid = @pkid", new { pkid });
    }

    public async Task<bool> ExistsAsync(byte pkid)
    {
        using var conn = db.CreateConnection();
        return await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(*) FROM PublishStatus WHERE pkid = @pkid", new { pkid }) > 0;
    }

    public async Task CreateAsync(PublishStatusRequest request)
    {
        using var conn = db.CreateConnection();
        // pkid is not IDENTITY: it is inserted from the request. Another create of the same pkid can land between the
        // controller's ExistsAsync check and this insert: that is a DuplicateKeyException, answered like the check (409).
        await SqlErrors.TranslateAsync(() => conn.ExecuteAsync("""
            INSERT INTO PublishStatus (pkid, Description, IsDraft, IsPublished, IsDiscontinued)
            VALUES (@Pkid, @Description, @IsDraft, @IsPublished, @IsDiscontinued)
            """, ToParams(request)));
    }

    public async Task<bool> UpdateAsync(PublishStatusRequest request)
    {
        using var conn = db.CreateConnection();
        // pkid is the key (and an FK target) — it is never changed.
        var affected = await conn.ExecuteAsync("""
            UPDATE PublishStatus
            SET Description = @Description, IsDraft = @IsDraft, IsPublished = @IsPublished, IsDiscontinued = @IsDiscontinued
            WHERE pkid = @Pkid
            """, ToParams(request));
        return affected > 0;
    }

    public async Task<DeleteResult> DeleteAsync(byte pkid)
    {
        using var conn = db.CreateConnection();
        try
        {
            var affected = await conn.ExecuteAsync("DELETE FROM PublishStatus WHERE pkid = @pkid", new { pkid });
            return affected > 0 ? DeleteResult.Deleted : DeleteResult.NotFound;
        }
        catch (SqlException ex) when (ex.Number == ForeignKeyViolation)
        {
            return DeleteResult.InUse; // still referenced by Course / Promotion2
        }
    }

    private static object ToParams(PublishStatusRequest r) => new
    {
        Pkid = (byte)r.Pkid!.Value,
        r.Description,
        r.IsDraft,
        r.IsPublished,
        r.IsDiscontinued,
    };
}
