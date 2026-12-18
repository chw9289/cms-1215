using CMS.API.Models;

namespace CMS.API.Services;

/// <summary>
/// The dates a dashboard request covers, from its range and today (Taipei). <see cref="WindowFrom"/>..To is the one
/// query everything but the heatmap is computed from; <see cref="HeatmapFrom"/>..Today is the heatmap's own query.
/// </summary>
public record TokenDashboardPeriods(
    DateOnly From, DateOnly To, DateOnly Today, DateOnly EffectiveTo, DateOnly PrevFrom, DateOnly PrevTo,
    DateOnly WindowFrom, bool ForecastApplies, DateOnly HeatmapFrom);

/// <summary>
/// What <see cref="TokenDashboardCalculator.Build"/> works on. <see cref="WindowRows"/> are split by agent type;
/// <see cref="UserId"/>, <see cref="Project"/> and <see cref="Model"/> are the filters in effect (UserId null for
/// non-admins and for admins looking at everyone), carried into insight links.
/// </summary>
public record TokenDashboardInput(
    TokenDashboardPeriods Periods,
    IReadOnlyList<TokenUsageDaily> WindowRows,
    IReadOnlyList<TokenUsageDaily> HeatmapRows,
    IReadOnlyList<ModelPrice> Prices,
    bool IsAdmin,
    string? UserId,
    string? Project,
    string? Model);

/// <summary>Token 使用量總覽: KPIs, series, breakdowns, heatmap and insights, as pure functions of the rows and today.</summary>
public static class TokenDashboardCalculator
{
    public const int SeriesTopKeys = 5;
    public const int HeatmapDays = 365;
    public const int AverageDays = 7;

    public static TokenDashboardPeriods Periods(DateOnly from, DateOnly to, DateOnly today)
    {
        var effectiveTo = to < today ? to : Max(from, today);
        var days = effectiveTo.DayNumber - from.DayNumber + 1;
        var prevFrom = from.AddDays(-days);
        var forecastApplies = from <= today && today <= to;
        var windowFrom = Min(prevFrom, from.AddDays(-TokenInsights.SpikeLookbackDays));
        if (forecastApplies) windowFrom = Min(windowFrom, FirstOfMonth(today).AddMonths(-1));
        return new TokenDashboardPeriods(from, to, today, effectiveTo, prevFrom, from.AddDays(-1),
            windowFrom, forecastApplies, today.AddDays(-(HeatmapDays - 1)));
    }

    public static TokenDashboardResult Build(TokenDashboardInput input)
    {
        var p = input.Periods;
        var daily = new DailyCosts(input.WindowRows);
        var current = input.WindowRows.Where(r => r.UsageDate >= p.From && r.UsageDate <= p.EffectiveTo).ToList();
        var previous = input.WindowRows.Where(r => r.UsageDate >= p.PrevFrom && r.UsageDate <= p.PrevTo).ToList();
        var (noCacheCost, missingPriceModels) = NoCacheCost(current, input.Prices);

        var cost = current.Sum(r => r.CostUsd);
        var prevCost = previous.Sum(r => r.CostUsd);
        var hitRate = HitRate(current);
        var prevHitRate = HitRate(previous);

        var result = new TokenDashboardResult
        {
            From = p.From, To = p.To, EffectiveTo = p.EffectiveTo, PrevFrom = p.PrevFrom, PrevTo = p.PrevTo,
            Kpis = new TokenDashboardKpis
            {
                CostUsd = cost,
                PrevCostUsd = prevCost,
                CostChangeRatio = Ratio(cost - prevCost, prevCost),
                TokensIn = current.Sum(r => r.TokensIn),
                OutputTokens = current.Sum(r => r.OutputTokens),
                CacheHitRate = hitRate,
                PrevCacheHitRate = prevHitRate,
                CacheHitRateDelta = hitRate - prevHitRate,  // null when either is null
                NoCacheCostUsd = noCacheCost,
                CacheSavingsUsd = noCacheCost - cost,
                Forecast = p.ForecastApplies ? Forecast(p.Today, daily) : null,
            },
            Series = new TokenDashboardSeries
            {
                ByModel = Series(current, r => r.Model),
                ByProject = Series(current, r => r.Project),
                ByAgentType = Series(current, AgentKey),
                ByUser = input.IsAdmin ? Series(current, r => r.UserId) : null,
            },
            DailyAvg7 = Days(p.From, p.EffectiveTo)
                .Select(d => new TokenDailyCost { Date = d, CostUsd = Usd(daily.Sum(d.AddDays(-(AverageDays - 1)), d) / AverageDays) })
                .ToList(),
            Breakdowns = Breakdowns(current, input.IsAdmin),
            Heatmap = Heatmap(p, input.HeatmapRows),
            MissingPriceModels = missingPriceModels,
        };
        result.Insights = TokenInsights.Evaluate(new TokenInsightContext(
            p, result, daily, input.WindowRows, input.UserId, input.Project, input.Model));
        return result;
    }

    /// <summary>The period's cost with every cached token priced as input, per row at the price on its date.</summary>
    private static (decimal Cost, List<string> MissingPriceModels) NoCacheCost(
        IEnumerable<TokenUsageDaily> rows, IReadOnlyList<ModelPrice> prices)
    {
        var total = 0m;
        var missing = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var r in rows)
        {
            var price = TokenCost.PriceOn(prices, r.Model, r.UsageDate);
            if (price is null)
            {
                missing.Add(r.Model);
                total += r.CostUsd;  // no price, no saving
                continue;
            }
            total += Usd((r.TokensIn * price.InputPrice + r.OutputTokens * price.OutputPrice) / 1_000_000m);
        }
        return (total, missing.ToList());
    }

    private static TokenForecast Forecast(DateOnly today, DailyCosts daily)
    {
        var monthStart = FirstOfMonth(today);
        var monthToDate = daily.Sum(monthStart, today);
        var average = daily.Sum(today.AddDays(-AverageDays), today.AddDays(-1)) / AverageDays;
        var remainingDays = DateTime.DaysInMonth(today.Year, today.Month) - today.Day;
        var monthEnd = Usd(monthToDate + average * remainingDays);
        var lastMonth = daily.Sum(monthStart.AddMonths(-1), monthStart.AddDays(-1));
        return new TokenForecast
        {
            MonthEndCostUsd = monthEnd,
            LastMonthCostUsd = lastMonth,
            ChangeRatio = Ratio(monthEnd - lastMonth, lastMonth),
        };
    }

    private static List<TokenSeriesPoint> Series(IReadOnlyList<TokenUsageDaily> rows, Func<TokenUsageDaily, string> key)
    {
        var rank = Ranked(rows, key)
            .Take(SeriesTopKeys)
            .Select((k, i) => (k, i))
            .ToDictionary(x => x.k, x => x.i, StringComparer.Ordinal);
        string Bucket(TokenUsageDaily r) => rank.ContainsKey(key(r)) ? key(r) : TokenDashboardSeries.Other;
        return rows
            .GroupBy(r => (r.UsageDate, Key: Bucket(r)))
            .Select(g => new TokenSeriesPoint { Date = g.Key.UsageDate, Key = g.Key.Key, CostUsd = g.Sum(r => r.CostUsd) })
            .OrderBy(pt => pt.Date)
            .ThenBy(pt => rank.GetValueOrDefault(pt.Key, SeriesTopKeys))
            .ToList();
    }

    private static TokenDashboardBreakdowns Breakdowns(IReadOnlyList<TokenUsageDaily> rows, bool isAdmin)
    {
        var totalCost = rows.Sum(r => r.CostUsd);
        var totalTokens = rows.Sum(Tokens);

        List<T> By<T>(Func<TokenUsageDaily, string> key, Func<IGrouping<string, TokenUsageDaily>, T> item) where T : TokenBreakdownItem
            => rows.GroupBy(key, StringComparer.Ordinal)
                .Select(g =>
                {
                    var it = item(g);
                    it.Key = g.Key;
                    it.CostUsd = g.Sum(r => r.CostUsd);
                    it.Tokens = g.Sum(Tokens);
                    it.Share = Ratio(it.CostUsd, totalCost);
                    return it;
                })
                .OrderByDescending(it => it.CostUsd)
                .ThenBy(it => it.Key, StringComparer.Ordinal)
                .ToList();

        return new TokenDashboardBreakdowns
        {
            ByModel = By(r => r.Model, _ => new TokenBreakdownItem()),
            ByProject = By(r => r.Project, _ => new TokenBreakdownItem()),
            ByAgentType = By(AgentKey, g => new TokenAgentBreakdownItem
            {
                TokenShare = Ratio(g.Sum(Tokens), totalTokens),
                CostShare = Ratio(g.Sum(r => r.CostUsd), totalCost),
            }),
            ByUser = isAdmin ? By(r => r.UserId, g => new TokenUserBreakdownItem { CacheHitRate = HitRate(g) }) : null,
        };
    }

    private static List<TokenDailyCost> Heatmap(TokenDashboardPeriods p, IReadOnlyList<TokenUsageDaily> rows)
    {
        var daily = new DailyCosts(rows);
        return Days(p.HeatmapFrom, p.Today).Select(d => new TokenDailyCost { Date = d, CostUsd = daily.On(d) }).ToList();
    }

    /// <summary>Keys by total cost, highest first, then by key.</summary>
    internal static List<string> Ranked(IEnumerable<TokenUsageDaily> rows, Func<TokenUsageDaily, string> key)
        => rows.GroupBy(key, StringComparer.Ordinal)
            .Select(g => (g.Key, Cost: g.Sum(r => r.CostUsd)))
            .OrderByDescending(x => x.Cost)
            .ThenBy(x => x.Key, StringComparer.Ordinal)
            .Select(x => x.Key)
            .ToList();

    internal static string AgentKey(TokenUsageDaily r) => r.AgentType ?? AgentTypes.Main;

    private static long Tokens(TokenUsageDaily r) => r.TokensIn + r.OutputTokens;

    private static decimal? HitRate(IEnumerable<TokenUsageDaily> rows)
    {
        var list = rows as IReadOnlyCollection<TokenUsageDaily> ?? rows.ToList();
        return Ratio(list.Sum(r => r.CacheReadTokens), list.Sum(r => r.TokensIn));
    }

    /// <summary>numerator / denominator to 4 decimals; null when the denominator is 0.</summary>
    internal static decimal? Ratio(decimal numerator, decimal denominator)
        => denominator == 0 ? null : Math.Round(numerator / denominator, 4, MidpointRounding.AwayFromZero);

    /// <summary>USD to 6 decimals, as stored costs are.</summary>
    internal static decimal Usd(decimal amount) => Math.Round(amount, 6, MidpointRounding.AwayFromZero);

    /// <summary>Every date from..to, inclusive.</summary>
    public static IEnumerable<DateOnly> Days(DateOnly from, DateOnly to)
    {
        for (var d = from; d <= to; d = d.AddDays(1)) yield return d;
    }

    private static DateOnly FirstOfMonth(DateOnly d) => new(d.Year, d.Month, 1);
    private static DateOnly Min(DateOnly a, DateOnly b) => a < b ? a : b;
    private static DateOnly Max(DateOnly a, DateOnly b) => a > b ? a : b;
}

/// <summary>Cost per Taipei date, and which dates have any usage at all.</summary>
public sealed class DailyCosts
{
    private readonly Dictionary<DateOnly, decimal> _cost;

    public DailyCosts(IEnumerable<TokenUsageDaily> rows)
        => _cost = rows.GroupBy(r => r.UsageDate).ToDictionary(g => g.Key, g => g.Sum(r => r.CostUsd));

    /// <summary>The day's cost; 0 when it has no usage.</summary>
    public decimal On(DateOnly date) => _cost.GetValueOrDefault(date);

    public bool HasUsage(DateOnly date) => _cost.ContainsKey(date);

    /// <summary>Cost of from..to, inclusive.</summary>
    public decimal Sum(DateOnly from, DateOnly to) => TokenDashboardCalculator.Days(from, to).Sum(On);
}
