using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Tests.AppUsers;

/// <summary>
/// Rules on 使用者 / 角色 writes: someone must always be able to administer roles (at least one active user keeps
/// the Admin role, and the Admin role cannot be deleted), and unknown RoleIds / UserIds are a 400, not a 500.
/// Seed: Admin = admin@example.com + helen (both active); User = jenny (inactive); Editor = nobody.
/// </summary>
public class RoleAdministrationRulesTests : IDisposable
{
    private const int AdminPkid = 1, HelenPkid = 2, JennyPkid = 3;
    private const int AdminRolePkid = 1, EditorRolePkid = 3;

    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public RoleAdministrationRulesTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private Task<HttpResponseMessage> PutUserAsync(int pkid, string userId, bool isActive, params string[] roles)
        => _client.PutAsJsonAsync("/api/app-users", new { pkid, userId, userName = userId, isActive, roleIds = roles });

    private Task<HttpResponseMessage> PutRoleAsync(int pkid, string roleId, params string[] userIds)
        => _client.PutAsJsonAsync("/api/app-roles", new { pkid, roleId, roleName = roleId, permissionLevel = 1, userIds });

    private async Task<string> MessageAsync(HttpResponseMessage res)
        => (await res.Content.ReadFromJsonAsync<Dictionary<string, string>>())!["message"];

    // ---------- the last active Admin (使用者) ----------

    [Fact]
    public async Task AnotherAdminRemains_AnAdminMayBeDemoted()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await PutUserAsync(HelenPkid, "helen", true, "Editor")).StatusCode);
    }

    [Theory]
    [InlineData(true, new[] { "Editor" })]          // removes their Admin role
    [InlineData(false, new[] { "Admin" })]          // deactivates themselves
    [InlineData(true, new string[0])]               // removes every role
    public async Task TheLastActiveAdmin_CannotLoseAdmin_409(bool isActive, string[] roles)
    {
        await PutUserAsync(HelenPkid, "helen", true, "Editor");

        var res = await PutUserAsync(AdminPkid, "admin@example.com", isActive, roles);

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(AppUserMessages.LastAdmin, await MessageAsync(res));
        Assert.Equal(["Admin"], (await _factory.AppUsers.GetByIdAsync(AdminPkid))!.RoleIds);
    }

    [Fact]
    public async Task TwoAdminsDemotingEachOtherAtOnce_OneIsRefused()
    {
        var results = await Task.WhenAll(
            PutUserAsync(AdminPkid, "admin@example.com", true, "Editor"),
            PutUserAsync(HelenPkid, "helen", true, "Editor"));

        Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.Conflict], results.Select(r => r.StatusCode).Order());
        var admins = 0;
        foreach (var pkid in new[] { AdminPkid, HelenPkid })
            if ((await _factory.AppUsers.GetByIdAsync(pkid))!.RoleIds.Contains("Admin")) admins++;
        Assert.Equal(1, admins);
    }

    [Theory]
    [InlineData("PUT")]
    [InlineData("DELETE")]
    public async Task AdminLockNotGranted_409Busy_NothingSaved(string method)
    {
        _factory.AppUsers.BusyOnNextWrite = true; // sp_getapplock timed out / was a deadlock victim

        var res = method == "PUT"
            ? await PutUserAsync(JennyPkid, "jenny", true, "User")
            : await _client.DeleteAsync($"/api/app-users/{JennyPkid}");

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(AppUserMessages.Busy, await MessageAsync(res));
        Assert.False((await _factory.AppUsers.GetByIdAsync(JennyPkid))!.IsActive);
    }

    [Fact]
    public async Task TheLastActiveAdmin_MayStillBeRenamed()
    {
        await PutUserAsync(HelenPkid, "helen", true, "Editor");

        Assert.Equal(HttpStatusCode.NoContent, (await PutUserAsync(AdminPkid, "admin@example.com", true, "Admin", "Editor")).StatusCode);
    }

    [Fact]
    public async Task TheLastActiveAdmin_CannotBeDeleted_409()
    {
        await _client.DeleteAsync($"/api/app-users/{HelenPkid}");

        var res = await _client.DeleteAsync($"/api/app-users/{AdminPkid}");

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.NotNull(await _factory.AppUsers.GetByIdAsync(AdminPkid));
    }

    [Fact]
    public async Task AnInactiveAdmin_DoesNotCountAsTheOneWhoRemains()
    {
        await PutUserAsync(HelenPkid, "helen", false, "Admin"); // helen keeps Admin but is inactive

        Assert.Equal(HttpStatusCode.Conflict, (await PutUserAsync(AdminPkid, "admin@example.com", true, "Editor")).StatusCode);
    }

    [Fact]
    public async Task UsersWhoAreNotAdmins_AreUnaffected()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"/api/app-users/{JennyPkid}")).StatusCode);
    }

    // ---------- the Admin role (角色) ----------

    [Fact]
    public async Task AdminRole_WithNoActiveUserLeft_409()
    {
        var res = await PutRoleAsync(AdminRolePkid, "Admin", "jenny"); // jenny is inactive

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(AppUserMessages.LastAdmin, await MessageAsync(res));
    }

    [Fact]
    public async Task AdminRole_KeepingOneActiveUser_IsSaved()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await PutRoleAsync(AdminRolePkid, "Admin", "helen")).StatusCode);
    }

    [Fact]
    public async Task AdminRole_CannotBeDeleted_409()
    {
        var res = await _client.DeleteAsync($"/api/app-roles/{AdminRolePkid}");

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(AppUserMessages.AdminRoleUndeletable, await MessageAsync(res));
    }

    [Fact]
    public async Task OtherRoles_MayBeEmptiedAndDeleted()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await PutRoleAsync(EditorRolePkid, "Editor")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"/api/app-roles/{EditorRolePkid}")).StatusCode);
    }

    // ---------- unknown ids: 400, not a database error ----------

    [Fact]
    public async Task UserWithUnknownRole_400_OnCreateAndUpdate()
    {
        var create = await _client.PostAsJsonAsync("/api/app-users",
            new { userId = "bob", userName = "Bob", isActive = true, roleIds = new[] { "Editor", "Typo" } });
        var update = await PutUserAsync(JennyPkid, "jenny", false, "User", "Typo");

        foreach (var res in new[] { create, update })
        {
            Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
            var problem = await res.Content.ReadFromJsonAsync<ValidationProblemDetails>();
            Assert.Equal(AppUserMessages.UnknownRoles(["Typo"]), problem!.Errors["RoleIds"].Single());
        }
        Assert.False(await _factory.AppUsers.UserIdExistsAsync("bob"));
    }

    [Fact]
    public async Task RoleWithUnknownUser_400_OnCreateAndUpdate()
    {
        var create = await _client.PostAsJsonAsync("/api/app-roles",
            new { roleId = "Viewer", roleName = "Viewer", permissionLevel = 100, userIds = new[] { "ghost" } });
        var update = await PutRoleAsync(EditorRolePkid, "Editor", "helen", "ghost");

        foreach (var res in new[] { create, update })
        {
            Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
            var problem = await res.Content.ReadFromJsonAsync<ValidationProblemDetails>();
            Assert.Equal(AppUserMessages.UnknownUsers(["ghost"]), problem!.Errors["UserIds"].Single());
        }
        Assert.False(await _factory.AppRoles.RoleIdExistsAsync("Viewer"));
    }

    /// <summary>Another Admin deletes a role after the ids were checked: the AppUserRole FK fails, the write rolls
    /// back, and the answer is the same 400 as when the role was already gone (it used to be a 500).</summary>
    [Fact]
    public async Task UserWithARoleDeletedAfterTheCheck_400_OnCreateAndUpdate()
    {
        _factory.AppUsers.BeforeNextWrite = () => _factory.AppRoles.DeleteAsync(EditorRolePkid).GetAwaiter().GetResult();
        var create = await _client.PostAsJsonAsync("/api/app-users",
            new { userId = "bob", userName = "Bob", isActive = true, roleIds = new[] { "User", "Editor" } });
        Assert.False(await _factory.AppUsers.UserIdExistsAsync("bob"));

        await _factory.AppRoles.CreateAsync(new AppRoleRequest { RoleId = "Editor", RoleName = "Editor", PermissionLevel = 50 });
        var editorAgain = (await _factory.AppRoles.GetAllAsync()).Single(r => r.RoleId == "Editor").Pkid;
        _factory.AppUsers.BeforeNextWrite = () => _factory.AppRoles.DeleteAsync(editorAgain).GetAwaiter().GetResult();
        var update = await PutUserAsync(JennyPkid, "jenny", true, "User", "Editor");
        Assert.Equal(["User"], (await _factory.AppUsers.GetByIdAsync(JennyPkid))!.RoleIds);

        foreach (var res in new[] { create, update })
        {
            Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
            var problem = await res.Content.ReadFromJsonAsync<ValidationProblemDetails>();
            Assert.Equal(AppUserMessages.UnknownRoles(["Editor"]), problem!.Errors["RoleIds"].Single());
        }
    }

    /// <summary>Another Admin deletes a user after the ids were checked: same 400 as an unknown user, nothing saved.</summary>
    [Fact]
    public async Task RoleWithAUserDeletedAfterTheCheck_400_OnCreateAndUpdate()
    {
        _factory.AppRoles.BeforeNextWrite = () => _factory.AppUsers.DeleteAsync(JennyPkid).GetAwaiter().GetResult();
        var create = await _client.PostAsJsonAsync("/api/app-roles",
            new { roleId = "Viewer", roleName = "Viewer", permissionLevel = 100, userIds = new[] { "helen", "jenny" } });
        Assert.False(await _factory.AppRoles.RoleIdExistsAsync("Viewer"));

        var bobPkid = await _factory.AppUsers.CreateAsync(
            new AppUserRequest { UserId = "bob", UserName = "Bob", IsActive = true }, "hash");
        _factory.AppRoles.BeforeNextWrite = () => _factory.AppUsers.DeleteAsync(bobPkid).GetAwaiter().GetResult();
        var update = await PutRoleAsync(EditorRolePkid, "Editor", "helen", "bob");
        Assert.Empty((await _factory.AppRoles.GetByIdAsync(EditorRolePkid))!.UserIds);

        Assert.Equal(HttpStatusCode.BadRequest, create.StatusCode);
        Assert.Equal(AppUserMessages.UnknownUsers(["jenny"]),
            (await create.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors["UserIds"].Single());
        Assert.Equal(HttpStatusCode.BadRequest, update.StatusCode);
        Assert.Equal(AppUserMessages.UnknownUsers(["bob"]),
            (await update.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors["UserIds"].Single());
    }

    [Fact]
    public async Task RoleIdsCompareIgnoringCase()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await PutUserAsync(JennyPkid, "jenny", false, "user", "EDITOR")).StatusCode);
    }

    [Fact]
    public async Task UserCreatedConcurrently_409_NotA500()
    {
        _factory.AppUsers.ThrowDuplicateOnNextCreate = true; // the row appeared between the existence check and INSERT

        var res = await _client.PostAsJsonAsync("/api/app-users",
            new { userId = "bob", userName = "Bob", isActive = true, roleIds = Array.Empty<string>() });

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(AppUserMessages.UserIdExists("bob"), await MessageAsync(res));
    }
}
