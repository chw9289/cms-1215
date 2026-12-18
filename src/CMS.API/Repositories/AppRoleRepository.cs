using System.Data;
using System.Text;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;
using Microsoft.Data.SqlClient;

namespace CMS.API.Repositories;

public class AppRoleRepository(IDbConnectionFactory db) : IAppRoleRepository
{
    private const string SelectSql = """
        SELECT r.pkid AS Pkid, r.RoleId, r.RoleName, r.PermissionLevel, r.Description,
               (SELECT COUNT(*) FROM AppUserRole ur WHERE ur.RoleId = r.RoleId) AS UserCount
        FROM AppRole r
        """;

    private const string OrderBy = " ORDER BY r.RoleId ASC";

    public async Task<IEnumerable<AppRole>> GetAllAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<AppRole>(SelectSql + OrderBy);
    }

    public async Task<IEnumerable<AppRole>> QueryAsync(AppRoleQuery query)
    {
        var sql = new StringBuilder(SelectSql).Append(" WHERE 1 = 1");
        var p = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(query.Keyword))
        {
            sql.Append(" AND (r.RoleId LIKE @Keyword OR r.RoleName LIKE @Keyword)");
            p.Add("Keyword", SqlLike.Contains(query.Keyword));
        }
        if (query.PermissionLevelFrom.HasValue)
        {
            sql.Append(" AND r.PermissionLevel >= @PermissionLevelFrom");
            p.Add("PermissionLevelFrom", query.PermissionLevelFrom);
        }
        if (query.PermissionLevelTo.HasValue)
        {
            sql.Append(" AND r.PermissionLevel <= @PermissionLevelTo");
            p.Add("PermissionLevelTo", query.PermissionLevelTo);
        }
        sql.Append(OrderBy);

        using var conn = db.CreateConnection();
        return await conn.QueryAsync<AppRole>(sql.ToString(), p);
    }

    public async Task<AppRole?> GetByIdAsync(int pkid)
    {
        using var conn = db.CreateConnection();
        var role = await conn.QuerySingleOrDefaultAsync<AppRole>(SelectSql + " WHERE r.pkid = @pkid", new { pkid });
        if (role is null) return null;

        role.UserIds = (await conn.QueryAsync<string>(
            "SELECT UserId FROM AppUserRole WHERE RoleId = @RoleId ORDER BY UserId",
            new { role.RoleId })).ToList();
        return role;
    }

    public async Task<bool> RoleIdExistsAsync(string roleId)
    {
        using var conn = db.CreateConnection();
        return await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(*) FROM AppRole WHERE RoleId = @roleId", new { roleId }) > 0;
    }

    public async Task<int> CreateAsync(AppRoleRequest request)
    {
        using var conn = db.CreateConnection();
        conn.Open();
        using var tx = conn.BeginTransaction();

        int pkid;
        try
        {
            pkid = await conn.ExecuteScalarAsync<int>("""
                INSERT INTO AppRole (RoleId, RoleName, PermissionLevel, Description)
                VALUES (@RoleId, @RoleName, @PermissionLevel, @Description);
                SELECT CAST(SCOPE_IDENTITY() AS int);
                """, request, tx);
        }
        catch (SqlException ex) when (DuplicateKeyException.Matches(ex))
        {
            throw new DuplicateKeyException(ex);
        }

        await SyncUsersAsync(conn, tx, request.RoleId, request.UserIds);
        tx.Commit();
        return pkid;
    }

    public async Task<GuardedWrite> UpdateAsync(AppRoleRequest request)
    {
        using var conn = db.CreateConnection();
        conn.Open();
        using var tx = conn.BeginTransaction();
        if (!await AdminGuard.LockAsync(conn, tx)) return GuardedWrite.Busy; // disposing tx rolls back

        // RoleId is the table's natural PK (and FK target) — it is never changed on update.
        var roleId = await conn.ExecuteScalarAsync<string?>(
            "SELECT RoleId FROM AppRole WHERE pkid = @Pkid", new { request.Pkid }, tx);
        if (roleId is null) return GuardedWrite.NotFound;
        var adminsBefore = await AdminGuard.CountActiveAdminsAsync(conn, tx);

        await conn.ExecuteAsync("""
            UPDATE AppRole
            SET RoleName = @RoleName, PermissionLevel = @PermissionLevel, Description = @Description
            WHERE pkid = @Pkid
            """, request, tx);

        await SyncUsersAsync(conn, tx, roleId, request.UserIds);
        if (AdminGuard.LeftNoAdmin(adminsBefore, await AdminGuard.CountActiveAdminsAsync(conn, tx)))
        {
            tx.Rollback();
            return GuardedWrite.LastAdmin;
        }
        tx.Commit();
        return GuardedWrite.Done;
    }

    public async Task<bool> DeleteAsync(int pkid)
    {
        using var conn = db.CreateConnection();
        conn.Open();
        using var tx = conn.BeginTransaction();

        var roleId = await conn.ExecuteScalarAsync<string?>(
            "SELECT RoleId FROM AppRole WHERE pkid = @pkid", new { pkid }, tx);
        if (roleId is null) return false;

        await conn.ExecuteAsync("DELETE FROM AppUserRole WHERE RoleId = @roleId", new { roleId }, tx);
        await conn.ExecuteAsync("DELETE FROM AppRole WHERE pkid = @pkid", new { pkid }, tx);
        tx.Commit();
        return true;
    }

    /// <summary>n-n sync: delete-then-reinsert AppUserRole rows for the role.</summary>
    private static async Task SyncUsersAsync(IDbConnection conn, IDbTransaction tx, string roleId, IEnumerable<string> userIds)
    {
        await conn.ExecuteAsync("DELETE FROM AppUserRole WHERE RoleId = @roleId", new { roleId }, tx);

        var rows = userIds
            .Where(u => !string.IsNullOrWhiteSpace(u))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(userId => new { UserId = userId, RoleId = roleId })
            .ToList();
        // A user deleted since the controller checked the ids fails FK_AppUserRole_AppUser: ReferenceMissingException,
        // and disposing the caller's transaction rolls the whole write back.
        if (rows.Count > 0)
            await SqlErrors.TranslateAsync(() =>
                conn.ExecuteAsync("INSERT INTO AppUserRole (UserId, RoleId) VALUES (@UserId, @RoleId)", rows, tx));
    }
}
