using CMS.API.Data;
using Dapper;

namespace CMS.API.Repositories;

public class SysConfigRepository(IDbConnectionFactory db) : ISysConfigRepository
{
    public async Task<string?> GetValueAsync(string configKey)
    {
        using var conn = db.CreateConnection();
        return await conn.QuerySingleOrDefaultAsync<string?>(
            "SELECT configValue FROM SysConfig WHERE configKey = @configKey", new { configKey });
    }
}
