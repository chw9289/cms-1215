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
        catch (ReferenceMissingException)
        {
            return await RoleDeletedMeanwhileAsync(request);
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
        if (await UnknownRolesAsync(request.RoleIds) is { } unknown) return unknown;
        try
        {
            return ToResult(await repo.UpdateAsync(request));
        }
        catch (ReferenceMissingException)
        {
            return await RoleDeletedMeanwhileAsync(request);
        }
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id) => ToResult(await repo.DeleteAsync(id));

    /// <summary>The repository refuses, atomically, any write that would leave no active Admin.</summary>
    private IActionResult ToResult(GuardedWrite result) => result switch
    {
        GuardedWrite.Done => NoContent(),
        GuardedWrite.LastAdmin => Conflict(new { message = AppUserMessages.LastAdmin }),
        GuardedWrite.Busy => Conflict(new { message = AppUserMessages.Busy }),
        GuardedWrite.InUse => Conflict(new { message = AppUserMessages.UserInUse }),
        _ => NotFound(),
    };

    /// <summary>A role of the request was deleted after <see cref="UnknownRolesAsync"/> passed, so the write failed on
    /// the FK and rolled back: answer as if the check had caught it (400 on RoleIds).</summary>
    private async Task<ActionResult> RoleDeletedMeanwhileAsync(AppUserRequest request)
        => await UnknownRolesAsync(request.RoleIds) ?? Conflict(new { message = AppUserMessages.Busy });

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
