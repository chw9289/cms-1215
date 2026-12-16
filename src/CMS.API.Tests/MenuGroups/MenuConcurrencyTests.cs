using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Tests.Infrastructure;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Tests.MenuGroups;

/// <summary>
/// Another Admin's change can land between a controller's checks and its write. The database then refuses the
/// write (unique route, foreign keys); the API answers 400 / 409 with a message, never a 500.
/// </summary>
public class MenuConcurrencyTests : IDisposable
{
    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public MenuConcurrencyTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private static object Item(string route) => new
    {
        menuGroupPkid = FakeMenuRepository.CourseGroup, labelZh = "報表", labelEn = "Reports", route, icon = (string?)null, isActive = true,
    };

    private static async Task<string> MessageAsync(HttpResponseMessage res)
        => (await res.Content.ReadFromJsonAsync<Dictionary<string, string>>())!["message"];

    private static DuplicateKeyException Duplicate() => new(new InvalidOperationException("2601"));
    private static ReferenceMissingException Missing() => new(new InvalidOperationException("547"));

    [Fact]
    public async Task RouteTakenMeanwhile_OnCreate_409()
    {
        _factory.Menu.FailNextWrite = Duplicate();

        var res = await _client.PostAsJsonAsync("/api/menu-items", Item("/reports"));

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(MenuMessages.RouteExists("/reports"), await MessageAsync(res));
    }

    [Fact]
    public async Task RouteTakenMeanwhile_OnUpdate_409()
    {
        _factory.Menu.FailNextWrite = Duplicate();

        var res = await _client.PutAsJsonAsync($"/api/menu-items/{_factory.Menu.ItemPkid("/partners")}", Item("/reports"));

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task GroupDeletedMeanwhile_OnCreate_400OnTheGroup()
    {
        _factory.Menu.FailNextWrite = Missing();

        var res = await _client.PostAsJsonAsync("/api/menu-items", Item("/reports"));

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        var problem = await res.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.Equal(MenuMessages.GroupNotFound, problem!.Errors["MenuGroupPkid"].Single());
    }

    [Fact]
    public async Task ItemAddedMeanwhile_OnGroupDelete_409()
    {
        var empty = await _client.PostAsJsonAsync("/api/menu-groups", new { labelZh = "空", labelEn = "Empty", isActive = true });
        var pkid = (await empty.Content.ReadFromJsonAsync<MenuGroup>())!.Pkid;
        _factory.Menu.FailNextWrite = Missing();

        var res = await _client.DeleteAsync($"/api/menu-groups/{pkid}");

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(MenuMessages.ChangedMeanwhile, await MessageAsync(res));
    }

    [Fact]
    public async Task RoleOrItemDeletedMeanwhile_OnGrantSave_409()
    {
        _factory.Menu.FailNextWrite = Missing();

        var res = await _client.PutAsJsonAsync("/api/app-roles/3/menu-items", new[] { _factory.Menu.ItemPkid("/courses") });

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(MenuMessages.ChangedMeanwhile, await MessageAsync(res));
    }
}
