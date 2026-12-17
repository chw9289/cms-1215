using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.TokenUsages;

/// <summary>GET /api/token-usages with agentType / groupByAgent, and GET /api/lookups/agent-types (#28).</summary>
public class TokenUsagesByAgentTests : IAsyncLifetime
{
    private static readonly DateOnly D1 = new(2026, 12, 1);
    private readonly CmsApiFactory _factory = new() { UseRealJwt = true };

    public Task InitializeAsync()
    {
        var t = _factory.TokenUsage;
        t.Add("s1", "dev1", "chw9289/cms-1215",
            Row("main", "claude-opus-5-5", 100, 1m), Row("Explore", "claude-opus-5-5", 10, 0.1m),
            Row("general-purpose", "claude-opus-5-5", 20, 0.2m));
        // A second session's Explore run on the same day, project and model is summed into the same row.
        t.Add("s2", "dev1", "chw9289/cms-1215", Row("Explore", "claude-opus-5-5", 5, 0.05m));
        t.Add("s3", "dev2", "acme/shop", Row("main", "claude-sonnet-5-5", 7, 0.5m), Row("my-agent", "claude-sonnet-5-5", 3, 0.3m));
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    private static TokenUsageRow Row(string agentType, string model, long input, decimal cost) => new()
    {
        UsageDate = D1, Model = model, AgentType = agentType, InputTokens = input, OutputTokens = 1, CostUsd = cost,
    };

    private static string Url(string extra = "") => $"/api/token-usages?from=2026-12-01&to=2026-12-31{extra}";

    private static async Task<TokenUsageResult> ReadAsync(HttpResponseMessage res)
    {
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<TokenUsageResult>())!;
    }

    private static IEnumerable<string> Describe(TokenUsageResult r)
        => r.Rows.Select(x => $"{x.UserId} {x.Model} {x.AgentType ?? "-"} {x.InputTokens}");

    [Fact]
    public async Task ByDefault_RowsAreSummedOverAgentTypes_WithNullAgentType()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var result = await ReadAsync(await client.GetAsync(Url()));

        Assert.Equal(["dev1 claude-opus-5-5 - 135", "dev2 claude-sonnet-5-5 - 10"], Describe(result));
        Assert.Equal(1.35m, result.Rows[0].CostUsd);
    }

    [Fact]
    public async Task ByDefault_AgentTypeIsNullInTheJson()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var json = await client.GetFromJsonAsync<JsonElement>(Url());

        Assert.Equal(JsonValueKind.Null, json.GetProperty("rows")[0].GetProperty("agentType").ValueKind);
    }

    [Fact]
    public async Task GroupByAgent_SplitsRowsPerAgentType_MainFirst()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var result = await ReadAsync(await client.GetAsync(Url("&groupByAgent=true")));

        Assert.Equal(
            ["dev1 claude-opus-5-5 main 100", "dev1 claude-opus-5-5 Explore 15", "dev1 claude-opus-5-5 general-purpose 20",
             "dev2 claude-sonnet-5-5 main 7", "dev2 claude-sonnet-5-5 my-agent 3"],
            Describe(result));
    }

    [Fact]
    public async Task Totals_AreTheSameWithOrWithoutGroupByAgent()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var summed = await ReadAsync(await client.GetAsync(Url()));
        var split = await ReadAsync(await client.GetAsync(Url("&groupByAgent=true")));

        Assert.Equal(145, summed.Totals.InputTokens);
        Assert.Equal(summed.Totals.InputTokens, split.Totals.InputTokens);
        Assert.Equal(summed.Totals.OutputTokens, split.Totals.OutputTokens);
        Assert.Equal(summed.Totals.CostUsd, split.Totals.CostUsd);
    }

    [Theory]
    [InlineData("")]
    [InlineData("&groupByAgent=true")]
    public async Task AgentTypeFilter_IsExact_WithOrWithoutGroupByAgent(string group)
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var explore = await ReadAsync(await client.GetAsync(Url("&agentType=Explore" + group)));
        Assert.Equal(15, Assert.Single(explore.Rows).InputTokens);
        Assert.Equal(15, explore.Totals.InputTokens);

        Assert.Empty((await ReadAsync(await client.GetAsync(Url("&agentType=Expl" + group)))).Rows);
    }

    [Theory]
    [InlineData("")]
    [InlineData("&groupByAgent=true")]
    public async Task NonAdmin_SeesOnlyOwnRows_WithOrWithoutGroupByAgent(string group)
    {
        var client = await _factory.CreateClientAsAsync("dev2", "User");

        var result = await ReadAsync(await client.GetAsync(Url("&userId=dev1" + group)));

        Assert.Equal(["dev2"], result.Rows.Select(r => r.UserId).Distinct());
        Assert.Equal(0.8m, result.Totals.CostUsd);
    }

    [Fact]
    public async Task AgentTypesLookup_Admin_ListsEveryUsersTypes_MainFirst()
    {
        var client = await _factory.CreateClientAsAsync("boss", "Admin");

        var types = await client.GetFromJsonAsync<List<AgentTypeLookup>>("/api/lookups/agent-types");

        Assert.Equal(["main", "Explore", "general-purpose", "my-agent"], types!.Select(t => t.AgentType));
    }

    [Theory]
    [InlineData("dev1", new[] { "main", "Explore", "general-purpose" })]
    [InlineData("dev2", new[] { "main", "my-agent" })]
    [InlineData("dev3", new string[0])]
    public async Task AgentTypesLookup_NonAdmin_ListsOnlyOwnTypes(string userId, string[] expected)
    {
        var client = await _factory.CreateClientAsAsync(userId, "User");

        var types = await client.GetFromJsonAsync<List<AgentTypeLookup>>("/api/lookups/agent-types");

        Assert.Equal(expected, types!.Select(t => t.AgentType));
    }

    [Fact]
    public async Task AgentTypesLookup_WithoutToken_Returns401()
    {
        var res = await _factory.CreateClient().GetAsync("/api/lookups/agent-types");
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }
}
