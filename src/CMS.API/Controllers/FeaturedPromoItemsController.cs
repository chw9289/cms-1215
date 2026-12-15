using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/featured-promo-items")]
public class FeaturedPromoItemsController(IFeaturedPromoItemRepository repo) : ControllerBase
{
    private const string InvalidReferenceMessage = "促銷代碼或訓練中心不存在";

    /// <summary>The Monday–Sunday week containing <c>WeekOf</c>, optionally for one training center.</summary>
    [HttpPost("query")]
    public async Task<ActionResult<IEnumerable<FeaturedPromoItem>>> Query([FromBody] FeaturedPromoItemQuery query)
    {
        var monday = FeaturedPromoItemQuery.WeekStart(query.WeekOf!.Value);
        return Ok(await repo.QueryAsync(query.TrainingCenterPkid, monday, monday.AddDays(6)));
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<FeaturedPromoItem>> GetById(int id)
    {
        var item = await repo.GetByIdAsync(id);
        return item is null ? NotFound() : Ok(item);
    }

    [HttpPost]
    public async Task<ActionResult<FeaturedPromoItem>> Create([FromBody] FeaturedPromoItemRequest request)
    {
        Normalize(request);
        var (result, pkid) = await repo.CreateAsync(request);
        if (result != FeaturedPromoSaveResult.Saved) return Failure(result, request);

        var created = await repo.GetByIdAsync(pkid);
        return CreatedAtAction(nameof(GetById), new { id = pkid }, created);
    }

    [HttpPut]
    public async Task<IActionResult> Update([FromBody] FeaturedPromoItemRequest request)
    {
        Normalize(request);
        var result = await repo.UpdateAsync(request);
        return result == FeaturedPromoSaveResult.Saved ? NoContent() : Failure(result, request);
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
        => await repo.DeleteAsync(id) ? NoContent() : NotFound();

    /// <summary>「−」: Slot − 1 (e.g. 2 → 1), swapping with the item above if there is one.</summary>
    [HttpPost("{id:int}/move-up")]
    public Task<IActionResult> MoveUp(int id) => Move(id, -1);

    /// <summary>「+」: Slot + 1 (e.g. 1 → 2), swapping with the item below if there is one.</summary>
    [HttpPost("{id:int}/move-down")]
    public Task<IActionResult> MoveDown(int id) => Move(id, +1);

    private async Task<IActionResult> Move(int id, int offset)
        => await repo.MoveAsync(id, offset) switch
        {
            SlotMoveResult.Moved => NoContent(),
            SlotMoveResult.OutOfRange => BadRequest(new
            {
                message = offset < 0 ? "已在第 1 個位置，無法上移" : $"已在第 {FeaturedPromoItem.MaxSlot} 個位置，無法下移",
            }),
            _ => NotFound(),
        };

    private ActionResult Failure(FeaturedPromoSaveResult result, FeaturedPromoItemRequest r) => result switch
    {
        FeaturedPromoSaveResult.InvalidReference => BadRequest(new { message = InvalidReferenceMessage }),
        FeaturedPromoSaveResult.SlotTaken => Conflict(new
        {
            message = $"{r.ScheduleOn:yyyy-MM-dd} 第 {r.Slot} 個位置已有上稿項目",
        }),
        _ => NotFound(),
    };

    /// <summary>Trims the text fields. ([Required] has already rejected blank values.)</summary>
    private static void Normalize(FeaturedPromoItemRequest r)
    {
        r.Topic = r.Topic.Trim();
        r.Description = r.Description.Trim();
    }
}
