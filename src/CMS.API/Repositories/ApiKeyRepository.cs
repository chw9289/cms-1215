using System.Data;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class ApiKeyRepository(IDbConnectionFactory db) : IApiKeyRepository
{
    private const string SelectSql = """
        SELECT pkid AS Pkid, Name, KeyPrefix, CreatedAt, LastUsedAt, RevokedAt
        FROM AppUserApiKey
        """;

    public async Task<IEnumerable<ApiKey>> ListAsync(string userId)
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<ApiKey>(SelectSql + " WHERE UserId = @userId ORDER BY CreatedAt DESC, pkid DESC", new { userId });
    }

    public async Task<ApiKey?> CreateAsync(string userId, string name, string keyHash, string keyPrefix, int maxActive)
    {
        using var conn = db.CreateConnection();
        conn.Open();
        using var tx = conn.BeginTransaction(IsolationLevel.Serializable);

        // UPDLOCK + serializable range lock on the user's rows: two creates for one user can't both pass the count.
        var active = await conn.ExecuteScalarAsync<int>("""
            SELECT COUNT(*) FROM AppUserApiKey WITH (UPDLOCK, HOLDLOCK)
            WHERE UserId = @userId AND RevokedAt IS NULL
            """, new { userId }, tx);
        if (active >= maxActive) return null;

        var pkid = await SqlErrors.TranslateAsync(() => conn.ExecuteScalarAsync<int>("""
            INSERT INTO AppUserApiKey (UserId, Name, KeyHash, KeyPrefix, CreatedAt)
            VALUES (@userId, @name, @keyHash, @keyPrefix, GETUTCDATE());
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, new { userId, name, keyHash, keyPrefix }, tx));
        var created = await conn.QuerySingleAsync<ApiKey>(SelectSql + " WHERE pkid = @pkid", new { pkid }, tx);
        tx.Commit();
        return created;
    }

    public async Task<bool> RevokeAsync(string userId, int pkid)
    {
        using var conn = db.CreateConnection();
        var found = await conn.ExecuteAsync("""
            UPDATE AppUserApiKey SET RevokedAt = ISNULL(RevokedAt, GETUTCDATE())
            WHERE pkid = @pkid AND UserId = @userId
            """, new { pkid, userId });
        return found > 0;
    }

    public async Task<ApiKeyCredential?> FindByHashAsync(string keyHash)
    {
        using var conn = db.CreateConnection();
        return await conn.QuerySingleOrDefaultAsync<ApiKeyCredential>(
            "SELECT pkid AS Pkid, UserId, RevokedAt FROM AppUserApiKey WHERE KeyHash = @keyHash", new { keyHash });
    }

    public async Task TouchAsync(int pkid)
    {
        using var conn = db.CreateConnection();
        await conn.ExecuteAsync("UPDATE AppUserApiKey SET LastUsedAt = GETUTCDATE() WHERE pkid = @pkid", new { pkid });
    }
}
