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

    /// <summary>Adds a group after the last one. Admin only.</summary>
    [HttpPost]
    [Authorize(Policy = AuthPolicies.Admin)]
    public async Task<ActionResult<MenuGroup>> Create([FromBody] MenuGroupRequest request)
    {
        Normalize(request);
        var pkid = await repo.CreateGroupAsync(request);
        return Created($"/api/menu-groups/{pkid}", await repo.GetGroupAsync(pkid));
    }

    /// <summary>Updates labels, icon and active flag. Admin only.</summary>
    [HttpPut("{id:int}")]
    [Authorize(Policy = AuthPolicies.Admin)]
    public async Task<IActionResult> Update(int id, [FromBody] MenuGroupRequest request)
    {
        Normalize(request);
        return await repo.UpdateGroupAsync(id, request) ? NoContent() : NotFound();
    }

    /// <summary>Deletes an empty group; 409 while it still has items. Admin only.</summary>
    [HttpDelete("{id:int}")]
    [Authorize(Policy = AuthPolicies.Admin)]
    public async Task<IActionResult> Delete(int id)
    {
        var group = await repo.GetGroupAsync(id);
        if (group is null) return NotFound();
        if (group.Items.Count > 0)
            return Conflict(new { message = MenuMessages.GroupNotEmpty(group.LabelZh, group.Items.Count) });
        return await repo.DeleteGroupAsync(id) ? NoContent() : NotFound();
    }

    private static void Normalize(MenuGroupRequest r)
    {
        r.LabelZh = r.LabelZh.Trim();
        r.LabelEn = r.LabelEn.Trim();
        r.Icon = string.IsNullOrWhiteSpace(r.Icon) ? null : r.Icon.Trim();
    }
}
