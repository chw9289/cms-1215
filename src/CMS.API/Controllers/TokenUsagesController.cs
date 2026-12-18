using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>
/// Token 使用量 page: daily usage per user + date + project + model, and per agent type when asked
/// (<see cref="TokenUsageQuery.GroupByAgent"/>), and the Token 使用量總覽 dashboard over the same rows.
/// Admins see everyone, others only themselves.
/// </summary>
[ApiController]
[Route("api/token-usages")]
public class TokenUsagesController(
    ITokenUsageRepository repo, IAuthorizationService authorization, TimeProvider clock) : ControllerBase
{
    public const int MaxRangeDays = 366;

    [HttpGet]
    public async Task<ActionResult<TokenUsageResult>> Get([FromQuery] TokenUsageQuery query)
    {
        if (!IsValidRange(query.From, query.To)) return ValidationProblem(ModelState);
        var (_, userId) = await ResolveUserAsync(query.UserId);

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

    /// <summary>
    /// Token 使用量總覽: KPIs, daily series, breakdowns, a year heatmap and insights for From..To, with the range and
    /// permission rules of <see cref="Get"/>. Today is the Taipei date.
    /// </summary>
    [HttpGet("dashboard")]
    public async Task<ActionResult<TokenDashboardResult>> Dashboard([FromQuery] TokenDashboardQuery query)
    {
        if (!IsValidRange(query.From, query.To)) return ValidationProblem(ModelState);
        var (isAdmin, userId) = await ResolveUserAsync(query.UserId);
        var project = string.IsNullOrWhiteSpace(query.Project) ? null : query.Project.Trim();
        var model = string.IsNullOrWhiteSpace(query.Model) ? null : query.Model.Trim();

        var periods = TokenDashboardCalculator.Periods(query.From!.Value, query.To!.Value, TokenCost.TaipeiToday(clock));
        var windowRows = (await repo.QueryAsync(new TokenUsageFilter(
            periods.WindowFrom, periods.To, userId, project, model, AgentType: null, GroupByAgent: true))).ToList();
        var heatmapRows = (await repo.QueryAsync(new TokenUsageFilter(
            periods.HeatmapFrom, periods.Today, userId, project, model, AgentType: null, GroupByAgent: false))).ToList();
        var prices = (await repo.GetPricesAsync(windowRows.Select(r => r.Model).Distinct(StringComparer.OrdinalIgnoreCase))).ToList();

        return Ok(TokenDashboardCalculator.Build(new TokenDashboardInput(
            periods, windowRows, heatmapRows, prices, isAdmin, isAdmin ? userId : null, project, model)));
    }

    /// <summary>from and to are required, to ≥ from, at most <see cref="MaxRangeDays"/> days; errors go to ModelState.</summary>
    private bool IsValidRange(DateOnly? from, DateOnly? to)
    {
        if (from is null) ModelState.AddModelError("from", TokenUsageMessages.FromRequired);
        if (to is null) ModelState.AddModelError("to", TokenUsageMessages.ToRequired);
        if (from is { } f && to is { } t)
        {
            if (t < f) ModelState.AddModelError("to", TokenUsageMessages.ToBeforeFrom);
            else if (t.DayNumber - f.DayNumber + 1 > MaxRangeDays) ModelState.AddModelError("to", TokenUsageMessages.RangeTooLong);
        }
        return ModelState.IsValid;
    }

    /// <summary>
    /// Whose rows to read: for an Admin the requested user (null = everyone), for anyone else always themselves,
    /// whatever they asked for.
    /// </summary>
    private async Task<(bool IsAdmin, string? UserId)> ResolveUserAsync(string? requestedUserId)
    {
        var isAdmin = (await authorization.AuthorizeAsync(User, AuthPolicies.Admin)).Succeeded;
        return isAdmin
            ? (true, string.IsNullOrWhiteSpace(requestedUserId) ? null : requestedUserId.Trim())
            : (false, User.FindFirst(AccessTokenService.UserIdClaim)!.Value);
    }
}
