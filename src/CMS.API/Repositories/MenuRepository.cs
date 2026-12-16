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

    private const string GroupColumns = "pkid AS Pkid, LabelZh, LabelEn, Icon, DisplayOrder, IsActive";
    private const string ItemColumns =
        "pkid AS Pkid, MenuGroup_pkid AS MenuGroupPkid, LabelZh, LabelEn, Route, Icon, DisplayOrder, IsActive";

    // ---------- Menu groups ----------

    public async Task<MenuGroup?> GetGroupAsync(int pkid)
    {
        using var conn = db.CreateConnection();
        var group = await conn.QuerySingleOrDefaultAsync<MenuGroup>(
            $"SELECT {GroupColumns} FROM MenuGroup WHERE pkid = @pkid", new { pkid });
        if (group is null) return null;
        group.Items = [.. await conn.QueryAsync<MenuItem>(
            $"SELECT {ItemColumns} FROM MenuItem WHERE MenuGroup_pkid = @pkid", new { pkid })];
        return group;
    }

    public async Task<int> CreateGroupAsync(MenuGroupRequest request)
    {
        using var conn = db.CreateConnection();
        return await conn.ExecuteScalarAsync<int>("""
            INSERT INTO MenuGroup (LabelZh, LabelEn, Icon, DisplayOrder, IsActive)
            VALUES (@LabelZh, @LabelEn, @Icon, (SELECT ISNULL(MAX(DisplayOrder), 0) + 1 FROM MenuGroup), @IsActive);
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, request);
    }

    public async Task<bool> UpdateGroupAsync(int pkid, MenuGroupRequest request)
    {
        using var conn = db.CreateConnection();
        return await conn.ExecuteAsync("""
            UPDATE MenuGroup SET LabelZh = @LabelZh, LabelEn = @LabelEn, Icon = @Icon, IsActive = @IsActive
            WHERE pkid = @pkid
            """, new { pkid, request.LabelZh, request.LabelEn, request.Icon, request.IsActive }) > 0;
    }

    public async Task<bool> DeleteGroupAsync(int pkid)
    {
        using var conn = db.CreateConnection();
        // FK_MenuItem_MenuGroup has no cascade: an item added since the controller's check raises 547.
        return await SqlErrors.TranslateAsync(
            async () => await conn.ExecuteAsync("DELETE FROM MenuGroup WHERE pkid = @pkid", new { pkid }) > 0);
    }

    // ---------- Menu items ----------

    public async Task<MenuItem?> GetItemAsync(int pkid)
    {
        using var conn = db.CreateConnection();
        return await conn.QuerySingleOrDefaultAsync<MenuItem>(
            $"SELECT {ItemColumns} FROM MenuItem WHERE pkid = @pkid", new { pkid });
    }

    public async Task<bool> RouteExistsAsync(string route, int? exceptPkid = null)
    {
        using var conn = db.CreateConnection();
        return await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(*) FROM MenuItem WHERE Route = @route AND (@exceptPkid IS NULL OR pkid <> @exceptPkid)",
            new { route, exceptPkid }) > 0;
    }

    public async Task<int> CreateItemAsync(MenuItemRequest request)
    {
        using var conn = db.CreateConnection();
        // IX_MenuItem_Route / FK_MenuItem_MenuGroup: a route taken or a group deleted since the controller's checks.
        return await SqlErrors.TranslateAsync(() => conn.ExecuteScalarAsync<int>("""
            INSERT INTO MenuItem (MenuGroup_pkid, LabelZh, LabelEn, Route, Icon, DisplayOrder, IsActive)
            VALUES (@MenuGroupPkid, @LabelZh, @LabelEn, @Route, @Icon,
                    (SELECT ISNULL(MAX(DisplayOrder), 0) + 1 FROM MenuItem WHERE MenuGroup_pkid = @MenuGroupPkid),
                    @IsActive);
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, request));
    }

    public async Task<bool> UpdateItemAsync(int pkid, MenuItemRequest request)
    {
        using var conn = db.CreateConnection();
        return await SqlErrors.TranslateAsync(async () => await conn.ExecuteAsync("""
            UPDATE MenuItem SET
                DisplayOrder = CASE WHEN MenuGroup_pkid = @MenuGroupPkid THEN DisplayOrder
                    ELSE (SELECT ISNULL(MAX(o.DisplayOrder), 0) + 1 FROM MenuItem o WHERE o.MenuGroup_pkid = @MenuGroupPkid) END,
                MenuGroup_pkid = @MenuGroupPkid, LabelZh = @LabelZh, LabelEn = @LabelEn, Route = @Route,
                Icon = @Icon, IsActive = @IsActive
            WHERE pkid = @pkid
            """, new { pkid, request.MenuGroupPkid, request.LabelZh, request.LabelEn, request.Route, request.Icon, request.IsActive }) > 0);
    }

    public async Task<bool> DeleteItemAsync(int pkid)
    {
        // AppRoleMenuItem rows go with it (FK ON DELETE CASCADE).
        using var conn = db.CreateConnection();
        return await conn.ExecuteAsync("DELETE FROM MenuItem WHERE pkid = @pkid", new { pkid }) > 0;
    }

    // ---------- Menu grants ----------

    public async Task ReplaceGrantsAsync(string roleId, IReadOnlyCollection<int> itemPkids)
    {
        using var conn = db.CreateConnection();
        conn.Open();
        using var tx = conn.BeginTransaction();
        // FKs to AppRole / MenuItem: the role or an item deleted since the controller's checks rolls this back.
        await SqlErrors.TranslateAsync(async () =>
        {
            await conn.ExecuteAsync("DELETE FROM AppRoleMenuItem WHERE RoleId = @roleId", new { roleId }, tx);
            if (itemPkids.Count > 0)
                await conn.ExecuteAsync(
                    "INSERT INTO AppRoleMenuItem (RoleId, MenuItem_pkid) VALUES (@roleId, @pkid)",
                    itemPkids.Select(pkid => new { roleId, pkid }), tx);
        });
        tx.Commit();
    }

    // ---------- Order ----------

    public Task SetGroupOrderAsync(IReadOnlyList<int> groupPkids)
        => SetOrderAsync("UPDATE MenuGroup SET DisplayOrder = @order WHERE pkid = @pkid", groupPkids, groupPkid: 0);

    public Task SetItemOrderAsync(int groupPkid, IReadOnlyList<int> itemPkids)
        => SetOrderAsync(
            "UPDATE MenuItem SET DisplayOrder = @order WHERE pkid = @pkid AND MenuGroup_pkid = @groupPkid", itemPkids, groupPkid);

    private async Task SetOrderAsync(string sql, IReadOnlyList<int> pkids, int groupPkid)
    {
        using var conn = db.CreateConnection();
        conn.Open();
        using var tx = conn.BeginTransaction();
        await conn.ExecuteAsync(sql, pkids.Select((pkid, i) => new { pkid, order = i + 1, groupPkid }), tx);
        tx.Commit();
    }
}
