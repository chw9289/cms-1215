using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using CMS.API.Services;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.TokenUsages;

/// <summary>GET /api/token-usages/dashboard (Token 使用量總覽): auth, range rules, own-data rule and today's date.</summary>
public class TokenDashboardEndpointTests : IAsyncLifetime
{
    private const string Cms = "chw9289/cms-1215";
    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };

    public Task InitializeAsync()
    {
        var t = _factory.TokenUsage;
        t.Add("s1", "dev1", Cms, Row("2026-12-01", "claude-opus-5-5", 3m), Row("2026-12-16", "claude-opus-5-5", 2m, agent: "Explore"));
        t.Add("s2", "dev1", Cms, Row("2026-11-20", "claude-sonnet-5-5", 4m), Row("2026-12-05", "claude-haiku-5-5", 0.5m));
        t.Add("s3", "dev2", "acme/shop", Row("2026-12-02", "claude-sonnet-5-5", 7m), Row("2026-12-31", "claude-sonnet-5-5", 1m));
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    private static TokenUsageRow Row(string date, string model, decimal cost, string agent = AgentTypes.Main) => new()
    {
        UsageDate = DateOnly.Parse(date), Model = model, AgentType = agent, InputTokens = 100, CacheReadTokens = 300,
        OutputTokens = 10, CostUsd = cost,
    };

    private static async Task<TokenDashboardResult> ReadAsync(HttpResponseMessage res)
    {
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<TokenDashboardResult>())!;
    }

    private const string December = "/api/token-usages/dashboard?from=2026-12-01&to=2026-12-31";

    [Fact]
    public async Task WithoutToken_Returns401()
    {
        var res = await _factory.CreateClient().GetAsync(December);
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task ApiKey_IsNotAccepted()
    {
        await _factory.AppUsers.CreateAsync(new AppUserRequest { UserId = "dev1", UserName = "dev1", IsActive = true }, "hash");
        var key = ApiKeyAuthentication.NewKey();
        await _factory.ApiKeys.CreateAsync("dev1", "laptop", ApiKeyAuthentication.Hash(key), ApiKeyAuthentication.DisplayPrefix(key), 10);
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Add(ApiKeyAuthentication.HeaderName, key);

        var res = await client.GetAsync(December);

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Theory]
    [InlineData("", "from")]
    [InlineData("?from=2026-12-01", "to")]
    [InlineData("?from=2026-12-02&to=2026-12-01", "to")]
    [InlineData("?from=2026-01-01&to=2027-01-02", "to")]  // 367 days
    public async Task InvalidRange_Returns400(string query, string field)
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var res = await client.GetAsync("/api/token-usages/dashboard" + query);

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        var errors = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        Assert.True(errors.EnumerateObject().Any(p => string.Equals(p.Name, field, StringComparison.OrdinalIgnoreCase)),
            $"expected an error on {field}: {errors}");
    }

    [Fact]
    public async Task Range_Of366Days_IsAccepted()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");
        var res = await client.GetAsync("/api/token-usages/dashboard?from=2024-01-01&to=2024-12-31");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task NonAdmin_SeesOnlyOwnUsage_UserIdIsIgnored_AndGetsNoUserSplit()
    {
        var client = await _factory.CreateClientAsAsync("dev2", "User");
        _factory.Clock.SetTaipeiNow(new DateOnly(2026, 12, 17));

        var result = await ReadAsync(await client.GetAsync(December + "&userId=dev1"));

        Assert.Equal(7m, result.Kpis.CostUsd);
        Assert.Equal(["acme/shop"], result.Breakdowns.ByProject.Select(b => b.Key));
        Assert.Null(result.Breakdowns.ByUser);
        Assert.Null(result.Series.ByUser);
    }

    [Fact]
    public async Task Admin_SeesEveryone_OrOneUser()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");
        _factory.Clock.SetTaipeiNow(new DateOnly(2026, 12, 17));

        var everyone = await ReadAsync(await client.GetAsync(December));
        Assert.Equal(3m + 2m + 0.5m + 7m, everyone.Kpis.CostUsd);
        Assert.Equal(["dev2", "dev1"], everyone.Breakdowns.ByUser!.Select(u => u.Key));

        var dev1 = await ReadAsync(await client.GetAsync(December + "&userId=dev1"));
        Assert.Equal(5.5m, dev1.Kpis.CostUsd);
        Assert.Equal(["dev1"], dev1.Breakdowns.ByUser!.Select(u => u.Key));
    }

    [Fact]
    public async Task PeriodStopsAtToday_AndTheMonthIsForecast()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");
        _factory.Clock.SetTaipeiNow(new DateOnly(2026, 12, 17));

        var result = await ReadAsync(await client.GetAsync(December));

        Assert.Equal(new DateOnly(2026, 12, 17), result.EffectiveTo);
        Assert.Equal(new DateOnly(2026, 11, 14), result.PrevFrom);
        Assert.Equal(new DateOnly(2026, 11, 30), result.PrevTo);
        Assert.Equal(4m, result.Kpis.PrevCostUsd);
        Assert.NotNull(result.Kpis.Forecast);
        Assert.Equal(4m, result.Kpis.Forecast!.LastMonthCostUsd);
        Assert.Equal(365, result.Heatmap.Count);
        Assert.Equal(new DateOnly(2026, 12, 17), result.Heatmap[^1].Date);
        Assert.Equal(17, result.DailyAvg7.Count);
        Assert.Equal(["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"], result.Breakdowns.ByModel.Select(b => b.Key));
        Assert.Equal(["main", "Explore"], result.Breakdowns.ByAgentType.Select(b => b.Key));
    }

    [Fact]
    public async Task TodayIsTheTaipeiDate_EvenBefore8amTaipei()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");
        _factory.Clock.SetUtcNow(new DateTimeOffset(2026, 12, 31, 23, 30, 0, TimeSpan.Zero));  // 2027-01-01 07:30 in Taipei

        var result = await ReadAsync(await client.GetAsync("/api/token-usages/dashboard?from=2027-01-01&to=2027-01-31"));

        Assert.Equal(new DateOnly(2027, 1, 1), result.EffectiveTo);
        Assert.Equal(new DateOnly(2026, 12, 31), result.PrevFrom);
        Assert.Equal(1m, result.Kpis.PrevCostUsd);
        Assert.Equal(new DateOnly(2027, 1, 1), result.Heatmap[^1].Date);
        Assert.Equal(1m + 3m + 2m + 0.5m + 7m, result.Kpis.Forecast!.LastMonthCostUsd);  // December
    }

    [Fact]
    public async Task OnTheLastDayOfTheMonth_TheForecastIsTheMonthSoFar()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");
        _factory.Clock.SetTaipeiNow(new DateOnly(2026, 12, 31));

        var result = await ReadAsync(await client.GetAsync(December));

        Assert.Equal(13.5m, result.Kpis.CostUsd);
        Assert.Equal(13.5m, result.Kpis.Forecast!.MonthEndCostUsd);
    }

    [Theory]
    [InlineData("")]
    [InlineData("&project=CMS-12")]
    [InlineData("&model=claude-opus-5-5")]
    [InlineData("&userId=dev2")]
    public async Task Totals_MatchTheTokenUsagePage_ForTheSameFilters(string filters)
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");
        _factory.Clock.SetTaipeiNow(new DateOnly(2026, 12, 17));
        const string range = "?from=2026-12-01&to=2026-12-17";

        var dashboard = await ReadAsync(await client.GetAsync("/api/token-usages/dashboard" + range + filters));
        var detail = (await client.GetFromJsonAsync<TokenUsageResult>("/api/token-usages" + range + filters))!;

        Assert.Equal(detail.Totals.CostUsd, dashboard.Kpis.CostUsd);
        Assert.Equal(detail.Totals.TokensIn, dashboard.Kpis.TokensIn);
        Assert.Equal(detail.Totals.OutputTokens, dashboard.Kpis.OutputTokens);
    }

    [Fact]
    public async Task Response_UsesCamelCase()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var json = await client.GetFromJsonAsync<JsonElement>(December);

        Assert.True(json.GetProperty("kpis").TryGetProperty("cacheSavingsUsd", out _));
        Assert.True(json.GetProperty("series").TryGetProperty("byAgentType", out _));
        Assert.True(json.TryGetProperty("missingPriceModels", out _));
    }
}
