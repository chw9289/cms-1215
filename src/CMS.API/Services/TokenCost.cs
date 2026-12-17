using CMS.API.Models;

namespace CMS.API.Services;

/// <summary>List-price estimate of token usage, from ModelPrice (USD per million tokens).</summary>
public static class TokenCost
{
    /// <summary>The model's price in effect on <paramref name="date"/>: its latest row with EffectiveFrom on or before it.</summary>
    public static ModelPrice? PriceOn(IEnumerable<ModelPrice> prices, string model, DateOnly date)
        => prices
            .Where(p => string.Equals(p.Model, model, StringComparison.OrdinalIgnoreCase) && p.EffectiveFrom <= date)
            .MaxBy(p => p.EffectiveFrom);

    /// <summary>USD, rounded to 6 decimals (half away from zero).</summary>
    public static decimal Cost(ModelPrice price, TokenUsageEntry e)
        => Math.Round(
            (e.InputTokens * price.InputPrice
             + e.CacheWrite5mTokens * price.CacheWrite5mPrice
             + e.CacheWrite1hTokens * price.CacheWrite1hPrice
             + e.CacheReadTokens * price.CacheReadPrice
             + e.OutputTokens * price.OutputPrice) / 1_000_000m,
            6, MidpointRounding.AwayFromZero);

    /// <summary>Today in Taipei (UTC+8, no daylight saving).</summary>
    public static DateOnly TaipeiToday(TimeProvider clock)
        => DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime.AddHours(8));
}
