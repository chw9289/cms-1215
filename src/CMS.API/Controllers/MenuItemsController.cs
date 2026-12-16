using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>Menu editor: create, update and delete menu items. Admin only.</summary>
[ApiController]
[Route("api/menu-items")]
[Authorize(Policy = AuthPolicies.Admin)]
public class MenuItemsController(IMenuRepository repo) : ControllerBase
{
    /// <summary>Adds an item last in its group. 400 unknown group or bad route; 409 route taken.</summary>
    [HttpPost]
    public async Task<ActionResult<MenuItem>> Create([FromBody] MenuItemRequest request)
    {
        Normalize(request);
        if (await CheckAsync(request, exceptPkid: null) is { } problem) return problem;

        try
        {
            var pkid = await repo.CreateItemAsync(request);
            return Created($"/api/menu-items/{pkid}", await repo.GetItemAsync(pkid));
        }
        catch (Exception ex) when (Concurrent(ex, request) is { } result)
        {
            return result;
        }
    }

    /// <summary>Updates an item; moved to another group, it goes last there. 404 missing; 400; 409 route taken.</summary>
    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] MenuItemRequest request)
    {
        Normalize(request);
        if (await repo.GetItemAsync(id) is null) return NotFound();
        if (await CheckAsync(request, exceptPkid: id) is { } problem) return problem;

        try
        {
            return await repo.UpdateItemAsync(id, request) ? NoContent() : NotFound();
        }
        catch (Exception ex) when (Concurrent(ex, request) is { } result)
        {
            return result;
        }
    }

    /// <summary>Another Admin took the route, or deleted the group, between the checks and the write.</summary>
    private ActionResult? Concurrent(Exception ex, MenuItemRequest request)
    {
        switch (ex)
        {
            case DuplicateKeyException:
                return Conflict(new { message = MenuMessages.RouteExists(request.Route) });
            case ReferenceMissingException:
                ModelState.AddModelError(nameof(MenuItemRequest.MenuGroupPkid), MenuMessages.GroupNotFound);
                return ValidationProblem(ModelState);
            default:
                return null;
        }
    }

    /// <summary>Deletes an item together with its menu grants.</summary>
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
        => await repo.DeleteItemAsync(id) ? NoContent() : NotFound();

    private async Task<ActionResult?> CheckAsync(MenuItemRequest request, int? exceptPkid)
    {
        if (await repo.GetGroupAsync(request.MenuGroupPkid) is null)
        {
            ModelState.AddModelError(nameof(MenuItemRequest.MenuGroupPkid), MenuMessages.GroupNotFound);
            return ValidationProblem(ModelState);
        }
        if (await repo.RouteExistsAsync(request.Route, exceptPkid))
            return Conflict(new { message = MenuMessages.RouteExists(request.Route) });
        return null;
    }

    private static void Normalize(MenuItemRequest r)
    {
        r.LabelZh = r.LabelZh.Trim();
        r.LabelEn = r.LabelEn.Trim();
        r.Route = r.Route.Trim();
        r.Icon = string.IsNullOrWhiteSpace(r.Icon) ? null : r.Icon.Trim();
    }
}
