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
}
