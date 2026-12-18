using System.Text;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;
using Microsoft.Data.SqlClient;

namespace CMS.API.Repositories;

public class CourseGroupRepository(IDbConnectionFactory db) : ICourseGroupRepository
{
    private const string SelectSql = "SELECT g.pkid AS Pkid, g.Description FROM CourseGroup g";

    private const string OrderBy = " ORDER BY g.pkid DESC";

    /// <summary>SQL Server error number for a FOREIGN KEY / REFERENCE constraint violation.</summary>
    private const int ForeignKeyViolation = 547;

    public async Task<IEnumerable<CourseGroup>> GetAllAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<CourseGroup>(SelectSql + OrderBy);
    }

    public async Task<IEnumerable<CourseGroup>> QueryAsync(CourseGroupQuery query)
    {
        var sql = new StringBuilder(SelectSql).Append(" WHERE 1 = 1");
        var p = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(query.Keyword))
        {
            sql.Append(" AND g.Description LIKE @Keyword");
            p.Add("Keyword", SqlLike.Contains(query.Keyword));
        }
        sql.Append(OrderBy);

        using var conn = db.CreateConnection();
        return await conn.QueryAsync<CourseGroup>(sql.ToString(), p);
    }

    public async Task<CourseGroup?> GetByIdAsync(short pkid)
    {
        using var conn = db.CreateConnection();
        return await conn.QuerySingleOrDefaultAsync<CourseGroup>(SelectSql + " WHERE g.pkid = @pkid", new { pkid });
    }

    public async Task<short> CreateAsync(CourseGroupRequest request)
    {
        using var conn = db.CreateConnection();
        return await conn.ExecuteScalarAsync<short>("""
            INSERT INTO CourseGroup (Description) VALUES (@Description);
            SELECT CAST(SCOPE_IDENTITY() AS smallint);
            """, new { request.Description });
    }

    public async Task<bool> UpdateAsync(CourseGroupRequest request)
    {
        using var conn = db.CreateConnection();
        var affected = await conn.ExecuteAsync(
            "UPDATE CourseGroup SET Description = @Description WHERE pkid = @Pkid",
            new { request.Pkid, request.Description });
        return affected > 0;
    }

    public async Task<DeleteResult> DeleteAsync(short pkid)
    {
        using var conn = db.CreateConnection();
        try
        {
            // FK_Course_CourseGroup is ON DELETE CASCADE: a plain DELETE would silently delete the group's courses
            // (and their certification / job-category links). Delete only while no course uses the group, in one
            // statement; UPDLOCK + HOLDLOCK keeps a course from being saved into the group until it completes.
            var affected = await conn.ExecuteAsync("""
                DELETE FROM CourseGroup
                WHERE pkid = @pkid
                  AND NOT EXISTS (SELECT 1 FROM Course WITH (UPDLOCK, HOLDLOCK) WHERE CourseGroup_pkid = @pkid)
                """, new { pkid });
            if (affected > 0) return DeleteResult.Deleted;

            var exists = await conn.ExecuteScalarAsync<bool>(
                "SELECT CASE WHEN EXISTS (SELECT 1 FROM CourseGroup WHERE pkid = @pkid) THEN 1 ELSE 0 END", new { pkid });
            return exists ? DeleteResult.InUse : DeleteResult.NotFound;
        }
        catch (SqlException ex) when (ex.Number == ForeignKeyViolation)
        {
            return DeleteResult.InUse; // still referenced by PartnerCourseGroup
        }
    }
}
