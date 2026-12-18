using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/publish-statuses")]
public class PublishStatusesController(IPublishStatusRepository repo) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<PublishStatus>>> GetAll()
        => Ok(await repo.GetAllAsync());

    [HttpPost("query")]
    public async Task<ActionResult<IEnumerable<PublishStatus>>> Query([FromBody] PublishStatusQuery query)
        => Ok(await repo.QueryAsync(query));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<PublishStatus>> GetById(int id)
    {
        if (!TryGetKey(id, out var pkid)) return NotFound();
        var status = await repo.GetByIdAsync(pkid);
        return status is null ? NotFound() : Ok(status);
    }

    [HttpPost]
    public async Task<ActionResult<PublishStatus>> Create([FromBody] PublishStatusRequest request)
    {
        // [Required, Range(0,255)] has already validated Pkid; [Required] also rejects whitespace-only Description.
        var pkid = (byte)request.Pkid!.Value;
        request.Description = request.Description.Trim();

        if (await repo.ExistsAsync(pkid)) return Conflict(new { message = PkidExists(pkid) });

        try
        {
            await repo.CreateAsync(request);
        }
        catch (DuplicateKeyException)
        {
            return Conflict(new { message = PkidExists(pkid) }); // created by another request since the check
        }
        var created = await repo.GetByIdAsync(pkid);
        return CreatedAtAction(nameof(GetById), new { id = (int)pkid }, created);
    }

    [HttpPut]
    public async Task<IActionResult> Update([FromBody] PublishStatusRequest request)
    {
        request.Description = request.Description.Trim();
        return await repo.UpdateAsync(request) ? NoContent() : NotFound();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        if (!TryGetKey(id, out var pkid)) return NotFound();
        return await repo.DeleteAsync(pkid) switch
        {
            DeleteResult.Deleted => NoContent(),
            DeleteResult.InUse => Conflict(new { message = $"主代碼 {pkid} 仍被課程或促銷活動使用，無法刪除" }),
            _ => NotFound(),
        };
    }

    private static string PkidExists(byte pkid) => $"主代碼 {pkid} 已存在";

    /// <summary>pkid is a tinyint; anything outside 0–255 cannot exist.</summary>
    private static bool TryGetKey(int id, out byte pkid)
    {
        var valid = id is >= byte.MinValue and <= byte.MaxValue;
        pkid = valid ? (byte)id : default;
        return valid;
    }
}
