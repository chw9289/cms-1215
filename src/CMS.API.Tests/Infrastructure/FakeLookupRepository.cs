using CMS.API.Models;
using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>In-memory ILookupRepository; app roles, publish statuses, partners, course groups and courses are read
/// from the shared fake repositories. Certifications and job categories are fixed seed data.</summary>
public class FakeLookupRepository(FakeAppRoleRepository appRoles, FakePublishStatusRepository publishStatuses, FakePartnerRepository partners,
    FakeCourseGroupRepository courseGroups, FakeCourseRepository courses) : ILookupRepository
{
    /// <summary>Seed: already ordered by partner DisplayOrder (Cisco 10, Microsoft 20), then Title.</summary>
    public static readonly IReadOnlyList<CertificationLookup> Certifications =
    [
        new() { Pkid = 3, Title = "CCNA", PartnerName = "Cisco" },
        new() { Pkid = 1, Title = "Azure Fundamentals", PartnerName = "Microsoft" },
        new() { Pkid = 2, Title = "Azure Solutions Architect", PartnerName = "Microsoft" },
    ];

    /// <summary>Seed: ordered by Description.</summary>
    public static readonly IReadOnlyList<JobCategoryLookup> JobCategories =
    [
        new() { Pkid = 2, Description = "系統管理" },
        new() { Pkid = 1, Description = "雲端工程" },
    ];

    public Task<IEnumerable<AppUserLookup>> GetAppUsersAsync()
        => Task.FromResult<IEnumerable<AppUserLookup>>(
        [
            new() { Pkid = 1, UserId = "helen", UserName = "helen" },
            new() { Pkid = 2, UserId = "jenny", UserName = "Jenny Tsao" },
        ]);

    public async Task<IEnumerable<AppRoleLookup>> GetAppRolesAsync()
        => (await appRoles.GetAllAsync())
            .Select(r => new AppRoleLookup { Pkid = r.Pkid, RoleId = r.RoleId, RoleName = r.RoleName })
            .ToList();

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

    public async Task<IEnumerable<CourseLookup>> GetCoursesAsync()
        => (await courses.GetAllAsync())
            .OrderBy(c => c.CourseId, StringComparer.Ordinal).ThenBy(c => c.Pkid)
            .Select(c => new CourseLookup { Pkid = c.Pkid, CourseId = c.CourseId, Title = c.Title })
            .ToList();

    public Task<IEnumerable<CertificationLookup>> GetCertificationsAsync()
        => Task.FromResult<IEnumerable<CertificationLookup>>(Certifications.ToList());

    public Task<IEnumerable<JobCategoryLookup>> GetJobCategoriesAsync()
        => Task.FromResult<IEnumerable<JobCategoryLookup>>(JobCategories.ToList());

    public Task<IEnumerable<TrainingCenterLookup>> GetTrainingCentersAsync()
        => Task.FromResult<IEnumerable<TrainingCenterLookup>>(FakeFeaturedPromoItemRepository.TrainingCenters
            .OrderBy(c => c.DisplayOrder).ThenBy(c => c.Pkid)
            .Select(c => new TrainingCenterLookup { Pkid = c.Pkid, Name = c.Name })
            .ToList());

    /// <summary>Contains-match (wildcards literal, like the escaped SQL LIKE), case-insensitive, PromoCode DESC.</summary>
    public Task<IEnumerable<PromotionLookup>> GetPromotionsAsync(string? keyword, int take)
    {
        var kw = keyword?.Trim();
        return Task.FromResult<IEnumerable<PromotionLookup>>(FakeFeaturedPromoItemRepository.Promotions
            .Where(p => string.IsNullOrEmpty(kw) || p.PromoCode.Contains(kw, StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(p => p.PromoCode, StringComparer.Ordinal).ThenByDescending(p => p.Pkid)
            .Take(take)
            .ToList());
    }
}
