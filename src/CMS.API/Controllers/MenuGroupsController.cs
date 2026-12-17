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
    /// <summary>The signed-in user's current roles and their menu (see <see cref="MenuVisibility"/>).</summary>
    [HttpGet("mine")]
    public async Task<ActionResult<UserMenu>> GetMine()
    {
        // Role claims are the user's current roles: JwtBearerSetup replaces the token's with the database's.
        var roles = User.FindAll(AccessTokenService.RoleClaim).Select(c => c.Value).ToList();
        var isAdmin = MenuVisibility.IsAdmin(roles);
        IReadOnlyCollection<int> granted = isAdmin ? [] : await repo.GetGrantedItemPkidsAsync(roles);
        return Ok(new UserMenu { Roles = roles, Groups = MenuVisibility.ForUser(await repo.GetTreeAsync(), isAdmin, granted) });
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
        try
        {
            return await repo.DeleteGroupAsync(id) ? NoContent() : NotFound();
        }
        catch (ReferenceMissingException)
        {
            return Conflict(new { message = MenuMessages.ChangedMeanwhile }); // an item was added meanwhile
        }
    }

    /// <summary>
    /// Reorders all groups: the body lists every group pkid once, in the new order. 400 when any group is missing,
    /// repeated or unknown. Admin only.
    /// </summary>
    [HttpPut("order")]
    [Authorize(Policy = AuthPolicies.Admin)]
    public async Task<IActionResult> Reorder([FromBody] List<int> groupPkids)
    {
        var existing = (await repo.GetTreeAsync()).Select(g => g.Pkid);
        if (!IsPermutation(groupPkids, existing)) return OrderProblem(MenuMessages.GroupOrderMismatch);

        await repo.SetGroupOrderAsync(groupPkids);
        return NoContent();
    }

    /// <summary>
    /// Reorders the items of one group: the body lists each of its item pkids once, in the new order.
    /// 404 unknown group; 400 when any item is missing, repeated or not in the group. Admin only.
    /// </summary>
    [HttpPut("{id:int}/item-order")]
    [Authorize(Policy = AuthPolicies.Admin)]
    public async Task<IActionResult> ReorderItems(int id, [FromBody] List<int> itemPkids)
    {
        var group = await repo.GetGroupAsync(id);
        if (group is null) return NotFound();
        if (!IsPermutation(itemPkids, group.Items.Select(i => i.Pkid))) return OrderProblem(MenuMessages.ItemOrderMismatch);

        await repo.SetItemOrderAsync(id, itemPkids);
        return NoContent();
    }

    private static bool IsPermutation(IReadOnlyCollection<int> list, IEnumerable<int> all)
    {
        var expected = all.ToHashSet();
        return list.Count == expected.Count && list.Distinct().Count() == list.Count && list.All(expected.Contains);
    }

    private IActionResult OrderProblem(string message)
    {
        ModelState.AddModelError("order", message);
        return ValidationProblem(ModelState);
    }

    private static void Normalize(MenuGroupRequest r)
    {
        r.LabelZh = r.LabelZh.Trim();
        r.LabelEn = r.LabelEn.Trim();
        r.Icon = string.IsNullOrWhiteSpace(r.Icon) ? null : r.Icon.Trim();
    }
}
