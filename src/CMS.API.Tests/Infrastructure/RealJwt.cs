using System.Net.Http.Headers;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Services;

namespace CMS.API.Tests.Infrastructure;

/// <summary>
/// Calls the API as a real signed-in user: create a user with chosen roles, log in through
/// POST /api/auth/login, and send requests with the issued bearer token, so role checks run against
/// real JWT claims. Needs a factory built with <c>UseRealJwt = true</c>.
/// </summary>
public static class RealJwt
{
    /// <summary>The password every user created or prepared by these helpers signs in with.</summary>
    public const string Password = "S3cret!pw";

    /// <summary>Adds an active user holding <paramref name="roles"/> whose password is <see cref="Password"/>.</summary>
    public static async Task AddUserAsync(this CmsApiFactory factory, string userId, params string[] roles)
    {
        EnsureRealJwt(factory);
        await factory.AppUsers.CreateAsync(
            new AppUserRequest { UserId = userId, UserName = userId, IsActive = true, RoleIds = [.. roles] },
            DefaultPasswordHasher.ComputeHash(Password));
    }

    /// <summary>Gives an existing (e.g. seeded) user the password <see cref="Password"/>, so it can log in.</summary>
    public static void UseKnownPassword(this CmsApiFactory factory, string userId)
        => factory.AppUsers.SetPasswordHash(userId, DefaultPasswordHasher.ComputeHash(Password));

    /// <summary>Logs in through the real endpoint and returns the access token; fails the test if login fails.</summary>
    public static async Task<string> LoginAsync(this HttpClient client, string userId, string password = Password)
    {
        var res = await client.PostAsJsonAsync("/api/auth/login", new { userId, password });
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<LoginResponse>())!.AccessToken;
    }

    /// <summary>
    /// Adds a user holding <paramref name="roles"/>, logs them in, and returns a client that sends their
    /// token on every request.
    /// </summary>
    public static async Task<HttpClient> CreateClientAsAsync(this CmsApiFactory factory, string userId, params string[] roles)
    {
        await factory.AddUserAsync(userId, roles);
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", await client.LoginAsync(userId));
        return client;
    }

    /// <summary>Sends a request with an optional JSON body and an optional bearer token (null sends none).</summary>
    public static Task<HttpResponseMessage> SendAsync(
        this HttpClient client, HttpMethod method, string url, string? token, object? body = null)
    {
        var req = new HttpRequestMessage(method, url);
        if (body is not null) req.Content = JsonContent.Create(body);
        if (token is not null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client.SendAsync(req);
    }

    private static void EnsureRealJwt(CmsApiFactory factory)
    {
        if (!factory.UseRealJwt)
            throw new InvalidOperationException(
                "RealJwt helpers need a CmsApiFactory built with UseRealJwt = true; otherwise TestAuthHandler signs every request in as Admin.");
    }
}
