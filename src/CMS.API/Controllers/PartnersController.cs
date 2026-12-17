using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/partners")]
public class PartnersController(IPartnerRepository repo) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<Partner>>> GetAll()
        => Ok(await repo.GetAllAsync());

    [HttpPost("query")]
    public async Task<ActionResult<IEnumerable<Partner>>> Query([FromBody] PartnerQuery query)
        => Ok(await repo.QueryAsync(query));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<Partner>> GetById(int id)
    {
        if (!TryGetKey(id, out var pkid)) return NotFound();
        var partner = await repo.GetByIdAsync(pkid);
        return partner is null ? NotFound() : Ok(partner);
    }

    [HttpPost]
    public async Task<ActionResult<Partner>> Create([FromBody] PartnerRequest request)
    {
        Normalize(request);
        var pkid = await repo.CreateAsync(request);
        var created = await repo.GetByIdAsync(pkid);
        return CreatedAtAction(nameof(GetById), new { id = (int)pkid }, created);
    }

    [HttpPut]
    public async Task<IActionResult> Update([FromBody] PartnerRequest request)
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
            DeleteResult.InUse => Conflict(new { message = $"主代碼 {pkid} 仍被課程、認證或課程群組使用，無法刪除" }),
            _ => NotFound(),
        };
    }

    /// <summary>Trims every string; a blank ImageFilename becomes NULL.
    /// ([Required] has already rejected blank required strings.)</summary>
    private static void Normalize(PartnerRequest r)
    {
        r.Name = r.Name.Trim();
        r.AppKey = r.AppKey.Trim();
        r.NameOnPartnerMenu = r.NameOnPartnerMenu.Trim();
        r.NameOnCourseDetailPage = r.NameOnCourseDetailPage.Trim();
        r.ImageFilename = string.IsNullOrWhiteSpace(r.ImageFilename) ? null : r.ImageFilename.Trim();
    }

    /// <summary>pkid is a smallint; anything outside its range cannot exist.</summary>
    private static bool TryGetKey(int id, out short pkid)
    {
        var valid = id is >= short.MinValue and <= short.MaxValue;
        pkid = valid ? (short)id : default;
        return valid;
    }
}
