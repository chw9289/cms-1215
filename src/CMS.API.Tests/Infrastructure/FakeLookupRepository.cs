using CMS.API.Models;
using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>In-memory ILookupRepository; publish statuses are read from the shared fake repository.</summary>
public class FakeLookupRepository(FakePublishStatusRepository publishStatuses) : ILookupRepository
{
    public Task<IEnumerable<AppUserLookup>> GetAppUsersAsync()
        => Task.FromResult<IEnumerable<AppUserLookup>>(
        [
            new() { Pkid = 1, UserId = "helen", UserName = "helen" },
            new() { Pkid = 2, UserId = "jenny", UserName = "Jenny Tsao" },
        ]);

    public async Task<IEnumerable<PublishStatusLookup>> GetPublishStatusesAsync()
        => (await publishStatuses.GetAllAsync())
            .Select(s => new PublishStatusLookup { Pkid = s.Pkid, Description = s.Description })
            .ToList();
}
