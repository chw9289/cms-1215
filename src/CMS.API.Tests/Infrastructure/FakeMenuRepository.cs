using CMS.API.Models;
using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>
/// In-memory IMenuRepository holding raw data only, like the SQL repository (visibility rules live in the API).
/// Seeded like database/menu.sql: 首頁 + 課程管理 items granted to User and Editor, 系統管理 items to nobody.
/// </summary>
public class FakeMenuRepository : IMenuRepository
{
    public const int HomeGroup = 1, AdminGroup = 2, CourseGroup = 3;

    private readonly object _lock = new();
    private readonly List<MenuGroup> _groups = [];
    private readonly List<MenuItem> _items = [];
    private readonly List<(string RoleId, int ItemPkid)> _grants = [];
    private int _nextGroup = 1, _nextItem = 1;

    public FakeMenuRepository()
    {
        var home = AddGroup("首頁", "Home", "pi pi-home", 1);
        var admin = AddGroup("系統管理", "Admin", "pi pi-shield", 2);
        var course = AddGroup("課程管理", "Course", "pi pi-book", 3);

        AddItem(home, "上稿作業", "FeaturedPromoItem", "/featured-promo-items", "pi pi-megaphone", 1);
        AddItem(admin, "角色", "AppRole", "/app-roles", "pi pi-id-card", 1);
        AddItem(admin, "使用者", "AppUser", "/app-users", "pi pi-user", 2);
        AddItem(admin, "發布狀態", "PublishStatus", "/publish-statuses", "pi pi-flag", 3);
        AddItem(course, "課程", "Course", "/courses", "pi pi-graduation-cap", 1);
        AddItem(course, "合作廠商", "Partner", "/partners", "pi pi-building", 2);
        AddItem(course, "課程群組", "Course Group", "/course-groups", "pi pi-sitemap", 3);

        foreach (var role in new[] { "User", "Editor" })
            foreach (var item in _items.Where(i => i.MenuGroupPkid != admin))
                Grant(role, item.Pkid);

        // Added after the initial seed (no grants), as in database/menu.sql.
        AddItem(admin, "選單管理", "Menu", "/menu-groups", "pi pi-bars", 4);
        AddItem(admin, "選單權限", "Menu Auth", "/menu-authorizations", "pi pi-lock", 5);
    }

    /// <summary>RoleIds that hold a grant on the item (for asserting cascades).</summary>
    public IReadOnlyList<string> GrantedRoles(int itemPkid)
    {
        lock (_lock) return [.. _grants.Where(g => g.ItemPkid == itemPkid).Select(g => g.RoleId)];
    }

    public MenuItem Item(int pkid)
    {
        lock (_lock) return Copy(_items.Single(i => i.Pkid == pkid));
    }

    public MenuGroup Group(int pkid)
    {
        lock (_lock) return CopyGroup(_groups.Single(g => g.Pkid == pkid));
    }

    public bool HasGroup(int pkid)
    {
        lock (_lock) return _groups.Any(g => g.Pkid == pkid);
    }

    public bool HasItem(int pkid)
    {
        lock (_lock) return _items.Any(i => i.Pkid == pkid);
    }

    // ---------- Test setup ----------

    public int AddGroup(string zh, string en, string? icon, int order, bool isActive = true)
    {
        lock (_lock)
        {
            _groups.Add(new MenuGroup { Pkid = _nextGroup, LabelZh = zh, LabelEn = en, Icon = icon, DisplayOrder = order, IsActive = isActive });
            return _nextGroup++;
        }
    }

    public int AddItem(int groupPkid, string zh, string en, string route, string? icon, int order, bool isActive = true)
    {
        lock (_lock)
        {
            _items.Add(new MenuItem
            {
                Pkid = _nextItem, MenuGroupPkid = groupPkid, LabelZh = zh, LabelEn = en, Route = route,
                Icon = icon, DisplayOrder = order, IsActive = isActive,
            });
            return _nextItem++;
        }
    }

    public void Grant(string roleId, int itemPkid)
    {
        lock (_lock) _grants.Add((roleId, itemPkid));
    }

    /// <summary>Mirrors FK_AppRoleMenuItem_AppRole ON DELETE CASCADE.</summary>
    public void RemoveRole(string roleId)
    {
        lock (_lock) _grants.RemoveAll(g => string.Equals(g.RoleId, roleId, StringComparison.OrdinalIgnoreCase));
    }

    public void Revoke(string roleId, int itemPkid)
    {
        lock (_lock) _grants.RemoveAll(g => g.RoleId == roleId && g.ItemPkid == itemPkid);
    }

    public int ItemPkid(string route)
    {
        lock (_lock) return _items.Single(i => i.Route == route).Pkid;
    }

    public void SetGroupActive(int pkid, bool isActive)
    {
        lock (_lock) _groups.Single(g => g.Pkid == pkid).IsActive = isActive;
    }

    public void SetItemActive(string route, bool isActive)
    {
        lock (_lock) _items.Single(i => i.Route == route).IsActive = isActive;
    }

    public void SetGroupOrder(int pkid, int order)
    {
        lock (_lock) _groups.Single(g => g.Pkid == pkid).DisplayOrder = order;
    }

    public void SetItemOrder(string route, int order)
    {
        lock (_lock) _items.Single(i => i.Route == route).DisplayOrder = order;
    }

    // ---------- IMenuRepository (unordered on purpose: ordering is the API's job) ----------

    public Task<IReadOnlyList<MenuGroup>> GetTreeAsync()
    {
        lock (_lock)
            return Task.FromResult<IReadOnlyList<MenuGroup>>(_groups.AsEnumerable().Reverse().Select(CopyGroup).ToList());
    }

    public Task<IReadOnlyCollection<int>> GetGrantedItemPkidsAsync(IReadOnlyCollection<string> roleIds)
    {
        lock (_lock)
            return Task.FromResult<IReadOnlyCollection<int>>(_grants
                .Where(g => roleIds.Contains(g.RoleId, StringComparer.OrdinalIgnoreCase))
                .Select(g => g.ItemPkid).Distinct().ToList());
    }

    // ---------- Write side ----------

    public Task<MenuGroup?> GetGroupAsync(int pkid)
    {
        lock (_lock)
            return Task.FromResult(_groups.SingleOrDefault(g => g.Pkid == pkid) is { } g ? CopyGroup(g) : null);
    }

    public Task<int> CreateGroupAsync(MenuGroupRequest request)
    {
        lock (_lock)
            return Task.FromResult(AddGroup(request.LabelZh, request.LabelEn, request.Icon,
                _groups.Select(g => g.DisplayOrder).DefaultIfEmpty(0).Max() + 1, request.IsActive));
    }

    public Task<bool> UpdateGroupAsync(int pkid, MenuGroupRequest request)
    {
        lock (_lock)
        {
            var g = _groups.SingleOrDefault(g => g.Pkid == pkid);
            if (g is null) return Task.FromResult(false);
            (g.LabelZh, g.LabelEn, g.Icon, g.IsActive) = (request.LabelZh, request.LabelEn, request.Icon, request.IsActive);
            return Task.FromResult(true);
        }
    }

    /// <summary>
    /// Simulates another Admin's change landing between the controller's checks and the write: the next
    /// create/update item, group delete or grant replace throws this (as the real repository translates SQL errors).
    /// </summary>
    public Exception? FailNextWrite { get; set; }

    private void ThrowIfFailing()
    {
        if (FailNextWrite is not { } ex) return;
        FailNextWrite = null;
        throw ex;
    }

    public Task<bool> DeleteGroupAsync(int pkid)
    {
        ThrowIfFailing();
        lock (_lock)
        {
            // Mirrors FK_MenuItem_MenuGroup (no cascade).
            if (_items.Any(i => i.MenuGroupPkid == pkid)) throw new InvalidOperationException("FK_MenuItem_MenuGroup");
            return Task.FromResult(_groups.RemoveAll(g => g.Pkid == pkid) > 0);
        }
    }

    public Task<MenuItem?> GetItemAsync(int pkid)
    {
        lock (_lock)
            return Task.FromResult(_items.SingleOrDefault(i => i.Pkid == pkid) is { } i ? Copy(i) : null);
    }

    public Task<bool> RouteExistsAsync(string route, int? exceptPkid = null)
    {
        lock (_lock)
            return Task.FromResult(_items.Any(i =>
                string.Equals(i.Route, route, StringComparison.OrdinalIgnoreCase) && i.Pkid != exceptPkid));
    }

    public Task<int> CreateItemAsync(MenuItemRequest r)
    {
        ThrowIfFailing();
        lock (_lock)
            return Task.FromResult(AddItem(r.MenuGroupPkid, r.LabelZh, r.LabelEn, r.Route, r.Icon, NextItemOrder(r.MenuGroupPkid), r.IsActive));
    }

    public Task<bool> UpdateItemAsync(int pkid, MenuItemRequest r)
    {
        ThrowIfFailing();
        lock (_lock)
        {
            var i = _items.SingleOrDefault(i => i.Pkid == pkid);
            if (i is null) return Task.FromResult(false);
            if (i.MenuGroupPkid != r.MenuGroupPkid) i.DisplayOrder = NextItemOrder(r.MenuGroupPkid);
            (i.MenuGroupPkid, i.LabelZh, i.LabelEn, i.Route, i.Icon, i.IsActive) =
                (r.MenuGroupPkid, r.LabelZh, r.LabelEn, r.Route, r.Icon, r.IsActive);
            return Task.FromResult(true);
        }
    }

    public Task<bool> DeleteItemAsync(int pkid)
    {
        lock (_lock)
        {
            _grants.RemoveAll(g => g.ItemPkid == pkid); // FK ON DELETE CASCADE
            return Task.FromResult(_items.RemoveAll(i => i.Pkid == pkid) > 0);
        }
    }

    private int NextItemOrder(int groupPkid)
        => _items.Where(i => i.MenuGroupPkid == groupPkid).Select(i => i.DisplayOrder).DefaultIfEmpty(0).Max() + 1;

    private MenuGroup CopyGroup(MenuGroup g) => new()
    {
        Pkid = g.Pkid, LabelZh = g.LabelZh, LabelEn = g.LabelEn, Icon = g.Icon,
        DisplayOrder = g.DisplayOrder, IsActive = g.IsActive,
        Items = [.. _items.AsEnumerable().Reverse().Where(i => i.MenuGroupPkid == g.Pkid).Select(Copy)],
    };

    private static MenuItem Copy(MenuItem i) => new()
    {
        Pkid = i.Pkid, MenuGroupPkid = i.MenuGroupPkid, LabelZh = i.LabelZh, LabelEn = i.LabelEn,
        Route = i.Route, Icon = i.Icon, DisplayOrder = i.DisplayOrder, IsActive = i.IsActive,
    };

    public Task ReplaceGrantsAsync(string roleId, IReadOnlyCollection<int> itemPkids)
    {
        ThrowIfFailing();
        lock (_lock)
        {
            _grants.RemoveAll(g => string.Equals(g.RoleId, roleId, StringComparison.OrdinalIgnoreCase));
            _grants.AddRange(itemPkids.Select(p => (roleId, p)));
        }
        return Task.CompletedTask;
    }

    public Task SetGroupOrderAsync(IReadOnlyList<int> groupPkids)
    {
        lock (_lock)
            for (var i = 0; i < groupPkids.Count; i++) _groups.Single(g => g.Pkid == groupPkids[i]).DisplayOrder = i + 1;
        return Task.CompletedTask;
    }

    public Task SetItemOrderAsync(int groupPkid, IReadOnlyList<int> itemPkids)
    {
        lock (_lock)
            for (var i = 0; i < itemPkids.Count; i++)
                _items.Single(x => x.Pkid == itemPkids[i] && x.MenuGroupPkid == groupPkid).DisplayOrder = i + 1;
        return Task.CompletedTask;
    }
}
