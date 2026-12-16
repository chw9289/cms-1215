using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>Users and their roles. Admin only: assigning roles (Admin included) must not be self-service.</summary>
[ApiController]
[Route("api/app-users")]
[Authorize(Policy = AuthPolicies.Admin)]
public class AppUsersController(IAppUserRepository repo, IAppRoleRepository roles, DefaultPasswordHasher passwords)
    : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<AppUser>>> GetAll()
        => Ok(await repo.GetAllAsync());

    [HttpPost("query")]
    public async Task<ActionResult<IEnumerable<AppUser>>> Query([FromBody] AppUserQuery query)
        => Ok(await repo.QueryAsync(query));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<AppUser>> GetById(int id)
    {
        var user = await repo.GetByIdAsync(id);
        return user is null ? NotFound() : Ok(user);
    }

    /// <summary>Creates the user with the SHA-256 hash of the SysConfig default password.</summary>
    [HttpPost]
    public async Task<ActionResult<AppUser>> Create([FromBody] AppUserRequest request)
    {
        request.UserId = request.UserId.Trim();
        request.UserName = request.UserName.Trim();
        if (await repo.UserIdExistsAsync(request.UserId))
            return Conflict(new { message = AppUserMessages.UserIdExists(request.UserId) });
        if (await UnknownRolesAsync(request.RoleIds) is { } unknown) return unknown;

        var passwordHash = await passwords.GetDefaultPasswordHashAsync();
        if (passwordHash is null)
            return Problem(DefaultPasswordHasher.NotConfiguredMessage, statusCode: StatusCodes.Status500InternalServerError);

        int pkid;
        try
        {
            pkid = await repo.CreateAsync(request, passwordHash);
        }
        catch (DuplicateKeyException)
        {
            return Conflict(new { message = AppUserMessages.UserIdExists(request.UserId) });
        }
        var created = await repo.GetByIdAsync(pkid);
        return CreatedAtAction(nameof(GetById), new { id = pkid }, created);
    }

    /// <summary>Updates UserName / IsActive / roles. UserId and PasswordHash are never changed here
    /// (an Admin resets the password via POST /api/auth/reset-password).</summary>
    [HttpPut]
    public async Task<IActionResult> Update([FromBody] AppUserRequest request)
    {
        request.UserName = request.UserName.Trim();
        var current = await repo.GetByIdAsync(request.Pkid);
        if (current is null) return NotFound();
        if (await UnknownRolesAsync(request.RoleIds) is { } unknown) return unknown;
        if (IsActiveAdmin(current.IsActive, current.RoleIds) && !IsActiveAdmin(request.IsActive, request.RoleIds)
            && await IsLastActiveAdminAsync(current.UserId))
            return Conflict(new { message = AppUserMessages.LastAdmin });

        return await repo.UpdateAsync(request) ? NoContent() : NotFound();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var current = await repo.GetByIdAsync(id);
        if (current is null) return NotFound();
        if (IsActiveAdmin(current.IsActive, current.RoleIds) && await IsLastActiveAdminAsync(current.UserId))
            return Conflict(new { message = AppUserMessages.LastAdmin });

        return await repo.DeleteAsync(id) ? NoContent() : NotFound();
    }

    private static bool IsActiveAdmin(bool isActive, IEnumerable<string> roleIds)
        => isActive && roleIds.Contains(AuthPolicies.AdminRole, StringComparer.OrdinalIgnoreCase);

    /// <summary>Someone must stay able to administer roles: refuse removing the last active Admin.</summary>
    private async Task<bool> IsLastActiveAdminAsync(string userId)
        => (await repo.GetActiveUserIdsInRoleAsync(AuthPolicies.AdminRole))
            .All(u => string.Equals(u, userId, StringComparison.OrdinalIgnoreCase));

    private async Task<ActionResult?> UnknownRolesAsync(IEnumerable<string> roleIds)
    {
        var known = (await roles.GetAllAsync()).Select(r => r.RoleId).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var unknown = roleIds.Where(r => !string.IsNullOrWhiteSpace(r) && !known.Contains(r))
            .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        if (unknown.Count == 0) return null;
        ModelState.AddModelError(nameof(AppUserRequest.RoleIds), AppUserMessages.UnknownRoles(unknown));
        return ValidationProblem(ModelState);
    }
}
