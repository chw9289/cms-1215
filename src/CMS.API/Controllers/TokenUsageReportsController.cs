using System.Text.RegularExpressions;
using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>
/// Claude Code session reports, sent by the SessionEnd hook in tools/token-report. API key only (X-Api-Key):
/// the user is the key's owner, never the body. A report replaces everything stored for the session.
/// </summary>
[ApiController]
[Route("api/token-usage-reports")]
[Authorize(AuthenticationSchemes = ApiKeyAuthentication.SchemeName)]
public partial class TokenUsageReportsController(ITokenUsageRepository repo, IApiKeyRepository keys, TimeProvider clock)
    : ControllerBase
{
    public const int MaxEntries = 100;
    /// <summary>How far back a report may go, in days before today (Taipei).</summary>
    public const int MaxAgeDays = 90;
    /// <summary>
    /// The most any one token count of an entry may be (one day, model and agent type of one session): over 100 times
    /// the largest real count seen, yet small enough that the totals the Token usage pages add up (bigint in SQL, long
    /// in C#) would need close to a billion such rows to overflow, where one report could do it before.
    /// </summary>
    public const long MaxTokens = 10_000_000_000;

    [HttpPut("{sessionId}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Put(string sessionId, [FromBody] TokenUsageReportRequest request)
    {
        var userId = User.FindFirst(AccessTokenService.UserIdClaim)!.Value;
        var project = request.Project?.Trim();
        var usage = request.Usage ?? [];

        if (!SessionIdPattern().IsMatch(sessionId))
            ModelState.AddModelError("sessionId", TokenUsageMessages.SessionIdInvalid);
        if (string.IsNullOrEmpty(project))
            ModelState.AddModelError("project", TokenUsageMessages.ProjectRequired);
        else if (project.Length > 200)
            ModelState.AddModelError("project", TokenUsageMessages.ProjectTooLong);
        if (usage.Count == 0)
            ModelState.AddModelError("usage", TokenUsageMessages.UsageRequired);
        else if (usage.Count > MaxEntries)
            ModelState.AddModelError("usage", TokenUsageMessages.UsageTooMany);
        else
        {
            for (var i = 0; i < usage.Count; i++)
                if (usage[i] is null) ModelState.AddModelError($"usage[{i}]", TokenUsageMessages.UsageEntryRequired);
        }
        if (!ModelState.IsValid) return ValidationProblem(ModelState);

        var today = TokenCost.TaipeiToday(clock);
        var latest = today.AddDays(1);
        var earliest = today.AddDays(-MaxAgeDays);
        var models = usage.Select(e => e.Model?.Trim()).OfType<string>().Where(m => m.Length is > 0 and <= 100);
        var prices = (await repo.GetPricesAsync(models)).ToList();

        var rows = new List<TokenUsageRow>();
        var seen = new HashSet<(DateOnly, string, string)>();
        for (var i = 0; i < usage.Count; i++)
        {
            var e = usage[i];
            var at = $"usage[{i}]";
            var model = e.Model?.Trim();
            // Missing = main, so hooks from before #28 keep working.
            var agentType = e.AgentType is null ? AgentTypes.Main : e.AgentType.Trim();
            var valid = true;
            void Error(string field, string message) { ModelState.AddModelError($"{at}.{field}", message); valid = false; }

            if (e.UsageDate is not { } date) { Error("usageDate", TokenUsageMessages.UsageDateRequired); date = default; }
            else if (date > latest) Error("usageDate", TokenUsageMessages.UsageDateTooLate(latest));
            else if (date < earliest) Error("usageDate", TokenUsageMessages.UsageDateTooEarly(earliest));

            if (string.IsNullOrEmpty(model)) Error("model", TokenUsageMessages.ModelRequired);
            else if (model.Length > 100) Error("model", TokenUsageMessages.ModelTooLong);

            if (agentType.Length == 0) Error("agentType", TokenUsageMessages.AgentTypeBlank);
            else if (agentType.Length > AgentTypes.MaxLength) Error("agentType", TokenUsageMessages.AgentTypeTooLong);

            long[] counts = [e.InputTokens, e.CacheWrite5mTokens, e.CacheWrite1hTokens, e.CacheReadTokens, e.OutputTokens];
            if (counts.Any(c => c < 0)) Error("tokens", TokenUsageMessages.NegativeTokens);
            else if (counts.Any(c => c > MaxTokens)) Error("tokens", TokenUsageMessages.TooManyTokens);
            else if (counts.All(c => c == 0)) Error("tokens", TokenUsageMessages.AllZero);
            if (!valid) continue;

            // Case-insensitive, like the database's unique index.
            if (!seen.Add((date, model!.ToLowerInvariant(), agentType.ToLowerInvariant())))
            {
                Error("model", TokenUsageMessages.DuplicateEntry);
                continue;
            }
            if (TokenCost.PriceOn(prices, model, date) is not { } price) { Error("model", TokenUsageMessages.NoPrice(model, date)); continue; }

            rows.Add(new TokenUsageRow
            {
                UsageDate = date,
                Model = price.Model,  // as stored, so one model never shows under two spellings
                AgentType = agentType,
                InputTokens = e.InputTokens,
                CacheWrite5mTokens = e.CacheWrite5mTokens,
                CacheWrite1hTokens = e.CacheWrite1hTokens,
                CacheReadTokens = e.CacheReadTokens,
                OutputTokens = e.OutputTokens,
                CostUsd = TokenCost.Cost(price, e),
            });
        }
        if (!ModelState.IsValid) return ValidationProblem(ModelState);

        try
        {
            if (await repo.ReplaceSessionAsync(sessionId, userId, project!, rows) == TokenUsageSaveResult.OwnedByOther)
                return Problem(TokenUsageMessages.SessionOwnedByOther, statusCode: StatusCodes.Status409Conflict);
        }
        catch (DuplicateKeyException)
        {
            // The same session inserted concurrently by another user's report.
            return Problem(TokenUsageMessages.SessionOwnedByOther, statusCode: StatusCodes.Status409Conflict);
        }

        if (int.TryParse(User.FindFirst(ApiKeyAuthentication.ApiKeyIdClaim)?.Value, out var keyId))
            await keys.TouchAsync(keyId);
        return NoContent();
    }

    [GeneratedRegex("^[A-Za-z0-9_-]{1,64}$")]
    private static partial Regex SessionIdPattern();
}
