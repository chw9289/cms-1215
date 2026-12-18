using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Controllers;
using CMS.API.Models;
using CMS.API.Services;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.TokenUsages;

/// <summary>PUT /api/token-usage-reports/{sessionId}: API-key-only session reports that replace the session's rows.</summary>
public class TokenUsageReportsControllerTests : IAsyncLifetime
{
    private const string Session = "0c795fd3-5c11-4dfd-9711-6a68389f48a3";
    private readonly CmsApiFactory _factory = new();
    private HttpClient _client = null!;
    private string _key = null!;
    private static readonly DateOnly Today = TokenCost.TaipeiToday(TimeProvider.System);

    public async Task InitializeAsync()
    {
        // The API's today is the tests' Today, even when a run crosses Taipei midnight (the date-window tests need it).
        _factory.Clock.SetTaipeiNow(Today);
        await AddUserAsync("dev1", active: true);
        await AddUserAsync("dev2", active: true);
        _key = await NewKeyAsync("dev1");
        _client = _factory.CreateClient();
    }

    public async Task DisposeAsync()
    {
        _client.Dispose();
        await _factory.DisposeAsync();
    }

    private Task AddUserAsync(string userId, bool active)
        => _factory.AppUsers.CreateAsync(new AppUserRequest { UserId = userId, UserName = userId, IsActive = active }, "hash");

    private async Task<string> NewKeyAsync(string userId)
    {
        var key = ApiKeyAuthentication.NewKey();
        await _factory.ApiKeys.CreateAsync(userId, "laptop", ApiKeyAuthentication.Hash(key), ApiKeyAuthentication.DisplayPrefix(key), 10);
        return key;
    }

    private static object Entry(DateOnly? date = null, string model = "claude-opus-5-5",
        long input = 1000, long write5m = 0, long write1h = 0, long read = 0, long output = 500)
        => new
        {
            usageDate = (date ?? Today).ToString("yyyy-MM-dd"), model,
            inputTokens = input, cacheWrite5mTokens = write5m, cacheWrite1hTokens = write1h,
            cacheReadTokens = read, outputTokens = output,
        };

    /// <summary>An entry that sends agentType (Entry() leaves it out, like a hook from before #28).</summary>
    private static object AgentEntry(string? agentType, string model = "claude-opus-5-5", long input = 1000, long output = 500)
        => new
        {
            usageDate = Today.ToString("yyyy-MM-dd"), model, agentType,
            inputTokens = input, cacheWrite5mTokens = 0L, cacheWrite1hTokens = 0L, cacheReadTokens = 0L, outputTokens = output,
        };

    private static object Report(params object[] usage) => new { project = "chw9289/cms-1215", usage };

    private Task<HttpResponseMessage> PutAsync(object body, string? key = null, string session = Session, string? bearer = null)
    {
        var req = new HttpRequestMessage(HttpMethod.Put, $"/api/token-usage-reports/{session}") { Content = JsonContent.Create(body) };
        if ((key ?? _key) is { Length: > 0 } k) req.Headers.Add(ApiKeyAuthentication.HeaderName, k);
        if (bearer is not null) req.Headers.Authorization = new("Bearer", bearer);
        return _client.SendAsync(req);
    }

    private static async Task<Dictionary<string, string[]>> ErrorsAsync(HttpResponseMessage res)
    {
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        var json = await res.Content.ReadFromJsonAsync<JsonElement>();
        return json.GetProperty("errors").Deserialize<Dictionary<string, string[]>>()!;
    }

    // ---------- authentication ----------

    [Fact]
    public async Task Put_WithValidKey_Returns204_StoresRowsForKeyOwner_AndTouchesKey()
    {
        var res = await PutAsync(Report(Entry()));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var stored = Assert.Single(_factory.TokenUsage.Stored);
        Assert.Equal("dev1", stored.UserId);
        Assert.Equal(Session, stored.SessionId);
        Assert.Equal("chw9289/cms-1215", stored.Project);
        Assert.NotNull(Assert.Single(_factory.ApiKeys.Rows).LastUsedAt);
    }

    [Fact]
    public async Task Put_IgnoresAnyUserIdInTheBody()
    {
        var res = await PutAsync(new { userId = "dev2", project = "p", usage = new[] { Entry() } });

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Equal("dev1", Assert.Single(_factory.TokenUsage.Stored).UserId);
    }

    [Fact]
    public async Task Put_WithoutKey_Returns401()
    {
        // The default factory signs every request in as Admin through the default scheme: the endpoint must ignore it.
        var res = await PutAsync(Report(Entry()), key: "");

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        Assert.Empty(_factory.TokenUsage.Stored);
    }

    [Fact]
    public async Task Put_WithUnknownKey_Returns401()
    {
        var res = await PutAsync(Report(Entry()), key: ApiKeyAuthentication.NewKey());
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Put_WithRevokedKey_Returns401()
    {
        await _factory.ApiKeys.RevokeAsync("dev1", _factory.ApiKeys.Rows.Single().Pkid);

        var res = await PutAsync(Report(Entry()));

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        Assert.Empty(_factory.TokenUsage.Stored);
    }

    [Fact]
    public async Task Put_WhenKeyOwnerIsInactive_Returns401()
    {
        var key = await NewKeyAsync("jenny");  // seeded inactive

        var res = await PutAsync(Report(Entry()), key: key);

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Put_WithJwtButNoKey_Returns401()
    {
        await using var factory = new CmsApiFactory { UseRealJwt = true };
        var client = await factory.CreateClientAsAsync("dev9", "User");

        var res = await client.PutAsJsonAsync($"/api/token-usage-reports/{Session}", Report(Entry()));

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Key_IsNotAcceptedByOtherEndpoints()
    {
        await using var factory = new CmsApiFactory { UseRealJwt = true };
        await factory.AddUserAsync("dev9", "User");
        var key = ApiKeyAuthentication.NewKey();
        await factory.ApiKeys.CreateAsync("dev9", "laptop", ApiKeyAuthentication.Hash(key), ApiKeyAuthentication.DisplayPrefix(key), 10);
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(ApiKeyAuthentication.HeaderName, key);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/api-keys")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await client.GetAsync($"/api/token-usages?from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}")).StatusCode);
    }

    // ---------- replace semantics ----------

    [Fact]
    public async Task Put_SameReportTwice_StoresOneSetOfRows()
    {
        var report = Report(Entry(), Entry(model: "claude-haiku-5-5"));
        Assert.Equal(HttpStatusCode.NoContent, (await PutAsync(report)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await PutAsync(report)).StatusCode);

        Assert.Equal(2, _factory.TokenUsage.Stored.Count);
    }

    [Fact]
    public async Task Put_LaterReport_ReplacesRows_AndDropsEntriesNoLongerSent()
    {
        await PutAsync(Report(Entry(input: 10), Entry(model: "claude-haiku-5-5")));

        var res = await PutAsync(new { project = "other/repo", usage = new[] { Entry(input: 99) } });

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var stored = Assert.Single(_factory.TokenUsage.Stored);
        Assert.Equal(99, stored.Row.InputTokens);
        Assert.Equal("other/repo", stored.Project);
    }

    [Fact]
    public async Task Put_SessionOwnedByAnotherUser_Returns409_AndChangesNothing()
    {
        _factory.TokenUsage.Add(Session, "dev2", "p", new TokenUsageRow { UsageDate = Today, Model = "claude-opus-5-5", InputTokens = 7 });

        var res = await PutAsync(Report(Entry()));

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        var stored = Assert.Single(_factory.TokenUsage.Stored);
        Assert.Equal("dev2", stored.UserId);
        Assert.Equal(7, stored.Row.InputTokens);
    }

    [Fact]
    public async Task Put_SessionSplitAcrossTwoDates_StoresARowPerDate()
    {
        var res = await PutAsync(Report(Entry(Today.AddDays(-1)), Entry(Today)));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Equal([Today.AddDays(-1), Today], _factory.TokenUsage.Stored.Select(s => s.Row.UsageDate).Order());
    }

    // ---------- cost ----------

    [Fact]
    public async Task Put_ComputesCostFromAllFiveTokenTypes()
    {
        // opus 5.5: 4 / 5 / 8 / 0.2 / 20 USD per million
        await PutAsync(Report(Entry(input: 1_000_000, write5m: 1_000_000, write1h: 1_000_000, read: 1_000_000, output: 1_000_000)));

        Assert.Equal(37.2m, _factory.TokenUsage.Stored.Single().Row.CostUsd);
    }

    [Fact]
    public async Task Put_UsesThePriceInEffectOnTheUsageDate()
    {
        _factory.TokenUsage.Prices.Add(FakeTokenUsageRepository.Price("claude-opus-5-5", Today, 1m, 1m, 1m, 1m, 1m));

        await PutAsync(Report(Entry(Today.AddDays(-1), input: 1_000_000, output: 0), Entry(Today, input: 1_000_000, output: 0)));

        var costs = _factory.TokenUsage.Stored.OrderBy(s => s.Row.UsageDate).Select(s => s.Row.CostUsd).ToList();
        Assert.Equal([4m, 1m], costs);
    }

    [Fact]
    public async Task Put_RoundsCostToSixDecimals()
    {
        // 1 token at 0.01 USD per million = 0.00000001 → 0.000000; 75 tokens → 0.00000075 → 0.000001
        await PutAsync(Report(Entry(model: "claude-haiku-5-5", input: 0, read: 75, output: 0)));

        Assert.Equal(0.000001m, _factory.TokenUsage.Stored.Single().Row.CostUsd);
    }

    [Fact]
    public async Task Put_StoresModelAsSpelledInModelPrice()
    {
        await PutAsync(Report(Entry(model: "Claude-Opus-5-5")));

        Assert.Equal("claude-opus-5-5", _factory.TokenUsage.Stored.Single().Row.Model);
    }

    // ---------- validation ----------

    [Theory]
    [InlineData("has space")]
    [InlineData("a.b")]
    public async Task Put_InvalidSessionId_Returns400(string session)
    {
        var errors = await ErrorsAsync(await PutAsync(Report(Entry()), session: Uri.EscapeDataString(session)));
        Assert.Contains("sessionId", errors.Keys);
    }

    [Fact]
    public async Task Put_SessionIdOver64Chars_Returns400()
    {
        var errors = await ErrorsAsync(await PutAsync(Report(Entry()), session: new string('a', 65)));
        Assert.Contains("sessionId", errors.Keys);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("  ")]
    public async Task Put_MissingProject_Returns400(string? project)
    {
        var errors = await ErrorsAsync(await PutAsync(new { project, usage = new[] { Entry() } }));
        Assert.Equal([TokenUsageMessages.ProjectRequired], errors["project"]);
    }

    [Fact]
    public async Task Put_ProjectOver200Chars_Returns400()
    {
        var errors = await ErrorsAsync(await PutAsync(new { project = new string('p', 201), usage = new[] { Entry() } }));
        Assert.Contains("project", errors.Keys);
    }

    [Fact]
    public async Task Put_NoUsage_Returns400()
    {
        var errors = await ErrorsAsync(await PutAsync(new { project = "p", usage = Array.Empty<object>() }));
        Assert.Equal([TokenUsageMessages.UsageRequired], errors["usage"]);
    }

    [Fact]
    public async Task Put_Over100Entries_Returns400()
    {
        var usage = Enumerable.Range(0, 101).Select(i => Entry(Today.AddDays(-(i % 80)), i < 80 ? "claude-opus-5-5" : "claude-haiku-5-5")).ToArray();
        var errors = await ErrorsAsync(await PutAsync(Report(usage)));
        Assert.Equal([TokenUsageMessages.UsageTooMany], errors["usage"]);
    }

    // ---------- agent types (#28) ----------

    [Fact]
    public async Task Put_EntryWithoutAgentType_IsStoredAsMain()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await PutAsync(Report(Entry()))).StatusCode);
        Assert.Equal(AgentTypes.Main, Assert.Single(_factory.TokenUsage.Stored).Row.AgentType);
    }

    [Fact]
    public async Task Put_NullAgentType_IsStoredAsMain()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await PutAsync(Report(AgentEntry(null)))).StatusCode);
        Assert.Equal(AgentTypes.Main, Assert.Single(_factory.TokenUsage.Stored).Row.AgentType);
    }

    [Fact]
    public async Task Put_AgentType_IsStoredTrimmed()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await PutAsync(Report(AgentEntry("  Explore ")))).StatusCode);
        Assert.Equal("Explore", Assert.Single(_factory.TokenUsage.Stored).Row.AgentType);
    }

    [Fact]
    public async Task Put_SameDateAndModel_WithDifferentAgentTypes_StoresARowPerAgentType()
    {
        var res = await PutAsync(Report(Entry(), AgentEntry("Explore"), AgentEntry("general-purpose"), AgentEntry("my-custom-agent")));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Equal(["Explore", "general-purpose", "main", "my-custom-agent"],
            _factory.TokenUsage.Stored.Select(s => s.Row.AgentType).Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task Put_DuplicateDateModelAndAgentType_IgnoringCase_Returns400()
    {
        var errors = await ErrorsAsync(await PutAsync(Report(AgentEntry("Explore"), AgentEntry("explore"))));
        Assert.Equal([TokenUsageMessages.DuplicateEntry], errors["usage[1].model"]);
        Assert.Empty(_factory.TokenUsage.Stored);
    }

    [Fact]
    public async Task Put_MissingAgentTypeAndMain_AreTheSameAgentType_Returns400()
    {
        var errors = await ErrorsAsync(await PutAsync(Report(Entry(), AgentEntry("main"))));
        Assert.Equal([TokenUsageMessages.DuplicateEntry], errors["usage[1].model"]);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Put_BlankAgentType_Returns400(string agentType)
    {
        var errors = await ErrorsAsync(await PutAsync(Report(AgentEntry(agentType))));
        Assert.Equal([TokenUsageMessages.AgentTypeBlank], errors["usage[0].agentType"]);
    }

    [Fact]
    public async Task Put_AgentTypeOver100Chars_Returns400_But100IsAccepted()
    {
        var errors = await ErrorsAsync(await PutAsync(Report(AgentEntry(new string('a', 101)))));
        Assert.Equal([TokenUsageMessages.AgentTypeTooLong], errors["usage[0].agentType"]);

        Assert.Equal(HttpStatusCode.NoContent, (await PutAsync(Report(AgentEntry(new string('a', 100))))).StatusCode);
    }

    [Fact]
    public async Task Put_ReplacesRowsStoredBeforeAgentTypes()
    {
        // As left by a report from before #28: everything under main.
        _factory.TokenUsage.Add(Session, "dev1", "chw9289/cms-1215",
            new TokenUsageRow { UsageDate = Today, Model = "claude-opus-5-5", InputTokens = 1500, OutputTokens = 900, CostUsd = 1m });

        var res = await PutAsync(Report(AgentEntry("main", input: 1000), AgentEntry("Explore", input: 500)));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Equal(["Explore 500", "main 1000"],
            _factory.TokenUsage.Stored.Select(s => $"{s.Row.AgentType} {s.Row.InputTokens}").Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task Put_AgentTypeDoesNotAffectCost()
    {
        await PutAsync(Report(Entry(), AgentEntry("Explore")));

        var costs = _factory.TokenUsage.Stored.Select(s => s.Row.CostUsd).Distinct();
        Assert.Single(costs);
    }

    [Fact]
    public async Task Put_DuplicateDateAndModel_Returns400()
    {
        var errors = await ErrorsAsync(await PutAsync(Report(Entry(), Entry(model: "CLAUDE-OPUS-5-5"))));
        Assert.Equal([TokenUsageMessages.DuplicateEntry], errors["usage[1].model"]);
        Assert.Empty(_factory.TokenUsage.Stored);
    }

    [Fact]
    public async Task Put_NegativeTokens_Returns400()
    {
        var errors = await ErrorsAsync(await PutAsync(Report(Entry(read: -1))));
        Assert.Equal([TokenUsageMessages.NegativeTokens], errors["usage[0].tokens"]);
    }

    [Fact]
    public async Task Put_NullEntry_Returns400AndStoresNothing()
    {
        var errors = await ErrorsAsync(await PutAsync(Report(Entry(), null!)));
        Assert.Equal([TokenUsageMessages.UsageEntryRequired], errors["usage[1]"]);
        Assert.Empty(_factory.TokenUsage.Stored);
    }

    [Fact]
    public async Task Put_TokensAtTheMaximumAreAccepted()
    {
        var max = TokenUsageReportsController.MaxTokens;
        var res = await PutAsync(Report(Entry(input: max, write5m: max, write1h: max, read: max, output: max)));
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
    }

    [Theory]
    [InlineData("input")]
    [InlineData("write5m")]
    [InlineData("write1h")]
    [InlineData("read")]
    [InlineData("output")]
    public async Task Put_AnyTokenCountOverTheMaximum_Returns400AndStoresNothing(string field)
    {
        var over = TokenUsageReportsController.MaxTokens + 1;
        var entry = field switch
        {
            "input" => Entry(input: over),
            "write5m" => Entry(write5m: over),
            "write1h" => Entry(write1h: over),
            "read" => Entry(read: over),
            _ => Entry(output: over),
        };

        var errors = await ErrorsAsync(await PutAsync(Report(entry)));

        Assert.Equal([TokenUsageMessages.TooManyTokens], errors["usage[0].tokens"]);
        Assert.Empty(_factory.TokenUsage.Stored);
    }

    /// <summary>The bug the maximum closes: two huge entries used to be stored, and every later Token usage query
    /// covering them overflowed while adding them up (500 for Admins until the rows were removed).</summary>
    [Fact]
    public async Task Put_HugeCountsAreRefused_SoTheTokenUsagePageKeepsWorking()
    {
        var huge = 4_900_000_000_000_000_000L;
        var res = await PutAsync(Report(Entry(Today, read: huge), Entry(Today.AddDays(-1), read: huge)));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);

        var page = await _client.GetAsync($"/api/token-usages?from={Today.AddDays(-7):yyyy-MM-dd}&to={Today:yyyy-MM-dd}");
        Assert.Equal(HttpStatusCode.OK, page.StatusCode);
    }

    [Fact]
    public async Task Put_AllTokensZero_Returns400()
    {
        var errors = await ErrorsAsync(await PutAsync(Report(Entry(input: 0, output: 0))));
        Assert.Equal([TokenUsageMessages.AllZero], errors["usage[0].tokens"]);
    }

    [Fact]
    public async Task Put_MissingUsageDate_Returns400()
    {
        var errors = await ErrorsAsync(await PutAsync(Report(new { model = "claude-opus-5-5", inputTokens = 1 })));
        Assert.Equal([TokenUsageMessages.UsageDateRequired], errors["usage[0].usageDate"]);
    }

    [Fact]
    public async Task Put_TomorrowIsAccepted_ButTheDayAfterIsNot()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await PutAsync(Report(Entry(Today.AddDays(1))))).StatusCode);

        var errors = await ErrorsAsync(await PutAsync(Report(Entry(Today.AddDays(2)))));
        Assert.Contains("usage[0].usageDate", errors.Keys);
    }

    [Fact]
    public async Task Put_90DaysAgoIsAccepted_But91IsNot()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await PutAsync(Report(Entry(Today.AddDays(-90))))).StatusCode);

        var errors = await ErrorsAsync(await PutAsync(Report(Entry(Today.AddDays(-91)))));
        Assert.Contains("usage[0].usageDate", errors.Keys);
    }

    [Fact]
    public async Task Put_MissingModel_Returns400()
    {
        var errors = await ErrorsAsync(await PutAsync(Report(new { usageDate = Today.ToString("yyyy-MM-dd"), inputTokens = 1 })));
        Assert.Equal([TokenUsageMessages.ModelRequired], errors["usage[0].model"]);
    }

    [Fact]
    public async Task Put_ModelWithoutPrice_Returns400_AndStoresNothing()
    {
        var errors = await ErrorsAsync(await PutAsync(Report(Entry(), Entry(model: "claude-unknown-9"))));

        Assert.Equal([TokenUsageMessages.NoPrice("claude-unknown-9", Today)], errors["usage[1].model"]);
        Assert.Empty(_factory.TokenUsage.Stored);
    }

    [Fact]
    public async Task Put_ModelPricedOnlyFromALaterDate_Returns400()
    {
        _factory.TokenUsage.Prices.Add(FakeTokenUsageRepository.Price("claude-new-1", Today, 1m, 1m, 1m, 1m, 1m));

        var errors = await ErrorsAsync(await PutAsync(Report(Entry(Today.AddDays(-1), "claude-new-1"))));

        Assert.Contains("usage[0].model", errors.Keys);
    }
}
