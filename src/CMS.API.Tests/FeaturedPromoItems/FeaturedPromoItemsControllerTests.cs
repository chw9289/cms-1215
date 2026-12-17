using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.FeaturedPromoItems;

/// <summary>Endpoint tests for /api/featured-promo-items and its lookups. Each test gets a fresh factory.
/// Seed (pkid: date / center / slot / promotion), week Mon 2026-03-16 … Sun 2026-03-22:
///   1: 03-16 / 1 / 1 / 1    2: 03-16 / 1 / 2 / 2    3: 03-16 / 1 / 3 / 3    4: 03-17 / 1 / 1 / 3
///   5: 03-22 / 1 / 2 / 2 (Sunday)    6: 03-15 / 1 / 1 / 1 (previous week)    7: 03-23 / 1 / 1 / 1 (next week)
///   8: 03-16 / 2 / 1 / 4 (other center)
/// Promotions 1–5 and training centers 1–5 exist; anything else is an unknown FK.</summary>
public class FeaturedPromoItemsControllerTests : IDisposable
{
    private const string Url = "/api/featured-promo-items";
    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public FeaturedPromoItemsControllerTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private static FeaturedPromoItemRequest Request(
        int pkid = 0, string? date = "2026-03-18", short? center = 1, byte? slot = 1, int? promotion = 4,
        string topic = "教你把AI變成實戰力", string description = "用GitHub Copilot快速提升效率")
        => new()
        {
            Pkid = pkid, ScheduleOn = date is null ? null : DateOnly.Parse(date), TrainingCenterPkid = center,
            Slot = slot, PromotionPkid = promotion, Topic = topic, Description = description,
        };

    private async Task<List<FeaturedPromoItem>> Query(short? center, string weekOf)
    {
        var res = await _client.PostAsJsonAsync($"{Url}/query",
            new FeaturedPromoItemQuery { TrainingCenterPkid = center, WeekOf = DateOnly.Parse(weekOf) });
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<List<FeaturedPromoItem>>())!;
    }

    private async Task<List<int>> QueryPkids(short? center, string weekOf)
        => (await Query(center, weekOf)).Select(f => f.Pkid).ToList();

    private async Task<FeaturedPromoItem> Get(int pkid)
        => (await _client.GetFromJsonAsync<FeaturedPromoItem>($"{Url}/{pkid}"))!;

    // ---------- Query: one-week ScheduleOn filter ----------

    [Theory]
    [InlineData("2026-03-16")] // Monday
    [InlineData("2026-03-18")] // mid-week
    [InlineData("2026-03-22")] // Sunday belongs to the week that started the previous Monday
    public async Task Query_AnyDayOfTheWeek_ReturnsMondayThroughSunday(string weekOf)
        => Assert.Equal([1, 2, 3, 4, 5], await QueryPkids(1, weekOf));

    [Fact]
    public async Task Query_ExcludesTheNeighbouringWeeks()
    {
        Assert.Equal([6], await QueryPkids(1, "2026-03-15")); // week of Mon 03-09
        Assert.Equal([7], await QueryPkids(1, "2026-03-23")); // week of Mon 03-23
        Assert.Empty(await QueryPkids(1, "2026-04-01"));
    }

    [Fact]
    public async Task Query_ReturnsOrderedByDateThenSlot_WithPromoCodeLookedUp()
    {
        var rows = await Query(1, "2026-03-16");

        Assert.Equal(
            [("2026-03-16", 1), ("2026-03-16", 2), ("2026-03-16", 3), ("2026-03-17", 1), ("2026-03-22", 2)],
            rows.Select(f => (f.ScheduleOn.ToString("yyyy-MM-dd"), (int)f.Slot)));
        Assert.Equal(["20251204_SkillTrainAI", "251211_GoogleAI", "20251215_n8n", "20251215_n8n", "251211_GoogleAI"],
            rows.Select(f => f.PromoCode));
        Assert.All(rows, f => Assert.Equal(1, f.TrainingCenterPkid));
    }

    // ---------- Query: TrainingCenter filter ----------

    [Fact]
    public async Task Query_ByTrainingCenter_ReturnsOnlyThatCenter()
    {
        Assert.Equal([8], await QueryPkids(2, "2026-03-16"));
        Assert.Empty(await QueryPkids(3, "2026-03-16"));
    }

    [Fact]
    public async Task Query_WithoutTrainingCenter_ReturnsEveryCenter_OrderedByDateCenterSlot()
        => Assert.Equal([1, 2, 3, 8, 4, 5], await QueryPkids(null, "2026-03-20"));

    [Fact]
    public async Task Query_WithoutWeekOf_Returns400()
    {
        var res = await _client.PostAsJsonAsync($"{Url}/query", new { trainingCenterPkid = 1 });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    // ---------- View ----------

    [Fact]
    public async Task GetById_Existing_ReturnsItem()
    {
        var f = await Get(8);

        Assert.Equal(new DateOnly(2026, 3, 16), f.ScheduleOn);
        Assert.Equal(2, f.TrainingCenterPkid);
        Assert.Equal(1, f.Slot);
        Assert.Equal(4, f.PromotionPkid);
        Assert.Equal("240614_MSAI", f.PromoCode);
        Assert.Equal("Topic 8", f.Topic);
        Assert.Equal("Description 8", f.Description);
    }

    [Fact]
    public async Task GetById_Missing_Returns404()
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/99")).StatusCode);

    // ---------- Add ----------

    [Fact]
    public async Task Create_Valid_Returns201WithPromoCode_AndTrimsText()
    {
        var res = await _client.PostAsJsonAsync(Url, Request(slot: 3, topic: "  主題 ", description: " 說明  "));

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var created = (await res.Content.ReadFromJsonAsync<FeaturedPromoItem>())!;
        Assert.Equal(9, created.Pkid);
        Assert.Equal("/api/featured-promo-items/9", res.Headers.Location!.AbsolutePath, ignoreCase: true);
        Assert.Equal("240614_MSAI", created.PromoCode);
        Assert.Equal("主題", created.Topic);
        Assert.Equal("說明", created.Description);
        Assert.Equal(3, created.Slot);

        Assert.Contains(9, await QueryPkids(1, "2026-03-18"));
    }

    [Fact]
    public async Task Create_SameSlotOnAnotherDayOrCenter_IsAllowed()
    {
        Assert.Equal(HttpStatusCode.Created, (await _client.PostAsJsonAsync(Url, Request(date: "2026-03-18", slot: 1))).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await _client.PostAsJsonAsync(Url, Request(date: "2026-03-16", center: 3, slot: 1))).StatusCode);
    }

    [Fact]
    public async Task Create_SlotAlreadyTaken_Returns409()
    {
        var res = await _client.PostAsJsonAsync(Url, Request(date: "2026-03-16", center: 1, slot: 2));

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Contains("2026-03-16 第 2 個位置", await res.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData(99, (short)1)]  // unknown Promotion_pkid
    [InlineData(1, (short)99)]  // unknown TrainingCenter_pkid
    public async Task Create_UnknownReference_Returns400(int promotion, short center)
    {
        var res = await _client.PostAsJsonAsync(Url, Request(promotion: promotion, center: center));

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains("促銷代碼或訓練中心不存在", await res.Content.ReadAsStringAsync());
    }

    public static TheoryData<FeaturedPromoItemRequest> InvalidRequests => new()
    {
        Request(date: null),
        Request(center: null),
        Request(slot: null),
        Request(slot: 0),
        Request(slot: 4),
        Request(promotion: null),
        Request(promotion: 0),
        Request(topic: ""),
        Request(topic: "   "),
        Request(topic: new string('x', 101)),
        Request(description: ""),
        Request(description: new string('x', 301)),
    };

    [Theory]
    [MemberData(nameof(InvalidRequests))]
    public async Task Create_Invalid_Returns400(FeaturedPromoItemRequest request)
        => Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, request)).StatusCode);

    // ---------- Edit ----------

    [Fact]
    public async Task Update_Existing_Returns204AndPersists()
    {
        var res = await _client.PutAsJsonAsync(Url,
            Request(pkid: 2, date: "2026-03-16", slot: 2, promotion: 5, topic: " 新主題 ", description: "新說明"));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var f = await Get(2);
        Assert.Equal(5, f.PromotionPkid);
        Assert.Equal("Promo%50", f.PromoCode);
        Assert.Equal("新主題", f.Topic);
        Assert.Equal("新說明", f.Description);
        Assert.Equal(2, f.Slot);
    }

    [Fact]
    public async Task Update_IntoAnotherItemsSlot_Returns409()
        => Assert.Equal(HttpStatusCode.Conflict,
            (await _client.PutAsJsonAsync(Url, Request(pkid: 2, date: "2026-03-16", slot: 1))).StatusCode);

    [Fact]
    public async Task Update_UnknownPromotion_Returns400()
        => Assert.Equal(HttpStatusCode.BadRequest,
            (await _client.PutAsJsonAsync(Url, Request(pkid: 2, date: "2026-03-16", slot: 2, promotion: 99))).StatusCode);

    [Fact]
    public async Task Update_Missing_Returns404()
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(Url, Request(pkid: 99))).StatusCode);

    [Theory]
    [MemberData(nameof(InvalidRequests))]
    public async Task Update_Invalid_Returns400(FeaturedPromoItemRequest request)
    {
        request.Pkid = 2;
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync(Url, request)).StatusCode);
    }

    // ---------- Move slot (+ / −) ----------

    [Fact]
    public async Task MoveDown_SwapsWithTheItemBelow()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.PostAsync($"{Url}/1/move-down", null)).StatusCode);

        Assert.Equal(2, (await Get(1)).Slot);
        Assert.Equal(1, (await Get(2)).Slot);
        Assert.Equal([2, 1, 3, 4, 5], await QueryPkids(1, "2026-03-16"));
    }

    [Fact]
    public async Task MoveUp_SwapsWithTheItemAbove()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.PostAsync($"{Url}/3/move-up", null)).StatusCode);

        Assert.Equal(2, (await Get(3)).Slot);
        Assert.Equal(3, (await Get(2)).Slot);
    }

    [Fact]
    public async Task Move_IntoAnEmptySlot_MovesOnlyThatItem()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.PostAsync($"{Url}/4/move-down", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await _client.PostAsync($"{Url}/5/move-up", null)).StatusCode);

        Assert.Equal(2, (await Get(4)).Slot);
        Assert.Equal(1, (await Get(5)).Slot);
        Assert.Equal(1, (await Get(7)).Slot); // other days untouched
        Assert.Equal(1, (await Get(8)).Slot); // other centers untouched
    }

    [Theory]
    [InlineData(1, "move-up")]    // already slot 1
    [InlineData(3, "move-down")]  // already slot 3
    public async Task Move_PastTheEnds_Returns400AndChangesNothing(int pkid, string action)
    {
        var before = (await Get(pkid)).Slot;

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsync($"{Url}/{pkid}/{action}", null)).StatusCode);
        Assert.Equal(before, (await Get(pkid)).Slot);
    }

    [Theory]
    [InlineData("move-up")]
    [InlineData("move-down")]
    public async Task Move_Missing_Returns404(string action)
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.PostAsync($"{Url}/99/{action}", null)).StatusCode);

    // ---------- Delete ----------

    [Fact]
    public async Task Delete_Existing_Returns204ThenGone()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/3")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/3")).StatusCode);
        Assert.Equal([1, 2, 4, 5], await QueryPkids(1, "2026-03-16"));
    }

    [Fact]
    public async Task Delete_Missing_Returns404()
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/99")).StatusCode);

    [Fact]
    public async Task Delete_FreesTheSlotForANewItem()
    {
        await _client.DeleteAsync($"{Url}/2");
        var res = await _client.PostAsJsonAsync(Url, Request(date: "2026-03-16", slot: 2));
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
    }

    // ---------- Lookups ----------

    [Fact]
    public async Task TrainingCenterLookup_OrderedByDisplayOrder()
    {
        var items = (await _client.GetFromJsonAsync<List<TrainingCenterLookup>>("/api/lookups/training-centers"))!;

        Assert.Equal(["台北", "新竹", "台中", "高雄", "線上研討會"], items.Select(c => c.Name));
        Assert.Equal([1, 2, 3, 4, 5], items.Select(c => (int)c.Pkid));
    }

    [Fact]
    public async Task PromotionLookup_WithoutKeyword_ReturnsAll_NewestCodeFirst()
    {
        var items = (await _client.GetFromJsonAsync<List<PromotionLookup>>("/api/lookups/promotions"))!;

        Assert.Equal(["Promo%50", "251211_GoogleAI", "240614_MSAI", "20251215_n8n", "20251204_SkillTrainAI"],
            items.Select(p => p.PromoCode));
    }

    [Theory]
    [InlineData("googleai", new[] { 2 })]             // case-insensitive
    [InlineData("2025", new[] { 3, 1 })]              // contains, newest first
    [InlineData("  n8n ", new[] { 3 })]               // trimmed
    [InlineData("_", new[] { 2, 4, 3, 1 })]           // '_' is literal, not a LIKE wildcard
    [InlineData("%", new[] { 5 })]                    // '%' is literal
    [InlineData("zzz", new int[0])]
    public async Task PromotionLookup_ByKeyword_MatchesPromoCode(string keyword, int[] expected)
    {
        var items = (await _client.GetFromJsonAsync<List<PromotionLookup>>(
            $"/api/lookups/promotions?keyword={Uri.EscapeDataString(keyword)}"))!;

        Assert.Equal(expected, items.Select(p => p.Pkid));
    }

    [Fact]
    public async Task PromotionLookup_ReturnsTopicAndDescription_ForPrefill()
    {
        var item = Assert.Single((await _client.GetFromJsonAsync<List<PromotionLookup>>(
            "/api/lookups/promotions?keyword=MSAI"))!);

        Assert.Equal(4, item.Pkid);
        Assert.Equal("教你把AI變成實戰力", item.Topic);
        Assert.StartsWith("用GitHub Copilot", item.Description);
    }

    [Theory]
    [InlineData(2, 2)]
    [InlineData(0, 1)]    // clamped up to 1
    [InlineData(500, 5)]  // clamped to 100 → all 5
    public async Task PromotionLookup_Take_LimitsResults(int take, int expected)
    {
        var items = (await _client.GetFromJsonAsync<List<PromotionLookup>>($"/api/lookups/promotions?take={take}"))!;
        Assert.Equal(expected, items.Count);
    }
}
