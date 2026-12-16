using System.Data;
using System.Text;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class AppUserRepository(IDbConnectionFactory db) : IAppUserRepository
{
    // PasswordHash is deliberately never selected.
    private const string SelectSql = """
        SELECT u.pkid AS Pkid, u.UserId, u.UserName, u.IsActive, u.PasswordUpdatedTime,
               (SELECT COUNT(*) FROM AppUserRole ur WHERE ur.UserId = u.UserId) AS RoleCount
        FROM AppUser u
        """;

    private const string OrderBy = " ORDER BY u.UserId ASC";

    public async Task<IEnumerable<AppUser>> GetAllAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<AppUser>(SelectSql + OrderBy);
    }

    public async Task<IEnumerable<AppUser>> QueryAsync(AppUserQuery query)
    {
        var sql = new StringBuilder(SelectSql).Append(" WHERE 1 = 1");
        var p = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(query.Keyword))
        {
            sql.Append(" AND (u.UserId LIKE @Keyword OR u.UserName LIKE @Keyword)");
            p.Add("Keyword", $"%{query.Keyword.Trim()}%");
        }
        if (query.IsActive.HasValue)
        {
            sql.Append(" AND u.IsActive = @IsActive");
            p.Add("IsActive", query.IsActive);
        }
        if (!string.IsNullOrWhiteSpace(query.RoleId))
        {
            sql.Append(" AND EXISTS (SELECT 1 FROM AppUserRole ur WHERE ur.UserId = u.UserId AND ur.RoleId = @RoleId)");
            p.Add("RoleId", query.RoleId.Trim());
        }
        if (query.PasswordUpdatedFrom.HasValue)
        {
            sql.Append(" AND u.PasswordUpdatedTime >= @PasswordUpdatedFrom");
            p.Add("PasswordUpdatedFrom", query.PasswordUpdatedFrom.Value.ToDateTime(TimeOnly.MinValue), DbType.DateTime);
        }
        if (query.PasswordUpdatedTo.HasValue)
        {
            // inclusive end date: anything before the start of the following day
            sql.Append(" AND u.PasswordUpdatedTime < @PasswordUpdatedToExclusive");
            p.Add("PasswordUpdatedToExclusive",
                query.PasswordUpdatedTo.Value.AddDays(1).ToDateTime(TimeOnly.MinValue), DbType.DateTime);
        }
        sql.Append(OrderBy);

        using var conn = db.CreateConnection();
        return await conn.QueryAsync<AppUser>(sql.ToString(), p);
    }

    public async Task<AppUser?> GetByIdAsync(int pkid)
    {
        using var conn = db.CreateConnection();
        var user = await conn.QuerySingleOrDefaultAsync<AppUser>(SelectSql + " WHERE u.pkid = @pkid", new { pkid });
        if (user is null) return null;

        user.RoleIds = (await conn.QueryAsync<string>(
            "SELECT RoleId FROM AppUserRole WHERE UserId = @UserId ORDER BY RoleId",
            new { user.UserId })).ToList();
        return user;
    }

    public async Task<bool> UserIdExistsAsync(string userId)
    {
        using var conn = db.CreateConnection();
        return await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(*) FROM AppUser WHERE UserId = @userId", new { userId }) > 0;
    }

    public async Task<int> CreateAsync(AppUserRequest request, string passwordHash)
    {
        using var conn = db.CreateConnection();
        conn.Open();
        using var tx = conn.BeginTransaction();

        var pkid = await conn.ExecuteScalarAsync<int>("""
            INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash, PasswordUpdatedTime)
            VALUES (@UserId, @UserName, @IsActive, @PasswordHash, GETUTCDATE());
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """,
            new { request.UserId, request.UserName, request.IsActive, PasswordHash = passwordHash }, tx);

        await SyncRolesAsync(conn, tx, request.UserId, request.RoleIds);
        tx.Commit();
        return pkid;
    }

    public async Task<bool> UpdateAsync(AppUserRequest request)
    {
        using var conn = db.CreateConnection();
        conn.Open();
        using var tx = conn.BeginTransaction();

        // UserId is the table's natural PK (and FK target) — it is never changed on update.
        var userId = await conn.ExecuteScalarAsync<string?>(
            "SELECT UserId FROM AppUser WHERE pkid = @Pkid", new { request.Pkid }, tx);
        if (userId is null) return false;

        // PasswordHash / PasswordUpdatedTime are only changed by ResetPasswordAsync.
        await conn.ExecuteAsync(
            "UPDATE AppUser SET UserName = @UserName, IsActive = @IsActive WHERE pkid = @Pkid",
            new { request.UserName, request.IsActive, request.Pkid }, tx);

        await SyncRolesAsync(conn, tx, userId, request.RoleIds);
        tx.Commit();
        return true;
    }

    public async Task<bool> ResetPasswordAsync(int pkid, string passwordHash)
    {
        using var conn = db.CreateConnection();
        return await conn.ExecuteAsync(
            "UPDATE AppUser SET PasswordHash = @passwordHash, PasswordUpdatedTime = GETUTCDATE() WHERE pkid = @pkid",
            new { pkid, passwordHash }) > 0;
    }

    public async Task<bool> UpdateUserNameAsync(string userId, string userName)
    {
        using var conn = db.CreateConnection();
        return await conn.ExecuteAsync(
            "UPDATE AppUser SET UserName = @userName WHERE UserId = @userId",
            new { userId, userName }) > 0;
    }

    public async Task<bool> ChangePasswordAsync(string userId, string passwordHash)
    {
        using var conn = db.CreateConnection();
        return await conn.ExecuteAsync(
            "UPDATE AppUser SET PasswordHash = @passwordHash, PasswordUpdatedTime = GETUTCDATE() WHERE UserId = @userId",
            new { userId, passwordHash }) > 0;
    }

    public async Task<bool> DeleteAsync(int pkid)
    {
        using var conn = db.CreateConnection();
        conn.Open();
        using var tx = conn.BeginTransaction();

        var userId = await conn.ExecuteScalarAsync<string?>(
            "SELECT UserId FROM AppUser WHERE pkid = @pkid", new { pkid }, tx);
        if (userId is null) return false;

        await conn.ExecuteAsync("DELETE FROM AppUserRole WHERE UserId = @userId", new { userId }, tx);
        await conn.ExecuteAsync("DELETE FROM AppUser WHERE pkid = @pkid", new { pkid }, tx);
        tx.Commit();
        return true;
    }

    public async Task<AppUserCredential?> GetCredentialAsync(string userId)
    {
        using var conn = db.CreateConnection();
        var credential = await conn.QuerySingleOrDefaultAsync<AppUserCredential>(
            "SELECT UserId, UserName, IsActive, PasswordHash FROM AppUser WHERE UserId = @userId",
            new { userId });
        if (credential is null) return null;

        credential.RoleIds = (await conn.QueryAsync<string>(
            "SELECT RoleId FROM AppUserRole WHERE UserId = @UserId ORDER BY RoleId",
            new { credential.UserId })).ToList();
        return credential;
    }

    /// <summary>n-n sync: delete-then-reinsert AppUserRole rows for the user.</summary>
    private static async Task SyncRolesAsync(IDbConnection conn, IDbTransaction tx, string userId, IEnumerable<string> roleIds)
    {
        await conn.ExecuteAsync("DELETE FROM AppUserRole WHERE UserId = @userId", new { userId }, tx);

        var rows = roleIds
            .Where(r => !string.IsNullOrWhiteSpace(r))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(roleId => new { UserId = userId, RoleId = roleId })
            .ToList();
        if (rows.Count > 0)
            await conn.ExecuteAsync("INSERT INTO AppUserRole (UserId, RoleId) VALUES (@UserId, @RoleId)", rows, tx);
    }
}
