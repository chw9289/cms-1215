using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>
/// Token 使用量 page: daily usage per user + date + project + model, and per agent type when asked
/// (<see cref="TokenUsageQuery.GroupByAgent"/>). Admins see everyone, others only themselves.
/// </summary>
[ApiController]
[Route("api/token-usages")]
public class TokenUsagesController(ITokenUsageRepository repo, IAuthorizationService authorization) : ControllerBase
{
    public const int MaxRangeDays = 366;

    [HttpGet]
    public async Task<ActionResult<TokenUsageResult>> Get([FromQuery] TokenUsageQuery query)
    {
        if (query.From is null) ModelState.AddModelError("from", TokenUsageMessages.FromRequired);
        if (query.To is null) ModelState.AddModelError("to", TokenUsageMessages.ToRequired);
        if (query is { From: { } f, To: { } t })
        {
            if (t < f) ModelState.AddModelError("to", TokenUsageMessages.ToBeforeFrom);
            else if (t.DayNumber - f.DayNumber + 1 > MaxRangeDays) ModelState.AddModelError("to", TokenUsageMessages.RangeTooLong);
        }
        if (!ModelState.IsValid) return ValidationProblem(ModelState);

        var isAdmin = (await authorization.AuthorizeAsync(User, AuthPolicies.Admin)).Succeeded;
        var userId = isAdmin
            ? (string.IsNullOrWhiteSpace(query.UserId) ? null : query.UserId.Trim())
            : User.FindFirst(AccessTokenService.UserIdClaim)!.Value;

        var rows = (await repo.QueryAsync(new TokenUsageFilter(
            query.From!.Value, query.To!.Value, userId,
            query.Project?.Trim(),
            string.IsNullOrWhiteSpace(query.Model) ? null : query.Model.Trim(),
            string.IsNullOrWhiteSpace(query.AgentType) ? null : query.AgentType.Trim(),
            query.GroupByAgent))).ToList();
        return Ok(new TokenUsageResult
        {
            Rows = rows,
            Totals = new TokenUsageTotals
            {
                InputTokens = rows.Sum(r => r.InputTokens),
                CacheWrite5mTokens = rows.Sum(r => r.CacheWrite5mTokens),
                CacheWrite1hTokens = rows.Sum(r => r.CacheWrite1hTokens),
                CacheReadTokens = rows.Sum(r => r.CacheReadTokens),
                OutputTokens = rows.Sum(r => r.OutputTokens),
                CostUsd = rows.Sum(r => r.CostUsd),
            },
        });
    }
}
