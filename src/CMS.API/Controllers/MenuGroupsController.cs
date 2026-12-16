using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>Sidebar menu: the caller's own menu, and the full tree for Admin maintenance pages.</summary>
[ApiController]
[Route("api/menu-groups")]
public class MenuGroupsController(IMenuRepository repo) : ControllerBase
{
    /// <summary>The signed-in user's menu, filtered by the role claims in their token (see <see cref="MenuVisibility"/>).</summary>
    [HttpGet("mine")]
    public async Task<ActionResult<List<UserMenuGroup>>> GetMine()
    {
        var roles = User.FindAll(AccessTokenService.RoleClaim).Select(c => c.Value).ToList();
        var isAdmin = MenuVisibility.IsAdmin(roles);
        IReadOnlyCollection<int> granted = isAdmin ? [] : await repo.GetGrantedItemPkidsAsync(roles);
        return Ok(MenuVisibility.ForUser(await repo.GetTreeAsync(), isAdmin, granted));
    }

    /// <summary>Every group and item, inactive included, in display order. Admin only.</summary>
    [HttpGet]
    [Authorize(Policy = AuthPolicies.Admin)]
    public async Task<ActionResult<List<MenuGroup>>> GetAll()
        => Ok(MenuVisibility.Ordered(await repo.GetTreeAsync()));
}
