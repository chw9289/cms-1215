using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Tests.Infrastructure;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CMS.API.Tests.ErrorHandling;

/// <summary>Unhandled exceptions: 500 problem+json with no internals, and an entry in the error log file.
/// /api/publish-statuses stands in for any endpoint: its repository is swapped for one that throws.</summary>
public class GlobalExceptionHandlerTests : IDisposable
{
    private const string Url = "/api/publish-statuses";
    private const string Secret = "connection to SQLEXPRESS refused";
    private readonly CmsApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    private HttpClient ThrowingClient() => _factory.WithWebHostBuilder(b => b.ConfigureTestServices(services =>
    {
        services.RemoveAll<IPublishStatusRepository>();
        services.AddSingleton<IPublishStatusRepository>(new ThrowingPublishStatusRepository());
    })).CreateClient();

    [Fact]
    public async Task UnhandledException_Returns500ProblemDetails_WithoutInternals()
    {
        var res = await ThrowingClient().GetAsync(Url);

        Assert.Equal(HttpStatusCode.InternalServerError, res.StatusCode);
        Assert.Equal("application/problem+json", res.Content.Headers.ContentType?.MediaType);
        var body = await res.Content.ReadAsStringAsync();
        Assert.DoesNotContain(Secret, body);
        Assert.DoesNotContain("ThrowingPublishStatusRepository", body);   // no stack trace
        var problem = await res.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal(500, problem!.Status);
        Assert.Equal("An unexpected error occurred.", problem.Title);
        Assert.True(problem.Extensions.ContainsKey("traceId"));
    }

    [Fact]
    public async Task UnhandledException_IsWrittenToErrorLogFile_OnceWithRequestAndStackTrace()
    {
        var res = await ThrowingClient().PostAsJsonAsync($"{Url}/query", new PublishStatusQuery());
        Assert.Equal(HttpStatusCode.InternalServerError, res.StatusCode);

        var log = _factory.ReadErrorLog();
        Assert.Contains("[ERR]", log);
        Assert.Contains($"Unhandled exception for POST /api/publish-statuses/query by {TestAuthHandler.UserId}", log);
        Assert.Contains(Secret, log);
        Assert.Contains(nameof(ThrowingPublishStatusRepository), log);           // stack trace
        Assert.Equal(1, log.Split("Unhandled exception for").Length - 1);         // once: the middleware does not log it again
        Assert.DoesNotContain("An unhandled exception has occurred", log);
    }

    [Fact]
    public async Task SuccessfulRequest_WritesNothingToErrorLogFile()
    {
        // Starting the host can log framework warnings of its own (on a fresh Linux CI runner, ASP.NET Core
        // data protection warns while it creates its first key), so only what the request adds counts.
        var client = _factory.CreateClient();
        var beforeRequest = _factory.ReadErrorLog();

        var res = await client.GetAsync(Url);
        res.EnsureSuccessStatusCode();

        var added = _factory.ReadErrorLog()[beforeRequest.Length..];
        Assert.True(added.Length == 0, $"The request wrote to the error log:{Environment.NewLine}{added}");
    }

    [Fact]
    public async Task HandledErrors_AreNotLoggedAsErrors()
    {
        var res = await _factory.CreateClient().GetAsync($"{Url}/250");   // unknown id: 404 from the controller
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);

        Assert.DoesNotContain("[ERR]", _factory.ReadErrorLog());
    }

    private sealed class ThrowingPublishStatusRepository : IPublishStatusRepository
    {
        private static T Fail<T>() => throw new InvalidOperationException(Secret);
        public Task<IEnumerable<PublishStatus>> GetAllAsync() => Fail<Task<IEnumerable<PublishStatus>>>();
        public Task<IEnumerable<PublishStatus>> QueryAsync(PublishStatusQuery query) => Fail<Task<IEnumerable<PublishStatus>>>();
        public Task<PublishStatus?> GetByIdAsync(byte pkid) => Fail<Task<PublishStatus?>>();
        public Task<bool> ExistsAsync(byte pkid) => Fail<Task<bool>>();
        public Task CreateAsync(PublishStatusRequest request) => Fail<Task>();
        public Task<bool> UpdateAsync(PublishStatusRequest request) => Fail<Task<bool>>();
        public Task<DeleteResult> DeleteAsync(byte pkid) => Fail<Task<DeleteResult>>();
    }
}
