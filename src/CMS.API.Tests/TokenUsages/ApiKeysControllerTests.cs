using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using CMS.API.Services;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.TokenUsages;

/// <summary>/api/api-keys: the signed-in user's own API keys (TestAuthHandler signs in as test-user).</summary>
public class ApiKeysControllerTests : IDisposable
{
    private const string Url = "/api/api-keys";
    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public ApiKeysControllerTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private async Task<ApiKeyCreated> CreateAsync(string name = "work laptop")
    {
        var res = await _client.PostAsJsonAsync(Url, new { name });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<ApiKeyCreated>())!;
    }

    [Fact]
    public async Task Create_Returns201_WithFullKeyOnce_AndStoresOnlyItsHash()
    {
        var created = await CreateAsync();

        Assert.StartsWith("cms_", created.Key);
        Assert.Equal(47, created.Key.Length);  // "cms_" + 43 base64url chars for 32 bytes
        Assert.Equal(created.Key[..12], created.KeyPrefix);
        Assert.Equal("work laptop", created.Name);
        Assert.Null(created.RevokedAt);

        var row = Assert.Single(_factory.ApiKeys.Rows);
        Assert.Equal(TestAuthHandler.UserId, row.UserId);
        Assert.Equal(ApiKeyAuthentication.Hash(created.Key), row.KeyHash);
        Assert.Equal(64, row.KeyHash.Length);
        Assert.NotEqual(created.Key, row.KeyHash);
    }

    [Fact]
    public async Task Create_GivesDifferentKeysEachTime()
    {
        var a = await CreateAsync("a");
        var b = await CreateAsync("b");
        Assert.NotEqual(a.Key, b.Key);
    }

    [Fact]
    public async Task List_NeverReturnsTheKeyOrHash()
    {
        var created = await CreateAsync();

        var json = await _client.GetStringAsync(Url);

        Assert.DoesNotContain(created.Key, json);
        Assert.DoesNotContain(ApiKeyAuthentication.Hash(created.Key), json);
        Assert.DoesNotContain("\"key\"", json);
        var keys = JsonSerializer.Deserialize<List<ApiKey>>(json, JsonSerializerOptions.Web)!;
        Assert.Equal(created.KeyPrefix, Assert.Single(keys).KeyPrefix);
    }

    [Fact]
    public async Task List_ShowsOnlyTheCallersKeys_NewestFirst()
    {
        await _factory.ApiKeys.CreateAsync("someone-else", "theirs", "h0", "cms_x", 10);
        await CreateAsync("first");
        await CreateAsync("second");

        var keys = await _client.GetFromJsonAsync<List<ApiKey>>(Url);

        Assert.Equal(["second", "first"], keys!.Select(k => k.Name));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Create_WithoutName_Returns400(string name)
    {
        var res = await _client.PostAsJsonAsync(Url, new { name });

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Empty(_factory.ApiKeys.Rows);
    }

    [Fact]
    public async Task Create_NameOver100Chars_Returns400()
    {
        var res = await _client.PostAsJsonAsync(Url, new { name = new string('n', 101) });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Create_11thActiveKey_Returns400_ButRevokedKeysDontCount()
    {
        for (var i = 0; i < 10; i++) await CreateAsync($"k{i}");

        var res = await _client.PostAsJsonAsync(Url, new { name = "k10" });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        var errors = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        Assert.Equal(ApiKeyMessages.TooManyKeys, errors.GetProperty("name")[0].GetString());

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/{_factory.ApiKeys.Rows[0].Pkid}")).StatusCode);
        await CreateAsync("k10");
    }

    [Fact]
    public async Task Revoke_SetsRevokedAt_KeepsTheRow_AndIsIdempotent()
    {
        var created = await CreateAsync();

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/{created.Pkid}")).StatusCode);
        var revokedAt = Assert.Single(_factory.ApiKeys.Rows).RevokedAt;
        Assert.NotNull(revokedAt);

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/{created.Pkid}")).StatusCode);
        Assert.Equal(revokedAt, Assert.Single(_factory.ApiKeys.Rows).RevokedAt);
    }

    [Fact]
    public async Task Revoke_AnotherUsersKey_Returns404_AndLeavesItActive()
    {
        var theirs = await _factory.ApiKeys.CreateAsync("someone-else", "theirs", "h0", "cms_x", 10);

        var res = await _client.DeleteAsync($"{Url}/{theirs!.Pkid}");

        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
        Assert.Null(Assert.Single(_factory.ApiKeys.Rows).RevokedAt);
    }

    [Fact]
    public async Task Revoke_UnknownId_Returns404()
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/999")).StatusCode);

    [Fact]
    public async Task CreatedKey_AuthenticatesAReport_UntilRevoked()
    {
        await _factory.AppUsers.CreateAsync(new AppUserRequest { UserId = TestAuthHandler.UserId, UserName = "Test", IsActive = true }, "hash");
        var created = await CreateAsync();
        var today = TokenCost.TaipeiToday(TimeProvider.System).ToString("yyyy-MM-dd");
        var body = new { project = "p", usage = new[] { new { usageDate = today, model = "claude-opus-5-5", inputTokens = 1 } } };

        Task<HttpResponseMessage> Report()
        {
            var req = new HttpRequestMessage(HttpMethod.Put, "/api/token-usage-reports/s1") { Content = JsonContent.Create(body) };
            req.Headers.Add(ApiKeyAuthentication.HeaderName, created.Key);
            return _client.SendAsync(req);
        }

        Assert.Equal(HttpStatusCode.NoContent, (await Report()).StatusCode);
        await _client.DeleteAsync($"{Url}/{created.Pkid}");
        Assert.Equal(HttpStatusCode.Unauthorized, (await Report()).StatusCode);
    }

    [Fact]
    public async Task Endpoints_WithoutToken_Return401()
    {
        await using var factory = new CmsApiFactory { UseRealJwt = true };
        var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(Url)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync(Url, new { name = "x" })).StatusCode);
    }
}
