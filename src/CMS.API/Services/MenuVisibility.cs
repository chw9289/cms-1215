using CMS.API.Models;

namespace CMS.API.Services;

/// <summary>
/// Who sees which menu entries. Menu grants are UI authorization only (sidebar + Angular route guard), not API
/// authorization. Rules:
/// <list type="bullet">
/// <item>Inactive groups and items are hidden from everyone, Admin included.</item>
/// <item>The Admin role sees every active item, granted or not.</item>
/// <item>Anyone else sees the active items granted to any of their roles (union, no deny).</item>
/// <item>A group shows only when at least one of its items is visible.</item>
/// <item>Groups and items are ordered by DisplayOrder, then pkid.</item>
/// </list>
/// </summary>
public static class MenuVisibility
{
    public static bool IsAdmin(IEnumerable<string> roleIds)
        => roleIds.Any(r => string.Equals(r, AuthPolicies.AdminRole, StringComparison.OrdinalIgnoreCase));

    /// <summary>The user's menu. <paramref name="grantedItemPkids"/> is ignored for Admin.</summary>
    public static List<UserMenuGroup> ForUser(
        IEnumerable<MenuGroup> tree, bool isAdmin, IReadOnlyCollection<int> grantedItemPkids)
        => [.. Ordered(tree)
            .Where(g => g.IsActive)
            .Select(g => new UserMenuGroup
            {
                Pkid = g.Pkid, LabelZh = g.LabelZh, LabelEn = g.LabelEn, Icon = g.Icon,
                Items = [.. g.Items
                    .Where(i => i.IsActive && (isAdmin || grantedItemPkids.Contains(i.Pkid)))
                    .Select(i => new UserMenuItem
                    {
                        Pkid = i.Pkid, LabelZh = i.LabelZh, LabelEn = i.LabelEn, Route = i.Route, Icon = i.Icon,
                    })],
            })
            .Where(g => g.Items.Count > 0)];

    /// <summary>The whole tree, inactive entries included, with groups and items in display order.</summary>
    public static List<MenuGroup> Ordered(IEnumerable<MenuGroup> tree)
        => [.. tree
            .OrderBy(g => g.DisplayOrder).ThenBy(g => g.Pkid)
            .Select(g => { g.Items = [.. g.Items.OrderBy(i => i.DisplayOrder).ThenBy(i => i.Pkid)]; return g; })];
}
