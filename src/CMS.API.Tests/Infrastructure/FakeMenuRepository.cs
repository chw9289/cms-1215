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
            return Task.FromResult<IReadOnlyList<MenuGroup>>(_groups.AsEnumerable().Reverse().Select(g => new MenuGroup
            {
                Pkid = g.Pkid, LabelZh = g.LabelZh, LabelEn = g.LabelEn, Icon = g.Icon,
                DisplayOrder = g.DisplayOrder, IsActive = g.IsActive,
                Items = [.. _items.AsEnumerable().Reverse().Where(i => i.MenuGroupPkid == g.Pkid).Select(i => new MenuItem
                {
                    Pkid = i.Pkid, MenuGroupPkid = i.MenuGroupPkid, LabelZh = i.LabelZh, LabelEn = i.LabelEn,
                    Route = i.Route, Icon = i.Icon, DisplayOrder = i.DisplayOrder, IsActive = i.IsActive,
                })],
            }).ToList());
    }

    public Task<IReadOnlyCollection<int>> GetGrantedItemPkidsAsync(IReadOnlyCollection<string> roleIds)
    {
        lock (_lock)
            return Task.FromResult<IReadOnlyCollection<int>>(_grants
                .Where(g => roleIds.Contains(g.RoleId, StringComparer.OrdinalIgnoreCase))
                .Select(g => g.ItemPkid).Distinct().ToList());
    }
}
