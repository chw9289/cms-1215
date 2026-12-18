using System.Data;
using System.Text;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;
using Microsoft.Data.SqlClient;

namespace CMS.API.Repositories;

public class CourseRepository(IDbConnectionFactory db) : ICourseRepository
{
    private const string ListColumns = """
        c.pkid AS Pkid, c.Title, c.OfficialTitle, c.CourseId, c.ProdCourseId, c.FriendlyUrl,
        c.DisplayOrder, c.Partner_pkid AS PartnerPkid, c.CourseGroup_pkid AS CourseGroupPkid,
        c.PublishStatus_pkid AS PublishStatusPkid, c.ScheduleOn, c.ScheduleOff, c.Hour,
        c.ListPrice, c.LearningCredit, c.CanRepeat
        """;

    private const string LongTextColumns = """
        , c.Material, c.Objective, c.Target, c.Prerequisites, c.Outline,
        c.TowardCertOrExam, c.Note, c.OtherInfo
        """;

    /// <summary>Nav-object columns; each segment starts with a Pkid column (splitOn).</summary>
    private const string NavColumnsAndJoins = """
        , p.pkid AS Pkid, p.Name,
          g.pkid AS Pkid, g.Description,
          s.pkid AS Pkid, s.Description
        FROM Course c
        JOIN Partner p ON p.pkid = c.Partner_pkid
        LEFT JOIN CourseGroup g ON g.pkid = c.CourseGroup_pkid
        JOIN PublishStatus s ON s.pkid = c.PublishStatus_pkid
        """;

    private const string ListSql = "SELECT " + ListColumns + NavColumnsAndJoins;
    private const string DetailSql = "SELECT " + ListColumns + LongTextColumns + NavColumnsAndJoins;
    private const string OrderBy = " ORDER BY c.DisplayOrder ASC, c.pkid DESC";
    private const string SplitOn = "Pkid,Pkid,Pkid";

    /// <summary>SQL Server error number for a FOREIGN KEY / REFERENCE constraint violation.</summary>
    private const int ForeignKeyViolation = 547;

    public Task<IEnumerable<Course>> GetAllAsync() => QueryAsync(new CourseQuery());

    public async Task<IEnumerable<Course>> QueryAsync(CourseQuery query)
    {
        var sql = new StringBuilder(ListSql).Append(" WHERE 1 = 1");
        var p = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(query.Keyword))
        {
            sql.Append("""
                 AND (c.Title LIKE @Keyword OR c.OfficialTitle LIKE @Keyword OR c.CourseId LIKE @Keyword
                      OR c.ProdCourseId LIKE @Keyword OR c.FriendlyUrl LIKE @Keyword)
                """);
            p.Add("Keyword", SqlLike.Contains(query.Keyword));
        }
        if (query.PartnerPkid is { } partner)
        {
            sql.Append(" AND c.Partner_pkid = @PartnerPkid");
            p.Add("PartnerPkid", partner);
        }
        if (query.CourseGroupPkid is { } group)
        {
            sql.Append(" AND c.CourseGroup_pkid = @CourseGroupPkid");
            p.Add("CourseGroupPkid", group);
        }
        if (query.PublishStatusPkid is { } status)
        {
            sql.Append(" AND c.PublishStatus_pkid = @PublishStatusPkid");
            p.Add("PublishStatusPkid", status);
        }
        if (query.CanRepeat is { } canRepeat)
        {
            sql.Append(" AND c.CanRepeat = @CanRepeat");
            p.Add("CanRepeat", canRepeat);
        }
        AddDateBound(sql, p, "c.ScheduleOn", ">=", "ScheduleOnFrom", query.ScheduleOnFrom);
        AddDateBound(sql, p, "c.ScheduleOn", "<=", "ScheduleOnTo", query.ScheduleOnTo);
        AddDateBound(sql, p, "c.ScheduleOff", ">=", "ScheduleOffFrom", query.ScheduleOffFrom);
        AddDateBound(sql, p, "c.ScheduleOff", "<=", "ScheduleOffTo", query.ScheduleOffTo);
        sql.Append(OrderBy);

        using var conn = db.CreateConnection();
        return await conn.QueryAsync<Course, PartnerLookup, CourseGroupLookup, PublishStatusLookup, Course>(
            sql.ToString(), MapNav, p, splitOn: SplitOn);
    }

    public async Task<Course?> GetByIdAsync(int pkid)
    {
        using var conn = db.CreateConnection();
        var course = (await conn.QueryAsync<Course, PartnerLookup, CourseGroupLookup, PublishStatusLookup, Course>(
            DetailSql + " WHERE c.pkid = @pkid", MapNav, new { pkid }, splitOn: SplitOn)).SingleOrDefault();
        if (course is null) return null;

        course.CertificationPkids = (await conn.QueryAsync<int>(
            "SELECT Certification_pkid FROM CourseInCertification WHERE Course_pkid = @pkid ORDER BY Certification_pkid",
            new { pkid })).ToList();
        course.JobCategoryPkids = (await conn.QueryAsync<short>(
            "SELECT JobCategory_pkid FROM CourseJobCategories WHERE Course_pkid = @pkid ORDER BY JobCategory_pkid",
            new { pkid })).ToList();
        return course;
    }

    public async Task<int?> CreateAsync(CourseRequest request)
    {
        using var conn = db.CreateConnection();
        conn.Open();
        using var tx = conn.BeginTransaction();
        try
        {
            var pkid = await conn.ExecuteScalarAsync<int>("""
                INSERT INTO Course (Title, OfficialTitle, CourseId, ProdCourseId, FriendlyUrl, DisplayOrder,
                    Partner_pkid, CourseGroup_pkid, PublishStatus_pkid, ScheduleOn, ScheduleOff, Hour,
                    ListPrice, LearningCredit, Material, Objective, Target, Prerequisites, Outline,
                    TowardCertOrExam, Note, OtherInfo, CanRepeat)
                VALUES (@Title, @OfficialTitle, @CourseId, @ProdCourseId, @FriendlyUrl, @DisplayOrder,
                    @PartnerPkid, @CourseGroupPkid, @PublishStatusPkid, @ScheduleOn, @ScheduleOff, @Hour,
                    @ListPrice, @LearningCredit, @Material, @Objective, @Target, @Prerequisites, @Outline,
                    @TowardCertOrExam, @Note, @OtherInfo, @CanRepeat);
                SELECT CAST(SCOPE_IDENTITY() AS int);
                """, ToParams(request), tx);
            await InsertLinksAsync(conn, tx, pkid, request);
            tx.Commit();
            return pkid;
        }
        catch (SqlException ex) when (ex.Number == ForeignKeyViolation)
        {
            tx.Rollback();
            return null; // unknown Partner / CourseGroup / PublishStatus / Certification / JobCategory
        }
    }

    public async Task<SaveResult> UpdateAsync(CourseRequest request)
    {
        using var conn = db.CreateConnection();
        conn.Open();
        using var tx = conn.BeginTransaction();
        try
        {
            var affected = await conn.ExecuteAsync("""
                UPDATE Course
                SET Title = @Title, OfficialTitle = @OfficialTitle, CourseId = @CourseId, ProdCourseId = @ProdCourseId,
                    FriendlyUrl = @FriendlyUrl, DisplayOrder = @DisplayOrder, Partner_pkid = @PartnerPkid,
                    CourseGroup_pkid = @CourseGroupPkid, PublishStatus_pkid = @PublishStatusPkid,
                    ScheduleOn = @ScheduleOn, ScheduleOff = @ScheduleOff, Hour = @Hour, ListPrice = @ListPrice,
                    LearningCredit = @LearningCredit, Material = @Material, Objective = @Objective, Target = @Target,
                    Prerequisites = @Prerequisites, Outline = @Outline, TowardCertOrExam = @TowardCertOrExam,
                    Note = @Note, OtherInfo = @OtherInfo, CanRepeat = @CanRepeat
                WHERE pkid = @Pkid
                """, ToParams(request), tx);
            if (affected == 0)
            {
                tx.Rollback();
                return SaveResult.NotFound;
            }

            await conn.ExecuteAsync("""
                DELETE FROM CourseInCertification WHERE Course_pkid = @Pkid;
                DELETE FROM CourseJobCategories WHERE Course_pkid = @Pkid;
                """, new { request.Pkid }, tx);
            await InsertLinksAsync(conn, tx, request.Pkid, request);
            tx.Commit();
            return SaveResult.Saved;
        }
        catch (SqlException ex) when (ex.Number == ForeignKeyViolation)
        {
            tx.Rollback();
            return SaveResult.InvalidReference;
        }
    }

    public async Task<DeleteResult> DeleteAsync(int pkid)
    {
        using var conn = db.CreateConnection();
        try
        {
            // CourseInCertification / CourseJobCategories rows cascade.
            var affected = await conn.ExecuteAsync("DELETE FROM Course WHERE pkid = @pkid", new { pkid });
            return affected > 0 ? DeleteResult.Deleted : DeleteResult.NotFound;
        }
        catch (SqlException ex) when (ex.Number == ForeignKeyViolation)
        {
            return DeleteResult.InUse; // still referenced by CourseFAQ / CourseRelatedLink / HotCourse
        }
    }

    private static Course MapNav(Course c, PartnerLookup partner, CourseGroupLookup? group, PublishStatusLookup status)
    {
        c.Partner = partner;
        c.CourseGroup = group; // null when the LEFT JOIN misses
        c.PublishStatus = status;
        return c;
    }

    private static void AddDateBound(StringBuilder sql, DynamicParameters p, string column, string op, string name, DateOnly? value)
    {
        if (value is not { } date) return;
        sql.Append($" AND {column} {op} @{name}");
        p.Add(name, date.ToDateTime(TimeOnly.MinValue), DbType.Date);
    }

    /// <summary>Re-inserts the N-N rows (the caller has already deleted the old ones on update).</summary>
    private static async Task InsertLinksAsync(IDbConnection conn, IDbTransaction tx, int pkid, CourseRequest r)
    {
        var certs = r.CertificationPkids.Distinct().Select(id => new { Pkid = pkid, Id = id }).ToList();
        if (certs.Count > 0)
            await conn.ExecuteAsync(
                "INSERT INTO CourseInCertification (Course_pkid, Certification_pkid) VALUES (@Pkid, @Id)", certs, tx);

        var jobs = r.JobCategoryPkids.Distinct().Select(id => new { Pkid = pkid, Id = id }).ToList();
        if (jobs.Count > 0)
            await conn.ExecuteAsync(
                "INSERT INTO CourseJobCategories (Course_pkid, JobCategory_pkid) VALUES (@Pkid, @Id)", jobs, tx);
    }

    /// <summary>CourseId / ProdCourseId are varchar: send them as ANSI to match the column type.</summary>
    private static DynamicParameters ToParams(CourseRequest r)
    {
        var p = new DynamicParameters();
        p.Add("Pkid", r.Pkid);
        p.Add("Title", r.Title);
        p.Add("OfficialTitle", r.OfficialTitle);
        p.Add("CourseId", new DbString { Value = r.CourseId, IsAnsi = true, Length = 50 });
        p.Add("ProdCourseId", new DbString { Value = r.ProdCourseId, IsAnsi = true, Length = 50 });
        p.Add("FriendlyUrl", r.FriendlyUrl);
        p.Add("DisplayOrder", r.DisplayOrder!.Value);
        p.Add("PartnerPkid", r.PartnerPkid!.Value);
        p.Add("CourseGroupPkid", r.CourseGroupPkid, DbType.Int16);
        p.Add("PublishStatusPkid", r.PublishStatusPkid!.Value);
        p.Add("ScheduleOn", r.ScheduleOn!.Value.ToDateTime(TimeOnly.MinValue), DbType.Date);
        p.Add("ScheduleOff", r.ScheduleOff!.Value.ToDateTime(TimeOnly.MinValue), DbType.Date);
        p.Add("Hour", r.Hour!.Value);
        p.Add("ListPrice", r.ListPrice!.Value, DbType.Decimal, precision: 9, scale: 0);
        p.Add("LearningCredit", r.LearningCredit!.Value, DbType.Decimal, precision: 9, scale: 1);
        p.Add("Material", r.Material);
        p.Add("Objective", r.Objective);
        p.Add("Target", r.Target);
        p.Add("Prerequisites", r.Prerequisites);
        p.Add("Outline", r.Outline, DbType.String, size: -1);
        p.Add("TowardCertOrExam", r.TowardCertOrExam, DbType.String, size: -1);
        p.Add("Note", r.Note);
        p.Add("OtherInfo", r.OtherInfo);
        p.Add("CanRepeat", r.CanRepeat);
        return p;
    }
}
