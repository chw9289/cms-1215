using System.Data;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

/// <summary>Result of a user / role write that could take the Admin role away from its last active user.</summary>
public enum GuardedWrite { Done, NotFound, LastAdmin }

/// <summary>
/// Keeps at least one active user in the Admin role. Every write that can change who is an active Admin runs
/// <see cref="LockAsync"/> first: an exclusive app lock held for the transaction, so two Admins demoting each
/// other at the same moment are handled one after the other, and the second sees the first's change.
/// </summary>
internal static class AdminGuard
{
    public static Task LockAsync(IDbConnection conn, IDbTransaction tx)
        => conn.ExecuteAsync(
            "EXEC sp_getapplock @Resource = 'cms-admin-role', @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 15000",
            transaction: tx);

    public static Task<int> CountActiveAdminsAsync(IDbConnection conn, IDbTransaction tx)
        => conn.ExecuteScalarAsync<int>("""
            SELECT COUNT(DISTINCT u.UserId) FROM AppUser u
            JOIN AppUserRole ur ON ur.UserId = u.UserId
            WHERE u.IsActive = 1 AND ur.RoleId = @role
            """, new { role = AuthPolicies.AdminRole }, tx);

    /// <summary>True when the write took the last active Admin away (there was one before, none after).</summary>
    public static bool LeftNoAdmin(int before, int after) => before > 0 && after == 0;
}
