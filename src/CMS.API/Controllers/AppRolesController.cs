using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>Roles and their users. Admin only: assigning users to roles (Admin included) must not be self-service.</summary>
[ApiController]
[Route("api/app-roles")]
[Authorize(Policy = AuthPolicies.Admin)]
public class AppRolesController(IAppRoleRepository repo, IAppUserRepository users) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<AppRole>>> GetAll()
        => Ok(await repo.GetAllAsync());

    [HttpPost("query")]
    public async Task<ActionResult<IEnumerable<AppRole>>> Query([FromBody] AppRoleQuery query)
        => Ok(await repo.QueryAsync(query));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<AppRole>> GetById(int id)
    {
        var role = await repo.GetByIdAsync(id);
        return role is null ? NotFound() : Ok(role);
    }

    [HttpPost]
    public async Task<ActionResult<AppRole>> Create([FromBody] AppRoleRequest request)
    {
        request.RoleId = request.RoleId.Trim();
        if (await repo.RoleIdExistsAsync(request.RoleId))
            return Conflict(new { message = AppUserMessages.RoleIdExists(request.RoleId) });
        if (await UnknownUsersAsync(request.UserIds) is { } unknown) return unknown;

        int pkid;
        try
        {
            pkid = await repo.CreateAsync(request);
        }
        catch (DuplicateKeyException)
        {
            return Conflict(new { message = AppUserMessages.RoleIdExists(request.RoleId) });
        }
        var created = await repo.GetByIdAsync(pkid);
        return CreatedAtAction(nameof(GetById), new { id = pkid }, created);
    }

    [HttpPut]
    public async Task<IActionResult> Update([FromBody] AppRoleRequest request)
    {
        var current = await repo.GetByIdAsync(request.Pkid);
        if (current is null) return NotFound();
        if (await UnknownUsersAsync(request.UserIds) is { } unknown) return unknown;
        if (IsAdminRole(current.RoleId) && !await AnyActiveAsync(request.UserIds))
            return Conflict(new { message = AppUserMessages.LastAdmin });

        return await repo.UpdateAsync(request) ? NoContent() : NotFound();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var current = await repo.GetByIdAsync(id);
        if (current is null) return NotFound();
        // The Admin policy is this RoleId: without it nobody could administer roles again.
        if (IsAdminRole(current.RoleId)) return Conflict(new { message = AppUserMessages.AdminRoleUndeletable });

        return await repo.DeleteAsync(id) ? NoContent() : NotFound();
    }

    private static bool IsAdminRole(string roleId)
        => string.Equals(roleId, AuthPolicies.AdminRole, StringComparison.OrdinalIgnoreCase);

    private async Task<bool> AnyActiveAsync(IEnumerable<string> userIds)
    {
        var active = (await users.GetAllAsync()).Where(u => u.IsActive).Select(u => u.UserId)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        return userIds.Any(active.Contains);
    }

    private async Task<ActionResult?> UnknownUsersAsync(IEnumerable<string> userIds)
    {
        var wanted = userIds.Where(u => !string.IsNullOrWhiteSpace(u)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        var known = (await users.ExistingUserIdsAsync(wanted)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var unknown = wanted.Where(u => !known.Contains(u)).ToList();
        if (unknown.Count == 0) return null;
        ModelState.AddModelError(nameof(AppRoleRequest.UserIds), AppUserMessages.UnknownUsers(unknown));
        return ValidationProblem(ModelState);
    }
}
