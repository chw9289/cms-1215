using CMS.API.Models;
using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>In-memory ILookupRepository; publish statuses, partners and course groups are read from the shared fake repositories.</summary>
public class FakeLookupRepository(FakePublishStatusRepository publishStatuses, FakePartnerRepository partners,
    FakeCourseGroupRepository courseGroups) : ILookupRepository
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

    public async Task<IEnumerable<PartnerLookup>> GetPartnersAsync()
        => (await partners.GetAllAsync())
            .Select(p => new PartnerLookup { Pkid = p.Pkid, Name = p.Name })
            .ToList();

    public async Task<IEnumerable<CourseGroupLookup>> GetCourseGroupsAsync()
        => (await courseGroups.GetAllAsync())
            .OrderBy(g => g.Description, StringComparer.Ordinal).ThenBy(g => g.Pkid)
            .Select(g => new CourseGroupLookup { Pkid = g.Pkid, Description = g.Description })
            .ToList();
}
