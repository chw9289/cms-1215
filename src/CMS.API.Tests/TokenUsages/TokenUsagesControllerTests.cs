using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.TokenUsages;

/// <summary>GET /api/token-usages (Token 使用量 page) and GET /api/lookups/models.</summary>
public class TokenUsagesControllerTests : IAsyncLifetime
{
    private static readonly DateOnly D1 = new(2026, 12, 1);
    private static readonly DateOnly D2 = new(2026, 12, 2);
    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };

    public Task InitializeAsync()
    {
        var t = _factory.TokenUsage;
        t.Add("s1", "dev1", "chw9289/cms-1215", Row(D1, "claude-opus-5-5", 100, 1.5m), Row(D2, "claude-opus-5-5", 200, 2m));
        // A second session of dev1 on the same day, project and model is summed into the same daily row.
        t.Add("s2", "dev1", "chw9289/cms-1215", Row(D2, "claude-opus-5-5", 50, 0.25m), Row(D2, "claude-haiku-5-5", 10, 0.01m));
        t.Add("s3", "dev2", "acme/shop", Row(D1, "claude-sonnet-5-5", 7, 0.5m));
        t.Add("s4", "dev2", "acme/shop", Row(new DateOnly(2026, 11, 30), "claude-sonnet-5-5", 1, 9m));
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    private static TokenUsageRow Row(DateOnly date, string model, long input, decimal cost) => new()
    {
        UsageDate = date, Model = model, InputTokens = input, CacheWrite5mTokens = 1, CacheWrite1hTokens = 2,
        CacheReadTokens = 3, OutputTokens = 4, CostUsd = cost,
    };

    private static string Url(string extra = "") => $"/api/token-usages?from=2026-12-01&to=2026-12-31{extra}";

    private static async Task<TokenUsageResult> ReadAsync(HttpResponseMessage res)
    {
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<TokenUsageResult>())!;
    }

    [Fact]
    public async Task Admin_SeesEveryUser_InDateRange_SortedAndSummedPerDay()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var result = await ReadAsync(await client.GetAsync(Url()));

        Assert.Equal(
            ["2026-12-02 dev1 chw9289/cms-1215 claude-haiku-5-5", "2026-12-02 dev1 chw9289/cms-1215 claude-opus-5-5",
             "2026-12-01 dev1 chw9289/cms-1215 claude-opus-5-5", "2026-12-01 dev2 acme/shop claude-sonnet-5-5"],
            result.Rows.Select(r => $"{r.UsageDate:yyyy-MM-dd} {r.UserId} {r.Project} {r.Model}"));
        var opusD2 = result.Rows[1];
        Assert.Equal(250, opusD2.InputTokens);
        Assert.Equal(2.25m, opusD2.CostUsd);
        Assert.Equal(250 + 2 + 4 + 6, opusD2.TokensIn);
    }

    [Fact]
    public async Task Totals_SumEveryReturnedRow()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var result = await ReadAsync(await client.GetAsync(Url()));

        Assert.Equal(100 + 200 + 50 + 10 + 7, result.Totals.InputTokens);
        Assert.Equal(5 * 4, result.Totals.OutputTokens);
        Assert.Equal(1.5m + 2m + 0.25m + 0.01m + 0.5m, result.Totals.CostUsd);
        Assert.Equal(result.Rows.Sum(r => r.TokensIn), result.Totals.TokensIn);
    }

    [Fact]
    public async Task Response_UsesCamelCaseFieldsIncludingTokensIn()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var json = await client.GetFromJsonAsync<JsonElement>(Url());

        Assert.True(json.GetProperty("rows")[0].TryGetProperty("tokensIn", out _));
        Assert.True(json.GetProperty("totals").TryGetProperty("costUsd", out _));
    }

    [Fact]
    public async Task Admin_CanFilterByUser()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var result = await ReadAsync(await client.GetAsync(Url("&userId=dev2")));

        Assert.All(result.Rows, r => Assert.Equal("dev2", r.UserId));
        Assert.Single(result.Rows);
    }

    [Fact]
    public async Task NonAdmin_SeesOnlyOwnRows_AndUserIdIsIgnored()
    {
        var client = await _factory.CreateClientAsAsync("dev2", "User");

        var result = await ReadAsync(await client.GetAsync(Url("&userId=dev1")));

        Assert.Equal(["dev2"], result.Rows.Select(r => r.UserId).Distinct());
        Assert.Equal(0.5m, result.Totals.CostUsd);
    }

    [Fact]
    public async Task ProjectFilter_MatchesPartOfTheName_AndModelFilterIsExact()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var byProject = await ReadAsync(await client.GetAsync(Url("&project=CMS-12")));
        Assert.All(byProject.Rows, r => Assert.Equal("chw9289/cms-1215", r.Project));
        Assert.Equal(3, byProject.Rows.Count);

        var byModel = await ReadAsync(await client.GetAsync(Url("&model=claude-haiku-5-5")));
        Assert.Equal("claude-haiku-5-5", Assert.Single(byModel.Rows).Model);

        var partialModel = await ReadAsync(await client.GetAsync(Url("&model=claude-haiku")));
        Assert.Empty(partialModel.Rows);
    }

    [Theory]
    [InlineData("", "from")]
    [InlineData("?from=2026-12-01", "to")]
    [InlineData("?from=2026-12-02&to=2026-12-01", "to")]
    [InlineData("?from=2026-01-01&to=2027-01-02", "to")]  // 367 days
    public async Task InvalidRange_Returns400(string query, string field)
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var res = await client.GetAsync("/api/token-usages" + query);

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        var errors = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        // A bound query value keeps its key as bound ("To"); keys compare case-insensitively.
        Assert.True(errors.EnumerateObject().Any(p => string.Equals(p.Name, field, StringComparison.OrdinalIgnoreCase)),
            $"expected an error on {field}: {errors}");
    }

    [Fact]
    public async Task Range_Of366Days_IsAccepted()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");
        var res = await client.GetAsync("/api/token-usages?from=2024-01-01&to=2024-12-31");  // leap year: 366 days
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task WithoutToken_Returns401()
    {
        var res = await _factory.CreateClient().GetAsync(Url());
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task ModelsLookup_ListsPricedModelsByName_ForAnySignedInUser()
    {
        var client = await _factory.CreateClientAsAsync("dev2", "User");

        var models = await client.GetFromJsonAsync<List<ModelLookup>>("/api/lookups/models");

        Assert.Equal(["claude-haiku-5-5", "claude-opus-5-5", "claude-opus-5-5-fast", "claude-sonnet-5-5"], models!.Select(m => m.Model));
    }
}
