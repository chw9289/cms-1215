using CMS.API.Models;
using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>In-memory IAppRoleRepository mirroring the SQL repository's behaviour.</summary>
public class FakeAppRoleRepository : IAppRoleRepository
{
    private readonly object _lock = new();
    private readonly List<AppRole> _roles = [];
    private int _nextPkid = 1;

    public FakeAppRoleRepository()
    {
        Seed("Admin", "Administrator", 1, "系統管理員", ["admin@example.com", "helen"]);
        Seed("User", "User", 100, "一般使用者", ["jenny"]);
        Seed("Editor", "Content Editor", 50, null, []);
    }

    private void Seed(string roleId, string name, int level, string? desc, List<string> users)
        => _roles.Add(new AppRole
        {
            Pkid = _nextPkid++, RoleId = roleId, RoleName = name, PermissionLevel = level,
            Description = desc, UserIds = users, UserCount = users.Count
        });

    private static AppRole Copy(AppRole r, bool withUsers) => new()
    {
        Pkid = r.Pkid, RoleId = r.RoleId, RoleName = r.RoleName, PermissionLevel = r.PermissionLevel,
        Description = r.Description, UserCount = r.UserIds.Count,
        UserIds = withUsers ? [.. r.UserIds.Order()] : []
    };

    public Task<IEnumerable<AppRole>> GetAllAsync()
    {
        lock (_lock)
            return Task.FromResult<IEnumerable<AppRole>>(
                _roles.OrderBy(r => r.RoleId).Select(r => Copy(r, false)).ToList());
    }

    public Task<IEnumerable<AppRole>> QueryAsync(AppRoleQuery q)
    {
        lock (_lock)
        {
            var kw = q.Keyword?.Trim();
            var result = _roles
                .Where(r => string.IsNullOrEmpty(kw)
                    || r.RoleId.Contains(kw, StringComparison.OrdinalIgnoreCase)
                    || r.RoleName.Contains(kw, StringComparison.OrdinalIgnoreCase))
                .Where(r => q.PermissionLevelFrom is null || r.PermissionLevel >= q.PermissionLevelFrom)
                .Where(r => q.PermissionLevelTo is null || r.PermissionLevel <= q.PermissionLevelTo)
                .OrderBy(r => r.RoleId)
                .Select(r => Copy(r, false))
                .ToList();
            return Task.FromResult<IEnumerable<AppRole>>(result);
        }
    }

    public Task<AppRole?> GetByIdAsync(int pkid)
    {
        lock (_lock)
        {
            var r = _roles.FirstOrDefault(x => x.Pkid == pkid);
            return Task.FromResult(r is null ? null : Copy(r, true));
        }
    }

    public Task<bool> RoleIdExistsAsync(string roleId)
    {
        lock (_lock)
            return Task.FromResult(_roles.Any(r => string.Equals(r.RoleId, roleId, StringComparison.OrdinalIgnoreCase)));
    }

    public Task<int> CreateAsync(AppRoleRequest req)
    {
        lock (_lock)
        {
            var role = new AppRole
            {
                Pkid = _nextPkid++, RoleId = req.RoleId, RoleName = req.RoleName,
                PermissionLevel = req.PermissionLevel, Description = req.Description,
                UserIds = req.UserIds.Distinct().ToList()
            };
            _roles.Add(role);
            return Task.FromResult(role.Pkid);
        }
    }

    /// <summary>Whether a UserId is an active user; the factory wires it to the user fake (Admin guard).</summary>
    public Func<string, bool> IsActiveUser { get; set; } = _ => true;

    public Task<GuardedWrite> UpdateAsync(AppRoleRequest req)
    {
        lock (_lock)
        {
            var r = _roles.FirstOrDefault(x => x.Pkid == req.Pkid);
            if (r is null) return Task.FromResult(GuardedWrite.NotFound);
            if (string.Equals(r.RoleId, "Admin", StringComparison.OrdinalIgnoreCase)
                && r.UserIds.Any(IsActiveUser) && !req.UserIds.Any(IsActiveUser))
                return Task.FromResult(GuardedWrite.LastAdmin);
            r.RoleName = req.RoleName;
            r.PermissionLevel = req.PermissionLevel;
            r.Description = req.Description;
            r.UserIds = req.UserIds.Distinct().ToList();
            return Task.FromResult(GuardedWrite.Done);
        }
    }

    /// <summary>Called with the RoleId of each deleted role (the factory wires the FK cascade to menu grants).</summary>
    public Action<string>? RoleDeleted { get; set; }

    public Task<bool> DeleteAsync(int pkid)
    {
        string? roleId;
        lock (_lock)
        {
            roleId = _roles.SingleOrDefault(r => r.Pkid == pkid)?.RoleId;
            _roles.RemoveAll(r => r.Pkid == pkid);
        }
        if (roleId is not null) RoleDeleted?.Invoke(roleId);
        return Task.FromResult(roleId is not null);
    }
}
