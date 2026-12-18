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
        catch (ReferenceMissingException)
        {
            return await UserDeletedMeanwhileAsync(request);
        }
        var created = await repo.GetByIdAsync(pkid);
        return CreatedAtAction(nameof(GetById), new { id = pkid }, created);
    }

    [HttpPut]
    public async Task<IActionResult> Update([FromBody] AppRoleRequest request)
    {
        if (await UnknownUsersAsync(request.UserIds) is { } unknown) return unknown;
        GuardedWrite result;
        try
        {
            // The repository refuses, atomically, leaving the Admin role with no active user.
            result = await repo.UpdateAsync(request);
        }
        catch (ReferenceMissingException)
        {
            return await UserDeletedMeanwhileAsync(request);
        }
        return result switch
        {
            GuardedWrite.Done => NoContent(),
            GuardedWrite.LastAdmin => Conflict(new { message = AppUserMessages.LastAdmin }),
            GuardedWrite.Busy => Conflict(new { message = AppUserMessages.Busy }),
            _ => NotFound(),
        };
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

    /// <summary>A user of the request was deleted after <see cref="UnknownUsersAsync"/> passed, so the write failed on
    /// the FK and rolled back: answer as if the check had caught it (400 on UserIds).</summary>
    private async Task<ActionResult> UserDeletedMeanwhileAsync(AppRoleRequest request)
        => await UnknownUsersAsync(request.UserIds) ?? Conflict(new { message = AppUserMessages.Busy });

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
