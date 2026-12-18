using CMS.API.Models;
using CMS.API.Services;
using CMS.API.Tests.Infrastructure;
using static CMS.API.Tests.TokenUsages.DashboardRows;

namespace CMS.API.Tests.TokenUsages;

/// <summary>TokenDashboardCalculator: periods, KPIs, forecast, series, breakdowns, daily average and heatmap (today is a parameter).</summary>
public class TokenDashboardCalculatorTests
{
    [Theory]
    // from, to, today → effectiveTo, prevFrom, prevTo, windowFrom, forecast
    [InlineData("2026-12-01", "2026-12-17", "2026-12-17", "2026-12-17", "2026-11-14", "2026-11-30", "2026-11-01", true)]  // 本月
    [InlineData("2026-12-17", "2026-12-17", "2026-12-17", "2026-12-17", "2026-12-16", "2026-12-16", "2026-11-01", true)]  // one day
    [InlineData("2026-12-01", "2026-12-31", "2026-12-17", "2026-12-17", "2026-11-14", "2026-11-30", "2026-11-01", true)]  // to after today
    [InlineData("2026-10-10", "2026-10-12", "2026-12-17", "2026-10-12", "2026-10-07", "2026-10-09", "2026-09-12", false)] // N < 28, past
    [InlineData("2026-01-01", "2026-12-31", "2026-12-17", "2026-12-17", "2025-01-15", "2025-12-31", "2025-01-15", true)]  // long range
    [InlineData("2027-01-05", "2027-01-10", "2026-12-17", "2027-01-05", "2027-01-04", "2027-01-04", "2026-12-08", false)] // all in the future
    public void Periods_ComparesWithThePreviousPeriodOfTheSameLength_AndCoverEveryLookback(
        string from, string to, string today, string effectiveTo, string prevFrom, string prevTo, string windowFrom, bool forecast)
    {
        var p = TokenDashboardCalculator.Periods(D(from), D(to), D(today));

        Assert.Equal(D(effectiveTo), p.EffectiveTo);
        Assert.Equal(D(prevFrom), p.PrevFrom);
        Assert.Equal(D(prevTo), p.PrevTo);
        Assert.Equal(D(windowFrom), p.WindowFrom);
        Assert.Equal(forecast, p.ForecastApplies);
        Assert.Equal(D(today).AddDays(-364), p.HeatmapFrom);
    }

    [Fact]
    public void Kpis_SumThePeriodUpToToday_AndCompareWithThePreviousPeriod()
    {
        var result = Build("2026-12-01", "2026-12-31", "2026-12-17",
        [
            Row("2026-11-20", 8m, input: 100, output: 10),                  // previous period (11-14..11-30)
            Row("2026-12-05", 10m, input: 50, read: 50, output: 5),
            Row("2026-12-17", 2m, input: 100, write5m: 20, output: 5),
            Row("2026-12-20", 99m, input: 999),                             // after today: not in the period
        ]);

        var k = result.Kpis;
        Assert.Equal(D("2026-12-17"), result.EffectiveTo);
        Assert.Equal(12m, k.CostUsd);
        Assert.Equal(8m, k.PrevCostUsd);
        Assert.Equal(0.5m, k.CostChangeRatio);
        Assert.Equal(50 + 50 + 100 + 20, k.TokensIn);
        Assert.Equal(10, k.OutputTokens);
        Assert.Equal(0.2273m, k.CacheHitRate);  // 50 / 220
        Assert.Equal(0m, k.PrevCacheHitRate);
        Assert.Equal(0.2273m, k.CacheHitRateDelta);
    }

    [Fact]
    public void Kpis_RatiosAreNull_WhenTheirDenominatorIsZero()
    {
        var result = Build("2026-12-01", "2026-12-17", "2026-12-17", [Row("2026-12-05", 0m)]);

        var k = result.Kpis;
        Assert.Null(k.CostChangeRatio);    // previous period cost 0
        Assert.Null(k.CacheHitRate);       // no tokens in
        Assert.Null(k.PrevCacheHitRate);
        Assert.Null(k.CacheHitRateDelta);
        Assert.Null(Assert.Single(result.Breakdowns.ByModel).Share);
        var agent = Assert.Single(result.Breakdowns.ByAgentType);
        Assert.Null(agent.TokenShare);
        Assert.Null(agent.CostShare);
    }

    [Fact]
    public void CacheNetSavings_PricesEveryCachedTokenAsInput()
    {
        // opus: input $4, cache read $0.2 per million. Actual 1M × 4 + 10M × 0.2 = $6; without cache 11M × 4 = $44.
        var result = Build("2026-12-01", "2026-12-17", "2026-12-17",
            [Row("2026-12-05", 6m, input: 1_000_000, read: 10_000_000)]);

        Assert.Equal(44m, result.Kpis.NoCacheCostUsd);
        Assert.Equal(38m, result.Kpis.CacheSavingsUsd);
        Assert.Empty(result.MissingPriceModels);
    }

    [Fact]
    public void CacheNetSavings_CanBeNegative_WhenCacheWritesCostMoreThanReadsSave()
    {
        // 10M 5-minute cache writes at $5 = $50; as plain input at $4 = $40.
        var result = Build("2026-12-01", "2026-12-17", "2026-12-17", [Row("2026-12-05", 50m, write5m: 10_000_000)]);

        Assert.Equal(40m, result.Kpis.NoCacheCostUsd);
        Assert.Equal(-10m, result.Kpis.CacheSavingsUsd);
    }

    [Fact]
    public void CacheNetSavings_UsesThePriceInEffectOnTheRowsDate()
    {
        var prices = Prices;
        prices.Add(FakeTokenUsageRepository.Price("claude-opus-5-5", D("2026-12-10"), 8m, 10m, 16m, 0.4m, 40m));

        var result = Build("2026-12-01", "2026-12-17", "2026-12-17",
            [Row("2026-12-09", 0.2m, read: 1_000_000), Row("2026-12-12", 0.4m, read: 1_000_000)], prices: prices);

        Assert.Equal(4m + 8m, result.Kpis.NoCacheCostUsd);
    }

    [Fact]
    public void CacheNetSavings_IsZeroForAModelWithoutPrice_WhichIsListed()
    {
        var result = Build("2026-12-01", "2026-12-17", "2026-12-17",
        [
            Row("2026-12-05", 3m, model: "mystery-model", read: 5_000_000),
            Row("2026-12-06", 6m, input: 1_000_000, read: 10_000_000),
        ]);

        Assert.Equal(3m + 44m, result.Kpis.NoCacheCostUsd);
        Assert.Equal(38m, result.Kpis.CacheSavingsUsd);
        Assert.Equal(["mystery-model"], result.MissingPriceModels);
    }

    [Fact]
    public void Forecast_IsMonthToDatePlusTheLast7DaysAverageForTheDaysLeft()
    {
        // Dec 1–17 at $1: month to date $17, average $1, 14 days left → $31. November $62.
        var result = Build("2026-12-01", "2026-12-17", "2026-12-17",
            [.. Daily("2026-12-01", "2026-12-17", 1m), Row("2026-11-05", 62m)]);

        var f = result.Kpis.Forecast!;
        Assert.Equal(31m, f.MonthEndCostUsd);
        Assert.Equal(62m, f.LastMonthCostUsd);
        Assert.Equal(-0.5m, f.ChangeRatio);
    }

    [Fact]
    public void Forecast_CountsDaysWithoutUsageAsZero_AndHasNoRatioWhenLastMonthIsZero()
    {
        // Only Dec 16 used, $7: month to date $7, average 7 / 7 = $1, 14 days left → $21.
        var result = Build("2026-12-01", "2026-12-17", "2026-12-17", [Row("2026-12-16", 7m)]);

        var f = result.Kpis.Forecast!;
        Assert.Equal(21m, f.MonthEndCostUsd);
        Assert.Equal(0m, f.LastMonthCostUsd);
        Assert.Null(f.ChangeRatio);
    }

    [Fact]
    public void Forecast_OnTheLastDayOfTheMonth_IsTheMonthToDate()
    {
        var result = Build("2026-11-01", "2026-11-30", "2026-11-30", Daily("2026-11-01", "2026-11-30", 1m));

        Assert.Equal(30m, result.Kpis.Forecast!.MonthEndCostUsd);
    }

    [Fact]
    public void Forecast_LooksAtTodaysMonth_EvenWhenTheRangeStartsEarlier()
    {
        // 近 30 天 on Dec 17 starts in November; the forecast is still for December.
        var result = Build("2026-11-18", "2026-12-17", "2026-12-17", [.. Daily("2026-12-01", "2026-12-17", 1m), Row("2026-11-20", 31m)]);

        var f = result.Kpis.Forecast!;
        Assert.Equal(31m, f.MonthEndCostUsd);
        Assert.Equal(31m, f.LastMonthCostUsd);
        Assert.Equal(0m, f.ChangeRatio);
    }

    [Theory]
    [InlineData("2026-11-01", "2026-11-30")]  // ends before today
    [InlineData("2026-12-18", "2026-12-31")]  // starts after today
    public void Forecast_IsNull_UnlessTheRangeIncludesToday(string from, string to)
    {
        var result = Build(from, to, "2026-12-17", Daily("2026-11-01", "2026-12-17", 1m));

        Assert.Null(result.Kpis.Forecast);
    }

    [Fact]
    public void Series_KeepsTheTop5KeysByPeriodCost_TiesByKey_AndSumsTheRestAsOther()
    {
        var result = Build("2026-12-01", "2026-12-17", "2026-12-17", SevenModels());

        Assert.Equal(
            ["zz 9", "yy 8", "aa 5", "bb 5", "cc 4", "__other 5"],
            result.Series.ByModel.Select(pt => $"{pt.Key} {pt.CostUsd:0.##}"));
        Assert.All(result.Series.ByModel, pt => Assert.Equal(D("2026-12-02"), pt.Date));
    }

    [Fact]
    public void Series_HasNoOther_WithFiveKeysOrFewer_AndIsOrderedByDateThenRank()
    {
        var result = Build("2026-12-01", "2026-12-17", "2026-12-17",
        [
            Row("2026-12-02", 1m, project: "small"), Row("2026-12-01", 5m, project: "big"), Row("2026-12-02", 3m, project: "big"),
        ]);

        Assert.Equal(["12-01 big", "12-02 big", "12-02 small"], result.Series.ByProject.Select(pt => $"{pt.Date:MM-dd} {pt.Key}"));
        Assert.Equal(["main"], result.Series.ByAgentType.Select(pt => pt.Key).Distinct());
    }

    [Fact]
    public void Breakdowns_ListEveryKey_ByCostThenKey_WithShares()
    {
        var result = Build("2026-12-01", "2026-12-17", "2026-12-17", SevenModels());

        Assert.Equal(["zz", "yy", "aa", "bb", "cc", "dd", "ee"], result.Breakdowns.ByModel.Select(b => b.Key));
        Assert.Equal(0.25m, result.Breakdowns.ByModel[0].Share);  // 9 of 36
    }

    [Fact]
    public void Breakdowns_ByAgentType_HaveTokenAndCostShares()
    {
        var result = Build("2026-12-01", "2026-12-17", "2026-12-17",
        [
            Row("2026-12-02", 1m, agent: "main", input: 80, output: 10),
            Row("2026-12-02", 3m, agent: "Explore", input: 5, output: 5),
        ]);

        var explore = result.Breakdowns.ByAgentType[0];
        Assert.Equal("Explore", explore.Key);
        Assert.Equal(10, explore.Tokens);
        Assert.Equal(0.1m, explore.TokenShare);
        Assert.Equal(0.75m, explore.CostShare);
        Assert.Equal(0.75m, explore.Share);
    }

    [Fact]
    public void Users_AreSplitForAdmins_WithTheirCacheHitRate_AndHiddenFromOthers()
    {
        List<TokenUsageDaily> rows = [Row("2026-12-02", 1m, user: "dev1", input: 50, read: 50), Row("2026-12-02", 2m, user: "dev2", input: 10)];

        var admin = Build("2026-12-01", "2026-12-17", "2026-12-17", rows);
        Assert.Equal(["dev2", "dev1"], admin.Breakdowns.ByUser!.Select(u => u.Key));
        Assert.Equal(0.5m, admin.Breakdowns.ByUser![1].CacheHitRate);
        Assert.Equal(["dev2", "dev1"], admin.Series.ByUser!.Select(pt => pt.Key));

        var other = Build("2026-12-01", "2026-12-17", "2026-12-17", rows, isAdmin: false);
        Assert.Null(other.Breakdowns.ByUser);
        Assert.Null(other.Series.ByUser);
    }

    [Fact]
    public void DailyAvg7_HasOneEntryPerDayOfThePeriod_CountingDaysWithoutUsageAsZero()
    {
        var result = Build("2026-12-01", "2026-12-08", "2026-12-17", [Row("2026-12-01", 7m)]);

        Assert.Equal(8, result.DailyAvg7.Count);
        Assert.Equal([1m, 1m, 1m, 1m, 1m, 1m, 1m, 0m], result.DailyAvg7.Select(d => d.CostUsd));
        Assert.Equal(D("2026-12-08"), result.DailyAvg7[^1].Date);
    }

    [Fact]
    public void DailyAvg7_UsesDaysBeforeTheRange()
    {
        var result = Build("2026-12-10", "2026-12-10", "2026-12-17", [Row("2026-12-04", 7m)]);

        Assert.Equal(1m, Assert.Single(result.DailyAvg7).CostUsd);
    }

    [Fact]
    public void Heatmap_HasExactly365Days_EndingToday_WhateverTheRange()
    {
        var result = Build("2026-12-01", "2026-12-02", "2026-12-17",
            [Row("2026-12-01", 1m)], heatmap: [Row("2025-12-18", 2m), Row("2026-03-01", 3m), Row("2026-03-01", 1m)]);

        Assert.Equal(365, result.Heatmap.Count);
        Assert.Equal(D("2025-12-18"), result.Heatmap[0].Date);
        Assert.Equal(D("2026-12-17"), result.Heatmap[^1].Date);
        Assert.Equal(2m, result.Heatmap[0].CostUsd);
        Assert.Equal(4m, result.Heatmap.Single(h => h.Date == D("2026-03-01")).CostUsd);
        Assert.Equal(6m, result.Heatmap.Sum(h => h.CostUsd));
    }

    [Fact]
    public void NoUsage_GivesZeros_EmptyLists_AndNoInsights()
    {
        var result = Build("2026-12-01", "2026-12-17", "2026-12-17", []);

        Assert.Equal(0m, result.Kpis.CostUsd);
        Assert.Equal(0m, result.Kpis.CacheSavingsUsd);
        Assert.Empty(result.Series.ByModel);
        Assert.Empty(result.Breakdowns.ByModel);
        Assert.Equal(365, result.Heatmap.Count);
        Assert.Empty(result.Insights);
    }

    private static List<TokenUsageDaily> SevenModels() =>
    [
        Row("2026-12-02", 9m, model: "zz"), Row("2026-12-02", 8m, model: "yy"), Row("2026-12-02", 5m, model: "bb"),
        Row("2026-12-02", 5m, model: "aa"), Row("2026-12-02", 4m, model: "cc"), Row("2026-12-02", 3m, model: "dd"),
        Row("2026-12-02", 2m, model: "ee"),
    ];
}
