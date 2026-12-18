using CMS.API.Models;
using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>In-memory IAppUserRepository mirroring the SQL repository's behaviour.
/// Keeps the password hash privately (like the DB column) so tests can inspect it via <see cref="GetPasswordHash"/>.</summary>
public class FakeAppUserRepository : IAppUserRepository
{
    private sealed class Row
    {
        public required AppUser User;
        public required string PasswordHash;
    }

    private readonly object _lock = new();
    private readonly List<Row> _rows = [];
    private int _nextPkid = 1;

    public FakeAppUserRepository()
    {
        Seed("admin@example.com", "System Admin", true, new DateTime(2026, 1, 10, 8, 0, 0), ["Admin"]);
        Seed("helen", "Helen Lin", true, new DateTime(2026, 3, 5, 23, 30, 0), ["Admin", "Editor"]);
        Seed("jenny", "Jenny Tsao", false, null, ["User"]);
    }

    private void Seed(string userId, string name, bool active, DateTime? pwdTime, List<string> roles)
    {
        var pkid = _nextPkid++;
        _rows.Add(new Row
        {
            User = new AppUser
            {
                Pkid = pkid, UserId = userId, UserName = name, IsActive = active,
                PasswordUpdatedTime = pwdTime, RoleIds = roles,
            },
            PasswordHash = $"seed-hash-{pkid}",
        });
    }

    /// <summary>Test hook: the stored PasswordHash (never exposed through the API).</summary>
    public string? GetPasswordHash(int pkid)
    {
        lock (_lock) return _rows.FirstOrDefault(r => r.User.Pkid == pkid)?.PasswordHash;
    }

    private static AppUser Copy(AppUser u, bool withRoles) => new()
    {
        Pkid = u.Pkid, UserId = u.UserId, UserName = u.UserName, IsActive = u.IsActive,
        PasswordUpdatedTime = u.PasswordUpdatedTime, RoleCount = u.RoleIds.Count,
        RoleIds = withRoles ? [.. u.RoleIds.Order(StringComparer.OrdinalIgnoreCase)] : [],
    };

    private IEnumerable<AppUser> Ordered()
        => _rows.Select(r => r.User).OrderBy(u => u.UserId, StringComparer.OrdinalIgnoreCase);

    public Task<IEnumerable<AppUser>> GetAllAsync()
    {
        lock (_lock)
            return Task.FromResult<IEnumerable<AppUser>>(Ordered().Select(u => Copy(u, false)).ToList());
    }

    public Task<IEnumerable<AppUser>> QueryAsync(AppUserQuery q)
    {
        lock (_lock)
        {
            var kw = q.Keyword?.Trim();
            var roleId = q.RoleId?.Trim();
            var from = q.PasswordUpdatedFrom?.UtcDateTime; // seed times are UTC, like the database
            var toExclusive = q.PasswordUpdatedBefore?.UtcDateTime;
            var result = Ordered()
                .Where(u => string.IsNullOrEmpty(kw)
                    || u.UserId.Contains(kw, StringComparison.OrdinalIgnoreCase)
                    || u.UserName.Contains(kw, StringComparison.OrdinalIgnoreCase))
                .Where(u => q.IsActive is null || u.IsActive == q.IsActive)
                .Where(u => string.IsNullOrEmpty(roleId)
                    || u.RoleIds.Contains(roleId, StringComparer.OrdinalIgnoreCase))
                .Where(u => from is null || u.PasswordUpdatedTime >= from)
                .Where(u => toExclusive is null || u.PasswordUpdatedTime < toExclusive)
                .Select(u => Copy(u, false))
                .ToList();
            return Task.FromResult<IEnumerable<AppUser>>(result);
        }
    }

    public Task<AppUser?> GetByIdAsync(int pkid)
    {
        lock (_lock)
        {
            var u = _rows.FirstOrDefault(r => r.User.Pkid == pkid)?.User;
            return Task.FromResult(u is null ? null : Copy(u, true));
        }
    }

    public Task<bool> UserIdExistsAsync(string userId)
    {
        lock (_lock)
            return Task.FromResult(_rows.Any(r => string.Equals(r.User.UserId, userId, StringComparison.OrdinalIgnoreCase)));
    }

    /// <summary>Simulates a concurrent create: the next CreateAsync throws like a unique-key violation.</summary>
    public bool ThrowDuplicateOnNextCreate { get; set; }

    /// <summary>Simulates another Admin acting after the controller's checks: runs once, at the start of the next
    /// create or update (e.g. deleting a role the request names).</summary>
    public Action? BeforeNextWrite { get; set; }

    /// <summary>Whether a RoleId exists; the factory wires it to the role fake (FK_AppUserRole_AppRole).</summary>
    public Func<string, bool> RoleExists { get; set; } = _ => true;

    private void RunBeforeNextWrite()
    {
        var action = BeforeNextWrite;
        BeforeNextWrite = null;
        action?.Invoke();
    }

    /// <summary>Like SqlErrors.TranslateAsync on the AppUserRole insert failing with 547.</summary>
    private void RequireRolesExist(IEnumerable<string> roleIds)
    {
        if (roleIds.Any(r => !RoleExists(r)))
            throw new ReferenceMissingException(new InvalidOperationException("simulated 547"));
    }

    public Task<int> CreateAsync(AppUserRequest req, string passwordHash)
    {
        if (ThrowDuplicateOnNextCreate)
        {
            ThrowDuplicateOnNextCreate = false;
            throw new DuplicateKeyException(new InvalidOperationException("simulated 2627"));
        }
        RunBeforeNextWrite();
        RequireRolesExist(DistinctRoles(req.RoleIds));
        lock (_lock)
        {
            var user = new AppUser
            {
                Pkid = _nextPkid++, UserId = req.UserId, UserName = req.UserName, IsActive = req.IsActive,
                PasswordUpdatedTime = DateTime.UtcNow, RoleIds = DistinctRoles(req.RoleIds),
            };
            _rows.Add(new Row { User = user, PasswordHash = passwordHash });
            return Task.FromResult(user.Pkid);
        }
    }

    /// <summary>Simulates the Admin lock not being granted: the next update or delete returns Busy, saving nothing.</summary>
    public bool BusyOnNextWrite { get; set; }

    public Task<GuardedWrite> UpdateAsync(AppUserRequest req)
    {
        RunBeforeNextWrite();
        RequireRolesExist(DistinctRoles(req.RoleIds));  // outside _lock: the role fake calls back into this one
        lock (_lock)
        {
            if (BusyOnNextWrite) { BusyOnNextWrite = false; return Task.FromResult(GuardedWrite.Busy); }
            var u = _rows.FirstOrDefault(r => r.User.Pkid == req.Pkid)?.User;
            if (u is null) return Task.FromResult(GuardedWrite.NotFound);
            var roles = DistinctRoles(req.RoleIds);
            var before = ActiveAdmins();
            var after = ActiveAdmins(u.UserId) + (req.IsActive && IsAdmin(roles) ? 1 : 0);
            if (before > 0 && after == 0) return Task.FromResult(GuardedWrite.LastAdmin);
            u.UserName = req.UserName;
            u.IsActive = req.IsActive;
            u.RoleIds = roles;
            return Task.FromResult(GuardedWrite.Done);
        }
    }

    private static bool IsAdmin(IEnumerable<string> roles) => roles.Contains("Admin", StringComparer.OrdinalIgnoreCase);

    /// <summary>Active users holding Admin, leaving out <paramref name="exceptUserId"/>. Call inside the lock.</summary>
    private int ActiveAdmins(string? exceptUserId = null)
        => _rows.Count(r => r.User.IsActive && IsAdmin(r.User.RoleIds)
            && !string.Equals(r.User.UserId, exceptUserId, StringComparison.OrdinalIgnoreCase));

    /// <summary>Whether a user with this UserId exists (case-insensitive, like the default collation).</summary>
    public bool UserExists(string userId)
    {
        lock (_lock)
            return _rows.Any(r => string.Equals(r.User.UserId, userId, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>Whether the user exists and is active (case-insensitive), for the role fake's Admin guard.</summary>
    public bool IsActiveUser(string userId)
    {
        lock (_lock)
            return _rows.Any(r => r.User.IsActive && string.Equals(r.User.UserId, userId, StringComparison.OrdinalIgnoreCase));
    }

    public Task<bool> UpdateUserNameAsync(string userId, string userName)
    {
        lock (_lock)
        {
            // Case-insensitive like the default SQL Server collation.
            var u = _rows.FirstOrDefault(r => string.Equals(r.User.UserId, userId, StringComparison.OrdinalIgnoreCase))?.User;
            if (u is null) return Task.FromResult(false);
            u.UserName = userName;
            return Task.FromResult(true);
        }
    }

    public Task<bool> SetPasswordAsync(string userId, string passwordHash)
    {
        lock (_lock)
        {
            // Case-insensitive like the default SQL Server collation.
            var row = _rows.FirstOrDefault(r => string.Equals(r.User.UserId, userId, StringComparison.OrdinalIgnoreCase));
            if (row is null) return Task.FromResult(false);
            row.PasswordHash = passwordHash;
            row.User.PasswordUpdatedTime = DateTime.UtcNow;
            return Task.FromResult(true);
        }
    }

    public Task UpgradePasswordHashAsync(string userId, string currentHash, string newHash)
    {
        lock (_lock)
        {
            var row = _rows.FirstOrDefault(r => string.Equals(r.User.UserId, userId, StringComparison.OrdinalIgnoreCase));
            if (row is not null && row.PasswordHash == currentHash) row.PasswordHash = newHash;
            return Task.CompletedTask;
        }
    }

    /// <summary>Whether other rows still reference a UserId; the factory wires it to the API key and token usage fakes
    /// (FK_AppUserApiKey_AppUser and FK_TokenUsage_AppUser do not cascade, so the SQL delete fails with 547).</summary>
    public Func<string, bool> IsReferenced { get; set; } = _ => false;

    public Task<GuardedWrite> DeleteAsync(int pkid)
    {
        lock (_lock)
        {
            if (BusyOnNextWrite) { BusyOnNextWrite = false; return Task.FromResult(GuardedWrite.Busy); }
            var u = _rows.FirstOrDefault(r => r.User.Pkid == pkid)?.User;
            if (u is null) return Task.FromResult(GuardedWrite.NotFound);
            if (IsReferenced(u.UserId)) return Task.FromResult(GuardedWrite.InUse);
            if (ActiveAdmins() > 0 && ActiveAdmins(u.UserId) == 0) return Task.FromResult(GuardedWrite.LastAdmin);
            _rows.RemoveAll(r => r.User.Pkid == pkid);
            return Task.FromResult(GuardedWrite.Done);
        }
    }

    public Task<IReadOnlyList<string>> ExistingUserIdsAsync(IEnumerable<string> userIds)
    {
        lock (_lock)
            return Task.FromResult<IReadOnlyList<string>>(_rows.Select(r => r.User.UserId)
                .Where(u => userIds.Contains(u, StringComparer.OrdinalIgnoreCase)).ToList());
    }

    public Task<AppUserCredential?> GetCredentialAsync(string userId)
    {
        lock (_lock)
        {
            // Case-insensitive like the default SQL Server collation; the controller enforces the exact match.
            var row = _rows.FirstOrDefault(r => string.Equals(r.User.UserId, userId, StringComparison.OrdinalIgnoreCase));
            return Task.FromResult(row is null ? null : new AppUserCredential
            {
                UserId = row.User.UserId, UserName = row.User.UserName, IsActive = row.User.IsActive,
                PasswordHash = row.PasswordHash, RoleIds = [.. row.User.RoleIds],
                PasswordUpdatedTime = row.User.PasswordUpdatedTime,
            });
        }
    }

    /// <summary>Test hook: set the stored hash by UserId.</summary>
    public void SetPasswordHash(string userId, string passwordHash)
    {
        lock (_lock) _rows.Single(r => r.User.UserId == userId).PasswordHash = passwordHash;
    }

    private static List<string> DistinctRoles(IEnumerable<string> roleIds)
        => roleIds.Where(r => !string.IsNullOrWhiteSpace(r)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
}
