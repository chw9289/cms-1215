using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/course-groups")]
public class CourseGroupsController(ICourseGroupRepository repo) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<CourseGroup>>> GetAll()
        => Ok(await repo.GetAllAsync());

    [HttpPost("query")]
    public async Task<ActionResult<IEnumerable<CourseGroup>>> Query([FromBody] CourseGroupQuery query)
        => Ok(await repo.QueryAsync(query));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<CourseGroup>> GetById(int id)
    {
        if (!TryGetKey(id, out var pkid)) return NotFound();
        var group = await repo.GetByIdAsync(pkid);
        return group is null ? NotFound() : Ok(group);
    }

    [HttpPost]
    public async Task<ActionResult<CourseGroup>> Create([FromBody] CourseGroupRequest request)
    {
        Normalize(request);
        var pkid = await repo.CreateAsync(request);
        var created = await repo.GetByIdAsync(pkid);
        return CreatedAtAction(nameof(GetById), new { id = (int)pkid }, created);
    }

    [HttpPut]
    public async Task<IActionResult> Update([FromBody] CourseGroupRequest request)
    {
        Normalize(request);
        return await repo.UpdateAsync(request) ? NoContent() : NotFound();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        if (!TryGetKey(id, out var pkid)) return NotFound();
        return await repo.DeleteAsync(pkid) switch
        {
            DeleteResult.Deleted => NoContent(),
            DeleteResult.InUse => Conflict(new { message = $"主代碼 {pkid} 仍被課程或廠商課程群組使用，無法刪除" }),
            _ => NotFound(),
        };
    }

    /// <summary>[Required] has already rejected a blank Description.</summary>
    private static void Normalize(CourseGroupRequest r) => r.Description = r.Description.Trim();

    /// <summary>pkid is a smallint; anything outside its range cannot exist.</summary>
    private static bool TryGetKey(int id, out short pkid)
    {
        var valid = id is >= short.MinValue and <= short.MaxValue;
        pkid = valid ? (short)id : default;
        return valid;
    }
}
