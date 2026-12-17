using CMS.API.Models;

namespace CMS.API.Repositories;

/// <summary>
/// Raw menu data. Holds no visibility rules: who sees what is decided by <see cref="Services.MenuVisibility"/>.
/// </summary>
public interface IMenuRepository
{
    /// <summary>Every menu group with every item, active or not.</summary>
    Task<IReadOnlyList<MenuGroup>> GetTreeAsync();

    /// <summary>Pkids of the menu items granted (AppRoleMenuItem) to any of <paramref name="roleIds"/>; RoleIds match ignoring case.</summary>
    Task<IReadOnlyCollection<int>> GetGrantedItemPkidsAsync(IReadOnlyCollection<string> roleIds);

    // ---------- Menu groups ----------

    /// <summary>One group with its items (any order), or null.</summary>
    Task<MenuGroup?> GetGroupAsync(int pkid);

    /// <summary>Adds the group after the last one; returns its pkid.</summary>
    Task<int> CreateGroupAsync(MenuGroupRequest request);

    /// <summary>Updates labels, icon and active flag (not the order); false when missing.</summary>
    Task<bool> UpdateGroupAsync(int pkid, MenuGroupRequest request);

    /// <summary>Deletes an empty group; false when missing. Callers check for items first.</summary>
    Task<bool> DeleteGroupAsync(int pkid);

    // ---------- Menu items ----------

    Task<MenuItem?> GetItemAsync(int pkid);

    /// <summary>True when another item (not <paramref name="exceptPkid"/>) has this route, ignoring case.</summary>
    Task<bool> RouteExistsAsync(string route, int? exceptPkid = null);

    /// <summary>Adds the item last in its group; returns its pkid.</summary>
    Task<int> CreateItemAsync(MenuItemRequest request);

    /// <summary>Updates the item; moved to another group, it goes last there. False when missing.</summary>
    Task<bool> UpdateItemAsync(int pkid, MenuItemRequest request);

    /// <summary>Deletes the item and its menu grants; false when missing.</summary>
    Task<bool> DeleteItemAsync(int pkid);

    // ---------- Menu grants ----------

    /// <summary>Replaces every menu grant of the role with <paramref name="itemPkids"/>, in one transaction.</summary>
    Task ReplaceGrantsAsync(string roleId, IReadOnlyCollection<int> itemPkids);

    // ---------- Order ----------

    /// <summary>Sets every group's DisplayOrder to its 1-based position in <paramref name="groupPkids"/>, in one transaction.</summary>
    Task SetGroupOrderAsync(IReadOnlyList<int> groupPkids);

    /// <summary>Sets the DisplayOrder of the group's items to their 1-based position in <paramref name="itemPkids"/>, in one transaction.</summary>
    Task SetItemOrderAsync(int groupPkid, IReadOnlyList<int> itemPkids);
}
