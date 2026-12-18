namespace CMS.API.Models;

/// <summary>
/// Query string of <c>GET /api/token-usages/dashboard</c>. From and To are inclusive Taipei dates; the rules are those
/// of <see cref="TokenUsageQuery"/> (no agent type filter: the dashboard always splits by agent type).
/// </summary>
public class TokenDashboardQuery
{
    public DateOnly? From { get; set; }
    public DateOnly? To { get; set; }
    /// <summary>Exact match; honoured for Admins only.</summary>
    public string? UserId { get; set; }
    /// <summary>Contains.</summary>
    public string? Project { get; set; }
    /// <summary>Exact match.</summary>
    public string? Model { get; set; }
}

/// <summary>
/// Token 使用量總覽. Every amount is a List-price estimate in USD. A rate, share or ratio whose denominator is 0 is null.
/// </summary>
public class TokenDashboardResult
{
    public DateOnly From { get; set; }
    public DateOnly To { get; set; }
    /// <summary>min(To, today), but never before From: the period's figures stop here.</summary>
    public DateOnly EffectiveTo { get; set; }
    /// <summary>The previous period: as many days as From..EffectiveTo, ending the day before From.</summary>
    public DateOnly PrevFrom { get; set; }
    public DateOnly PrevTo { get; set; }
    public TokenDashboardKpis Kpis { get; set; } = new();
    public TokenDashboardSeries Series { get; set; } = new();
    /// <summary>One entry per day of From..EffectiveTo: the average daily cost of that day and the 6 before it.</summary>
    public List<TokenDailyCost> DailyAvg7 { get; set; } = [];
    public TokenDashboardBreakdowns Breakdowns { get; set; } = new();
    /// <summary>Always 365 entries, today−364 to today, whatever the range (the user, project and model filters apply).</summary>
    public List<TokenDailyCost> Heatmap { get; set; } = [];
    public List<TokenInsight> Insights { get; set; } = [];
    /// <summary>Models of the period with no ModelPrice: their rows count a cache net saving of 0.</summary>
    public List<string> MissingPriceModels { get; set; } = [];
}

public class TokenDashboardKpis
{
    public decimal CostUsd { get; set; }
    public decimal PrevCostUsd { get; set; }
    /// <summary>(CostUsd − PrevCostUsd) / PrevCostUsd.</summary>
    public decimal? CostChangeRatio { get; set; }
    /// <summary>Input + both cache writes + cache read.</summary>
    public long TokensIn { get; set; }
    public long OutputTokens { get; set; }
    /// <summary>CacheRead / TokensIn.</summary>
    public decimal? CacheHitRate { get; set; }
    public decimal? PrevCacheHitRate { get; set; }
    /// <summary>CacheHitRate − PrevCacheHitRate; null when either is null.</summary>
    public decimal? CacheHitRateDelta { get; set; }
    /// <summary>Cache net savings: NoCacheCostUsd − CostUsd. Negative when cache writes cost more than reads saved.</summary>
    public decimal CacheSavingsUsd { get; set; }
    /// <summary>The period's cost with every cached token priced as plain input.</summary>
    public decimal NoCacheCostUsd { get; set; }
    /// <summary>Null unless From ≤ today ≤ To.</summary>
    public TokenForecast? Forecast { get; set; }
}

/// <summary>Month-end forecast for the calendar month of today.</summary>
public class TokenForecast
{
    public decimal MonthEndCostUsd { get; set; }
    /// <summary>The whole previous calendar month.</summary>
    public decimal LastMonthCostUsd { get; set; }
    /// <summary>(MonthEndCostUsd − LastMonthCostUsd) / LastMonthCostUsd.</summary>
    public decimal? ChangeRatio { get; set; }
}

/// <summary>
/// Daily cost of From..EffectiveTo per dimension: the 5 keys with the highest period cost, the rest summed under
/// <see cref="TokenDashboardSeries.Other"/>. Days on which a key has no usage are left out.
/// </summary>
public class TokenDashboardSeries
{
    public const string Other = "__other";

    public List<TokenSeriesPoint> ByModel { get; set; } = [];
    public List<TokenSeriesPoint> ByProject { get; set; } = [];
    public List<TokenSeriesPoint> ByAgentType { get; set; } = [];
    /// <summary>Null for non-admins.</summary>
    public List<TokenSeriesPoint>? ByUser { get; set; }
}

public class TokenSeriesPoint
{
    public DateOnly Date { get; set; }
    public string Key { get; set; } = string.Empty;
    public decimal CostUsd { get; set; }
}

public class TokenDailyCost
{
    public DateOnly Date { get; set; }
    public decimal CostUsd { get; set; }
}

/// <summary>Totals of From..EffectiveTo per dimension: every key, by cost (highest first), then key.</summary>
public class TokenDashboardBreakdowns
{
    public List<TokenBreakdownItem> ByModel { get; set; } = [];
    public List<TokenBreakdownItem> ByProject { get; set; } = [];
    public List<TokenAgentBreakdownItem> ByAgentType { get; set; } = [];
    /// <summary>Null for non-admins.</summary>
    public List<TokenUserBreakdownItem>? ByUser { get; set; }
}

public class TokenBreakdownItem
{
    public string Key { get; set; } = string.Empty;
    public decimal CostUsd { get; set; }
    /// <summary>TokensIn + OutputTokens.</summary>
    public long Tokens { get; set; }
    /// <summary>Share of the period's cost.</summary>
    public decimal? Share { get; set; }
}

public class TokenAgentBreakdownItem : TokenBreakdownItem
{
    /// <summary>Share of the period's tokens (TokensIn + OutputTokens).</summary>
    public decimal? TokenShare { get; set; }
    /// <summary>Share of the period's cost (same as Share).</summary>
    public decimal? CostShare { get; set; }
}

public class TokenUserBreakdownItem : TokenBreakdownItem
{
    /// <summary>The user's CacheRead / TokensIn.</summary>
    public decimal? CacheHitRate { get; set; }
}

public static class TokenInsightSeverity
{
    public const string Warning = "warning";
    public const string Info = "info";
    public const string Positive = "positive";
}

public class TokenInsight
{
    /// <summary>spike | forecast | agentSkew | cacheTrend | modelConcentration.</summary>
    public string Kind { get; set; } = string.Empty;
    /// <summary><see cref="TokenInsightSeverity"/>.</summary>
    public string Severity { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    /// <summary>Filters for the Token usage page showing the rows behind the insight; null when there are none.</summary>
    public TokenInsightLink? Link { get; set; }
}

public class TokenInsightLink
{
    public DateOnly From { get; set; }
    public DateOnly To { get; set; }
    public string? UserId { get; set; }
    public string? Project { get; set; }
    public string? Model { get; set; }
}
