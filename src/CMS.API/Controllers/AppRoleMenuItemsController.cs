using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>
/// Menu authorization: which menu items one AppRole may see (its menu grants). Admin only.
/// Menu grants are UI authorization (sidebar + Angular route guard), not API authorization — see ADR 0001.
/// </summary>
[ApiController]
[Route("api/app-roles/{id:int}/menu-items")]
[Authorize(Policy = AuthPolicies.Admin)]
public class AppRoleMenuItemsController(IAppRoleRepository roles, IMenuRepository menu) : ControllerBase
{
    /// <summary>Pkids of the menu items granted to the role (id = AppRole pkid), ascending. 404 unknown role.</summary>
    [HttpGet]
    public async Task<ActionResult<List<int>>> Get(int id)
    {
        var role = await roles.GetByIdAsync(id);
        if (role is null) return NotFound();
        return Ok((await menu.GetGrantedItemPkidsAsync([role.RoleId])).Order().ToList());
    }

    /// <summary>
    /// Replaces the role's grants with the listed menu item pkids (repeats ignored). 404 unknown role;
    /// 400 for the Admin role (it sees everything) or unknown item pkids.
    /// </summary>
    [HttpPut]
    public async Task<IActionResult> Replace(int id, [FromBody] List<int> menuItemPkids)
    {
        var role = await roles.GetByIdAsync(id);
        if (role is null) return NotFound();
        if (MenuVisibility.IsAdmin([role.RoleId])) return Problem("roleId", MenuMessages.AdminNeedsNoGrants);

        var wanted = menuItemPkids.Distinct().ToList();
        var known = (await menu.GetTreeAsync()).SelectMany(g => g.Items).Select(i => i.Pkid).ToHashSet();
        var unknown = wanted.Where(p => !known.Contains(p)).ToList();
        if (unknown.Count > 0) return Problem("menuItemPkids", MenuMessages.UnknownItems(unknown));

        try
        {
            await menu.ReplaceGrantsAsync(role.RoleId, wanted);
        }
        catch (ReferenceMissingException)
        {
            return Conflict(new { message = MenuMessages.ChangedMeanwhile }); // the role or an item was deleted meanwhile
        }
        return NoContent();
    }

    private IActionResult Problem(string key, string message)
    {
        ModelState.AddModelError(key, message);
        return ValidationProblem(ModelState);
    }
}
