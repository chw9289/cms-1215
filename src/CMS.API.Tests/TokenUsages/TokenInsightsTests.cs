using CMS.API.Models;
using static CMS.API.Tests.TokenUsages.DashboardRows;

namespace CMS.API.Tests.TokenUsages;

/// <summary>The five insight rules and their order, through TokenDashboardCalculator.Build (today is a parameter).</summary>
public class TokenInsightsTests
{
    private const string Today = "2026-12-17";

    private static TokenInsight? Insight(TokenDashboardResult result, string kind) => result.Insights.SingleOrDefault(i => i.Kind == kind);

    // ---- spike ----

    [Fact]
    public void Spike_FiresAtThreeTimesTheMedianOfThe28DaysBefore_WithTheDaysTopProjectAndModel()
    {
        var result = Build("2026-12-15", "2026-12-15", Today,
        [
            .. Daily("2026-11-17", "2026-12-14", 2m),
            Row("2026-12-15", 6m, project: "cms", model: "claude-opus-5-5"),
            Row("2026-12-15", 2.4m, project: "shop", model: "claude-haiku-5-5"),
        ]);

        var spike = Insight(result, "spike")!;
        Assert.Equal(TokenInsightSeverity.Warning, spike.Severity);
        Assert.Equal("12/15 花費 $8.40，是前 28 天中位數的 4.2 倍；主要來自 cms · claude-opus-5-5", spike.Message);
        Assert.Equal(D("2026-12-15"), spike.Link!.From);
        Assert.Equal(D("2026-12-15"), spike.Link.To);
    }

    [Fact]
    public void Spike_DoesNotFire_BelowThreeTimesTheBaseline()
    {
        var result = Build("2026-12-15", "2026-12-15", Today, [.. Daily("2026-11-17", "2026-12-14", 2m), Row("2026-12-15", 5.99m)]);

        Assert.Null(Insight(result, "spike"));
    }

    [Theory]
    [InlineData(3, true)]
    [InlineData(2.99, false)]
    public void Spike_BaselineIsAtLeastOneDollar(decimal cost, bool fires)
    {
        var result = Build("2026-12-15", "2026-12-15", Today, [.. Daily("2026-11-17", "2026-12-14", 0.01m), Row("2026-12-15", cost)]);

        var spike = Insight(result, "spike");
        Assert.Equal(fires, spike is not null);
        if (fires) Assert.StartsWith("12/15 花費 $3.00，是基準 $1.00 的 3.0 倍", spike!.Message);
    }

    [Fact]
    public void Spike_CountsDaysWithoutUsageAsZeroInTheMedian()
    {
        // 10 of the 28 days cost $10, 18 have no usage: the median is $0, so the $1 floor applies and $3 is a spike.
        var result = Build("2026-12-15", "2026-12-15", Today, [.. Daily("2026-12-05", "2026-12-14", 10m), Row("2026-12-15", 3m)]);

        Assert.NotNull(Insight(result, "spike"));
    }

    [Fact]
    public void Spike_SkipsADay_WithFewerThan7DaysOfUsageBefore()
    {
        var result = Build("2026-12-15", "2026-12-15", Today, [.. Daily("2026-12-09", "2026-12-14", 0.5m), Row("2026-12-15", 100m)]);

        Assert.Null(Insight(result, "spike"));
    }

    [Fact]
    public void Spike_ReportsTheHighestMultiple_AndTheLaterDayOnATie()
    {
        var result = Build("2026-12-13", "2026-12-15", Today,
        [
            .. Daily("2026-11-15", "2026-12-12", 2m),
            Row("2026-12-13", 7m),   // 3.5×
            Row("2026-12-14", 8m),   // 4×
            Row("2026-12-15", 8m),   // 4× too (the median of its 28 days is still $2)
        ]);

        Assert.Equal(D("2026-12-15"), Insight(result, "spike")!.Link!.From);
    }

    [Fact]
    public void Spike_LeavesFilteredDimensionsOutOfItsSource_AndItsLinkCarriesTheFilters()
    {
        List<TokenUsageDaily> rows = [.. Daily("2026-11-17", "2026-12-14", 2m), Row("2026-12-15", 9m, project: "cms")];

        var byModel = Insight(Build("2026-12-15", "2026-12-15", Today, rows, userId: "dev1", model: "claude-opus-5-5"), "spike")!;
        Assert.EndsWith("；主要來自 cms", byModel.Message);
        Assert.Equal("dev1", byModel.Link!.UserId);
        Assert.Null(byModel.Link.Project);
        Assert.Equal("claude-opus-5-5", byModel.Link.Model);

        var byBoth = Insight(Build("2026-12-15", "2026-12-15", Today, rows, project: "p", model: "claude-opus-5-5"), "spike")!;
        Assert.EndsWith("的 4.5 倍", byBoth.Message);
    }

    // ---- forecast ----

    [Theory]
    [InlineData(20, "warning", "照目前速度，月底約 $31.00，比上月 $20.00 多 55%")]
    [InlineData(50, "positive", "照目前速度，月底約 $31.00，比上月 $50.00 少 38%")]
    [InlineData(28, null, null)]  // +11%
    public void Forecast_FiresAt20PercentAboveOrBelowLastMonth(decimal lastMonth, string? severity, string? message)
    {
        var result = Build("2026-12-01", "2026-12-17", Today, [.. Daily("2026-12-01", "2026-12-17", 1m), Row("2026-11-05", lastMonth)]);

        var insight = Insight(result, "forecast");
        Assert.Equal(severity, insight?.Severity);
        Assert.Equal(message, insight?.Message);
    }

    [Fact]
    public void Forecast_DoesNotFire_WhenLastMonthIsZero()
    {
        var result = Build("2026-12-01", "2026-12-17", Today, Daily("2026-12-01", "2026-12-17", 1m));

        Assert.Null(Insight(result, "forecast"));
    }

    // ---- agentSkew ----

    [Fact]
    public void AgentSkew_ReportsAnAgentTypeCostingFarMoreThanItsShareOfTokens()
    {
        var result = Build("2026-12-01", "2026-12-17", Today,
        [
            Row("2026-12-02", 5m, agent: "main", input: 90),
            Row("2026-12-02", 5m, agent: "Explore", input: 10),
        ]);

        var skew = Insight(result, "agentSkew")!;
        Assert.Equal(TokenInsightSeverity.Info, skew.Severity);
        Assert.Equal("Explore 只用了 10% 的 token，卻花了 50% 的錢", skew.Message);
    }

    [Fact]
    public void AgentSkew_ShowsMainAsTheMainConversation()
    {
        var result = Build("2026-12-01", "2026-12-17", Today,
            [Row("2026-12-02", 5m, agent: "main", input: 10), Row("2026-12-02", 5m, agent: "Explore", input: 90)]);

        Assert.Equal("主對話 只用了 10% 的 token，卻花了 50% 的錢", Insight(result, "agentSkew")!.Message);
    }

    [Fact]
    public void AgentSkew_ReportsTheLargestGap_AndTheFirstKeyOnATie()
    {
        // main and b-agent both take 10% of the tokens and 30% of the cost; a-agent costs less than its share.
        var result = Build("2026-12-01", "2026-12-17", Today,
        [
            Row("2026-12-02", 3m, agent: "main", input: 10),
            Row("2026-12-02", 3m, agent: "b-agent", input: 10),
            Row("2026-12-02", 4m, agent: "a-agent", input: 80),
        ]);

        Assert.StartsWith("b-agent 只用了 10% 的 token", Insight(result, "agentSkew")!.Message);
    }

    [Fact]
    public void AgentSkew_DoesNotFire_Under15Points()
    {
        var result = Build("2026-12-01", "2026-12-17", Today,
        [
            Row("2026-12-02", 6m, agent: "main", input: 50),
            Row("2026-12-02", 4m, agent: "Explore", input: 50),
        ]);

        Assert.Null(Insight(result, "agentSkew"));
    }

    // ---- cacheTrend ----

    [Theory]
    [InlineData(80, "positive", "Cache 命中率 80%，比上期上升 30.0 pp")]
    [InlineData(20, "warning", "Cache 命中率 20%，比上期下降 30.0 pp")]
    [InlineData(54, null, null)]
    public void CacheTrend_FiresWhenTheHitRateMoves5Points(long read, string? severity, string? message)
    {
        var result = Build("2026-12-01", "2026-12-17", Today,
        [
            Row("2026-11-20", 1m, input: 50, read: 50),       // previous period: 50%
            Row("2026-12-05", 1m, input: 100 - read, read: read),
        ]);

        var insight = Insight(result, "cacheTrend");
        Assert.Equal(severity, insight?.Severity);
        Assert.Equal(message, insight?.Message);
    }

    [Fact]
    public void CacheTrend_DoesNotFire_WithoutAPreviousHitRate()
    {
        var result = Build("2026-12-01", "2026-12-17", Today, [Row("2026-12-05", 1m, input: 10, read: 90)]);

        Assert.Null(Insight(result, "cacheTrend"));
    }

    // ---- modelConcentration ----

    [Theory]
    [InlineData(7, true)]
    [InlineData(6.9, false)]
    public void ModelConcentration_FiresWhenOneModelTakes70Percent(decimal opus, bool fires)
    {
        var result = Build("2026-12-01", "2026-12-17", Today,
            [Row("2026-12-02", opus), Row("2026-12-02", 10m - opus, model: "claude-haiku-5-5")]);

        var insight = Insight(result, "modelConcentration");
        Assert.Equal(fires, insight is not null);
        if (fires) Assert.Equal("claude-opus-5-5 佔了本期 70% 的花費", insight!.Message);
    }

    [Fact]
    public void ModelConcentration_DoesNotFire_WithAModelFilter()
    {
        var result = Build("2026-12-01", "2026-12-17", Today, [Row("2026-12-02", 1m)], model: "claude-opus-5-5");

        Assert.Null(Insight(result, "modelConcentration"));
    }

    // ---- order ----

    [Fact]
    public void Insights_AreOrderedBySeverity_ThenByRule()
    {
        var result = Build("2026-12-01", "2026-12-17", Today,
        [
            Row("2026-11-20", 5m, input: 100),               // November and the previous period: hit rate 0
            Row("2026-12-05", 10m, input: 50, read: 50),     // hit rate 50% (positive), one model (info), forecast $10 vs $5 (warning)
        ]);

        Assert.Equal(["forecast", "modelConcentration", "cacheTrend"], result.Insights.Select(i => i.Kind));
    }
}
