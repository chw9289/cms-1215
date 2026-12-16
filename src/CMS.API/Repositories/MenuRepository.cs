using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class MenuRepository(IDbConnectionFactory db) : IMenuRepository
{
    public async Task<IReadOnlyList<MenuGroup>> GetTreeAsync()
    {
        using var conn = db.CreateConnection();
        var groups = (await conn.QueryAsync<MenuGroup>("""
            SELECT pkid AS Pkid, LabelZh, LabelEn, Icon, DisplayOrder, IsActive
            FROM MenuGroup
            ORDER BY DisplayOrder, pkid
            """)).ToList();
        var items = await conn.QueryAsync<MenuItem>("""
            SELECT pkid AS Pkid, MenuGroup_pkid AS MenuGroupPkid, LabelZh, LabelEn, Route, Icon, DisplayOrder, IsActive
            FROM MenuItem
            ORDER BY DisplayOrder, pkid
            """);

        var byGroup = items.ToLookup(i => i.MenuGroupPkid);
        foreach (var g in groups) g.Items = [.. byGroup[g.Pkid]];
        return groups;
    }

    public async Task<IReadOnlyCollection<int>> GetGrantedItemPkidsAsync(IReadOnlyCollection<string> roleIds)
    {
        if (roleIds.Count == 0) return [];
        using var conn = db.CreateConnection();
        return (await conn.QueryAsync<int>(
            "SELECT DISTINCT MenuItem_pkid FROM AppRoleMenuItem WHERE RoleId IN @roleIds",
            new { roleIds })).ToList();
    }
}
