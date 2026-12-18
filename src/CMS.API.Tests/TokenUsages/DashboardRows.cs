using CMS.API.Models;
using CMS.API.Services;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.TokenUsages;

/// <summary>Builds dashboard rows and runs <see cref="TokenDashboardCalculator"/> the way the endpoint does.</summary>
internal static class DashboardRows
{
    public static DateOnly D(string date) => DateOnly.Parse(date);

    public static TokenUsageDaily Row(string date, decimal cost, string model = "claude-opus-5-5", string project = "p1",
        string agent = "main", string user = "dev1", long input = 0, long write5m = 0, long write1h = 0, long read = 0,
        long output = 0)
        => new()
        {
            UsageDate = D(date), CostUsd = cost, Model = model, Project = project, AgentType = agent, UserId = user,
            InputTokens = input, CacheWrite5mTokens = write5m, CacheWrite1hTokens = write1h, CacheReadTokens = read,
            OutputTokens = output,
        };

    /// <summary>One row per day from..to, each costing <paramref name="cost"/>.</summary>
    public static IEnumerable<TokenUsageDaily> Daily(string from, string to, decimal cost, string model = "claude-opus-5-5")
        => TokenDashboardCalculator.Days(D(from), D(to)).Select(d => Row(d.ToString("yyyy-MM-dd"), cost, model));

    public static List<ModelPrice> Prices => new FakeTokenUsageRepository().Prices;

    /// <summary>
    /// Runs the calculator over <paramref name="rows"/> (kept to the analysis window as the endpoint's query would,
    /// and used for the heatmap too unless <paramref name="heatmap"/> is given).
    /// </summary>
    public static TokenDashboardResult Build(string from, string to, string today, IEnumerable<TokenUsageDaily> rows,
        bool isAdmin = true, string? userId = null, string? project = null, string? model = null,
        List<ModelPrice>? prices = null, IEnumerable<TokenUsageDaily>? heatmap = null)
    {
        var all = rows.ToList();
        var p = TokenDashboardCalculator.Periods(D(from), D(to), D(today));
        var window = all.Where(r => r.UsageDate >= p.WindowFrom && r.UsageDate <= p.To).ToList();
        var year = (heatmap ?? all).Where(r => r.UsageDate >= p.HeatmapFrom && r.UsageDate <= p.Today).ToList();
        return TokenDashboardCalculator.Build(new TokenDashboardInput(
            p, window, year, prices ?? Prices, isAdmin, userId, project, model));
    }
}
