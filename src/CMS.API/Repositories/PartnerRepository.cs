using System.Text;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;
using Microsoft.Data.SqlClient;

namespace CMS.API.Repositories;

public class PartnerRepository(IDbConnectionFactory db) : IPartnerRepository
{
    private const string SelectSql = """
        SELECT p.pkid AS Pkid, p.Name, p.AppKey, p.NameOnPartnerMenu, p.NameOnCourseDetailPage,
               p.DisplayOrder, p.ImageFilename
        FROM Partner p
        """;

    private const string OrderBy = " ORDER BY p.DisplayOrder ASC, p.pkid ASC";

    /// <summary>SQL Server error number for a FOREIGN KEY / REFERENCE constraint violation.</summary>
    private const int ForeignKeyViolation = 547;

    public async Task<IEnumerable<Partner>> GetAllAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<Partner>(SelectSql + OrderBy);
    }

    public async Task<IEnumerable<Partner>> QueryAsync(PartnerQuery query)
    {
        var sql = new StringBuilder(SelectSql).Append(" WHERE 1 = 1");
        var p = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(query.Keyword))
        {
            sql.Append("""
                 AND (p.Name LIKE @Keyword OR p.AppKey LIKE @Keyword OR p.NameOnPartnerMenu LIKE @Keyword
                      OR p.NameOnCourseDetailPage LIKE @Keyword OR p.ImageFilename LIKE @Keyword)
                """);
            p.Add("Keyword", SqlLike.Contains(query.Keyword));
        }
        sql.Append(OrderBy);

        using var conn = db.CreateConnection();
        return await conn.QueryAsync<Partner>(sql.ToString(), p);
    }

    public async Task<Partner?> GetByIdAsync(short pkid)
    {
        using var conn = db.CreateConnection();
        return await conn.QuerySingleOrDefaultAsync<Partner>(SelectSql + " WHERE p.pkid = @pkid", new { pkid });
    }

    public async Task<short> CreateAsync(PartnerRequest request)
    {
        using var conn = db.CreateConnection();
        return await conn.ExecuteScalarAsync<short>("""
            INSERT INTO Partner (Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename)
            VALUES (@Name, @AppKey, @NameOnPartnerMenu, @NameOnCourseDetailPage, @DisplayOrder, @ImageFilename);
            SELECT CAST(SCOPE_IDENTITY() AS smallint);
            """, ToParams(request));
    }

    public async Task<bool> UpdateAsync(PartnerRequest request)
    {
        using var conn = db.CreateConnection();
        var affected = await conn.ExecuteAsync("""
            UPDATE Partner
            SET Name = @Name, AppKey = @AppKey, NameOnPartnerMenu = @NameOnPartnerMenu,
                NameOnCourseDetailPage = @NameOnCourseDetailPage, DisplayOrder = @DisplayOrder,
                ImageFilename = @ImageFilename
            WHERE pkid = @Pkid
            """, ToParams(request));
        return affected > 0;
    }

    public async Task<DeleteResult> DeleteAsync(short pkid)
    {
        using var conn = db.CreateConnection();
        try
        {
            var affected = await conn.ExecuteAsync("DELETE FROM Partner WHERE pkid = @pkid", new { pkid });
            return affected > 0 ? DeleteResult.Deleted : DeleteResult.NotFound;
        }
        catch (SqlException ex) when (ex.Number == ForeignKeyViolation)
        {
            return DeleteResult.InUse; // still referenced by Course / Certification / PartnerCourseGroup
        }
    }

    /// <summary>AppKey and ImageFilename are varchar: send them as ANSI to match the column type.</summary>
    private static object ToParams(PartnerRequest r) => new
    {
        r.Pkid,
        r.Name,
        AppKey = new DbString { Value = r.AppKey, IsAnsi = true, Length = 10 },
        r.NameOnPartnerMenu,
        r.NameOnCourseDetailPage,
        DisplayOrder = r.DisplayOrder!.Value,
        ImageFilename = new DbString { Value = r.ImageFilename, IsAnsi = true, Length = 50 },
    };
}
