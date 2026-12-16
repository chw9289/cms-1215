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
public class AppUsersController(IAppUserRepository repo, DefaultPasswordHasher passwords) : ControllerBase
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
            return Conflict(new { message = $"使用者帳號 '{request.UserId}' 已存在" });

        var passwordHash = await passwords.GetDefaultPasswordHashAsync();
        if (passwordHash is null)
            return Problem(DefaultPasswordHasher.NotConfiguredMessage, statusCode: StatusCodes.Status500InternalServerError);

        var pkid = await repo.CreateAsync(request, passwordHash);
        var created = await repo.GetByIdAsync(pkid);
        return CreatedAtAction(nameof(GetById), new { id = pkid }, created);
    }

    /// <summary>Updates UserName / IsActive / roles. UserId and PasswordHash are never changed here
    /// (an Admin resets the password via POST /api/auth/reset-password).</summary>
    [HttpPut]
    public async Task<IActionResult> Update([FromBody] AppUserRequest request)
    {
        request.UserName = request.UserName.Trim();
        return await repo.UpdateAsync(request) ? NoContent() : NotFound();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
        => await repo.DeleteAsync(id) ? NoContent() : NotFound();
}
