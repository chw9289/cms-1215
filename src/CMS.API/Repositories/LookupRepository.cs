using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class LookupRepository(IDbConnectionFactory db) : ILookupRepository
{
    public async Task<IEnumerable<AppUserLookup>> GetAppUsersAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<AppUserLookup>(
            "SELECT pkid AS Pkid, UserId, UserName FROM AppUser ORDER BY UserName, UserId");
    }

    public async Task<IEnumerable<AppRoleLookup>> GetAppRolesAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<AppRoleLookup>(
            "SELECT pkid AS Pkid, RoleId, RoleName FROM AppRole ORDER BY RoleId");
    }

    public async Task<IEnumerable<PublishStatusLookup>> GetPublishStatusesAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<PublishStatusLookup>(
            "SELECT pkid AS Pkid, Description FROM PublishStatus ORDER BY pkid");
    }

    public async Task<IEnumerable<PartnerLookup>> GetPartnersAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<PartnerLookup>(
            "SELECT pkid AS Pkid, Name FROM Partner ORDER BY DisplayOrder, pkid");
    }

    public async Task<IEnumerable<CourseGroupLookup>> GetCourseGroupsAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<CourseGroupLookup>(
            "SELECT pkid AS Pkid, Description FROM CourseGroup ORDER BY Description, pkid");
    }

    public async Task<IEnumerable<CourseLookup>> GetCoursesAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<CourseLookup>(
            "SELECT pkid AS Pkid, CourseId, Title FROM Course ORDER BY CourseId, pkid");
    }

    /// <summary>Certification.Title is nchar(100) and nullable → RTRIM / ISNULL.</summary>
    public async Task<IEnumerable<CertificationLookup>> GetCertificationsAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<CertificationLookup>("""
            SELECT c.pkid AS Pkid, ISNULL(RTRIM(c.Title), '') AS Title, p.Name AS PartnerName
            FROM Certification c
            JOIN Partner p ON p.pkid = c.Partner_pkid
            ORDER BY p.DisplayOrder, p.pkid, Title, c.pkid
            """);
    }

    public async Task<IEnumerable<JobCategoryLookup>> GetJobCategoriesAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<JobCategoryLookup>(
            "SELECT pkid AS Pkid, Description FROM JobCategory ORDER BY Description, pkid");
    }

    public async Task<IEnumerable<TrainingCenterLookup>> GetTrainingCentersAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<TrainingCenterLookup>(
            "SELECT pkid AS Pkid, Name FROM TrainingCenter ORDER BY DisplayOrder, pkid");
    }

    /// <summary>Newest code first (codes start with a date, e.g. 20251204_SkillTrainAI).</summary>
    public async Task<IEnumerable<PromotionLookup>> GetPromotionsAsync(string? keyword, int take)
    {
        var kw = keyword?.Trim();
        var where = string.IsNullOrEmpty(kw) ? "" : @"WHERE PromoCode LIKE @pattern ESCAPE '\'";
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<PromotionLookup>($"""
            SELECT TOP (@take) pkid AS Pkid, PromoCode, Topic, Description
            FROM Promotion2
            {where}
            ORDER BY PromoCode DESC, pkid DESC
            """, new { take, pattern = $"%{EscapeLike(kw)}%" });
    }

    /// <summary>Makes LIKE wildcards in user input literal (PromoCodes contain '_').</summary>
    private static string EscapeLike(string? s)
        => (s ?? "").Replace(@"\", @"\\").Replace("%", @"\%").Replace("_", @"\_").Replace("[", @"\[");
}
