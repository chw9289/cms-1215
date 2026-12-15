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
}
