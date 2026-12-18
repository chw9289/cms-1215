using System.Globalization;
using CMS.API.Models;

namespace CMS.API.Services;

/// <summary>
/// What the insight rules read: the dashboard figures already computed (<see cref="Result"/>), the daily costs and rows
/// of the analysis window, and the filters in effect (UserId null unless an admin picked a user).
/// </summary>
public record TokenInsightContext(
    TokenDashboardPeriods Periods,
    TokenDashboardResult Result,
    DailyCosts Daily,
    IReadOnlyList<TokenUsageDaily> WindowRows,
    string? UserId,
    string? Project,
    string? Model);

/// <summary>
/// The dashboard's insights: five deterministic rules, each giving at most one insight, ordered by severity
/// (warning, info, positive) and then by rule.
/// </summary>
public static class TokenInsights
{
    public const int SpikeLookbackDays = 28;
    public const int SpikeMinDaysWithUsage = 7;
    public const decimal SpikeMultiple = 3m;
    public const decimal SpikeBaselineFloorUsd = 1m;
    public const decimal ForecastThreshold = 0.20m;
    public const decimal AgentSkewThreshold = 0.15m;
    public const decimal CacheTrendThreshold = 0.05m;
    public const decimal ModelConcentrationThreshold = 0.70m;

    private static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;

    public static List<TokenInsight> Evaluate(TokenInsightContext c)
        => new[] { Spike(c), Forecast(c), AgentSkew(c), CacheTrend(c), ModelConcentration(c) }
            .OfType<TokenInsight>()
            .OrderBy(i => SeverityRank(i.Severity))  // stable: rule order within a severity
            .ToList();

    /// <summary>
    /// The day of the period with the highest cost / baseline, where baseline = max(median of the 28 days before it, $1),
    /// days without usage counting $0; fires at 3× the baseline. A day with fewer than 7 of its 28 days used is skipped.
    /// Ties go to the later day.
    /// </summary>
    internal static TokenInsight? Spike(TokenInsightContext c)
    {
        var p = c.Periods;
        (DateOnly Day, decimal Cost, decimal Median, decimal Multiple)? best = null;
        foreach (var day in TokenDashboardCalculator.Days(p.From, p.EffectiveTo))
        {
            var before = Enumerable.Range(1, SpikeLookbackDays).Select(i => day.AddDays(-i)).ToList();
            if (before.Count(c.Daily.HasUsage) < SpikeMinDaysWithUsage) continue;
            var median = Median(before.Select(c.Daily.On));
            var baseline = Math.Max(median, SpikeBaselineFloorUsd);
            var cost = c.Daily.On(day);
            if (cost < SpikeMultiple * baseline) continue;
            var multiple = cost / baseline;
            if (best is null || multiple >= best.Value.Multiple) best = (day, cost, median, multiple);
        }
        if (best is not { } b) return null;

        var basis = b.Median >= SpikeBaselineFloorUsd ? "前 28 天中位數" : $"基準 {Money(SpikeBaselineFloorUsd)} ";
        var sources = new List<string>();
        var dayRows = c.WindowRows.Where(r => r.UsageDate == b.Day).ToList();
        if (string.IsNullOrEmpty(c.Project)) sources.Add(TokenDashboardCalculator.Ranked(dayRows, r => r.Project)[0]);
        if (string.IsNullOrEmpty(c.Model)) sources.Add(TokenDashboardCalculator.Ranked(dayRows, r => r.Model)[0]);
        var from = sources.Count == 0 ? "" : "；主要來自 " + string.Join(" · ", sources);
        return new TokenInsight
        {
            Kind = "spike",
            Severity = TokenInsightSeverity.Warning,
            Message = $"{b.Day.ToString("MM/dd", Invariant)} 花費 {Money(b.Cost)}，是{basis}的 "
                      + $"{Math.Round(b.Multiple, 1, MidpointRounding.AwayFromZero).ToString("0.0", Invariant)} 倍{from}",
            Link = new TokenInsightLink { From = b.Day, To = b.Day, UserId = c.UserId, Project = c.Project, Model = c.Model },
        };
    }

    /// <summary>The month-end forecast is at least 20% above (warning) or below (positive) last month.</summary>
    internal static TokenInsight? Forecast(TokenInsightContext c)
    {
        if (c.Result.Kpis.Forecast is not { ChangeRatio: { } ratio } f || Math.Abs(ratio) < ForecastThreshold) return null;
        var up = ratio > 0;
        return new TokenInsight
        {
            Kind = "forecast",
            Severity = up ? TokenInsightSeverity.Warning : TokenInsightSeverity.Positive,
            Message = $"照目前速度，月底約 {Money(f.MonthEndCostUsd)}，比上月 {Money(f.LastMonthCostUsd)}"
                      + $" {(up ? "多" : "少")} {Percent(Math.Abs(ratio))}%",
        };
    }

    /// <summary>The agent type whose cost share exceeds its token share by the most, at least 15 points.</summary>
    internal static TokenInsight? AgentSkew(TokenInsightContext c)
    {
        var skewed = c.Result.Breakdowns.ByAgentType
            .Where(a => a is { TokenShare: not null, CostShare: not null })
            .Select(a => (a.Key, a.TokenShare, a.CostShare, Gap: a.CostShare!.Value - a.TokenShare!.Value))
            .Where(a => a.Gap >= AgentSkewThreshold)
            .OrderByDescending(a => a.Gap)
            .ThenBy(a => a.Key, StringComparer.Ordinal)
            .FirstOrDefault();
        if (skewed.Key is null) return null;
        return new TokenInsight
        {
            Kind = "agentSkew",
            Severity = TokenInsightSeverity.Info,
            Message = $"{AgentLabel(skewed.Key)} 只用了 {Percent(skewed.TokenShare!.Value)}% 的 token，"
                      + $"卻花了 {Percent(skewed.CostShare!.Value)}% 的錢",
        };
    }

    /// <summary>The cache hit rate moved at least 5 points from the previous period: up is positive, down a warning.</summary>
    internal static TokenInsight? CacheTrend(TokenInsightContext c)
    {
        var k = c.Result.Kpis;
        if (k is not { CacheHitRateDelta: { } delta, CacheHitRate: { } rate } || Math.Abs(delta) < CacheTrendThreshold) return null;
        var up = delta > 0;
        return new TokenInsight
        {
            Kind = "cacheTrend",
            Severity = up ? TokenInsightSeverity.Positive : TokenInsightSeverity.Warning,
            Message = $"Cache 命中率 {Percent(rate)}%，比上期{(up ? "上升" : "下降")} "
                      + $"{(Math.Abs(delta) * 100).ToString("0.0", Invariant)} pp",
        };
    }

    /// <summary>One model takes at least 70% of the cost. Not with a model filter, where it would always hold.</summary>
    internal static TokenInsight? ModelConcentration(TokenInsightContext c)
    {
        if (!string.IsNullOrEmpty(c.Model)) return null;
        if (c.Result.Breakdowns.ByModel.FirstOrDefault() is not { Share: { } share } top || share < ModelConcentrationThreshold)
            return null;
        return new TokenInsight
        {
            Kind = "modelConcentration",
            Severity = TokenInsightSeverity.Info,
            Message = $"{top.Key} 佔了本期 {Percent(share)}% 的花費",
        };
    }

    private static int SeverityRank(string severity) => severity switch
    {
        TokenInsightSeverity.Warning => 0,
        TokenInsightSeverity.Info => 1,
        _ => 2,
    };

    private static decimal Median(IEnumerable<decimal> values)
    {
        var v = values.Order().ToList();
        var mid = v.Count / 2;
        return v.Count % 2 == 1 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
    }

    private static string AgentLabel(string agentType) => agentType switch
    {
        AgentTypes.Main => "主對話",
        "unknown" => "未知",
        _ => agentType,
    };

    private static string Money(decimal usd) => "$" + usd.ToString("N2", Invariant);

    private static string Percent(decimal ratio) => Math.Round(ratio * 100, 0, MidpointRounding.AwayFromZero).ToString("0", Invariant);
}
