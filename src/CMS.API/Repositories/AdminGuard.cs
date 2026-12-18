using System.Data;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

/// <summary>Result of a user / role write that could take the Admin role away from its last active user.</summary>
/// <summary>InUse: a delete refused because other rows still reference the user (API keys, token usage).</summary>
public enum GuardedWrite { Done, NotFound, LastAdmin, Busy, InUse }

/// <summary>
/// Keeps at least one active user in the Admin role. Every write that can change who is an active Admin runs
/// <see cref="LockAsync"/> first: an exclusive app lock held for the transaction, so two Admins demoting each
/// other at the same moment are handled one after the other, and the second sees the first's change.
/// </summary>
internal static class AdminGuard
{
    /// <summary>
    /// False when the lock was not granted (timeout, cancel, deadlock): sp_getapplock reports that only through its
    /// return value, so the caller must stop (<see cref="GuardedWrite.Busy"/>) instead of writing unguarded.
    /// </summary>
    public static async Task<bool> LockAsync(IDbConnection conn, IDbTransaction tx)
        => await conn.ExecuteScalarAsync<int>("""
            DECLARE @result int;
            EXEC @result = sp_getapplock @Resource = 'cms-admin-role', @LockMode = 'Exclusive',
                                         @LockOwner = 'Transaction', @LockTimeout = 15000;
            SELECT @result;
            """, transaction: tx) >= 0;

    public static Task<int> CountActiveAdminsAsync(IDbConnection conn, IDbTransaction tx)
        => conn.ExecuteScalarAsync<int>("""
            SELECT COUNT(DISTINCT u.UserId) FROM AppUser u
            JOIN AppUserRole ur ON ur.UserId = u.UserId
            WHERE u.IsActive = 1 AND ur.RoleId = @role
            """, new { role = AuthPolicies.AdminRole }, tx);

    /// <summary>True when the write took the last active Admin away (there was one before, none after).</summary>
    public static bool LeftNoAdmin(int before, int after) => before > 0 && after == 0;
}
