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
}
