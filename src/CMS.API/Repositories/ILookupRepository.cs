using CMS.API.Models;

namespace CMS.API.Repositories;

public interface ILookupRepository
{
    Task<IEnumerable<AppUserLookup>> GetAppUsersAsync();
    Task<IEnumerable<AppRoleLookup>> GetAppRolesAsync();
    Task<IEnumerable<PublishStatusLookup>> GetPublishStatusesAsync();
    Task<IEnumerable<PartnerLookup>> GetPartnersAsync();
    Task<IEnumerable<CourseGroupLookup>> GetCourseGroupsAsync();
    Task<IEnumerable<CourseLookup>> GetCoursesAsync();
    Task<IEnumerable<CertificationLookup>> GetCertificationsAsync();
    Task<IEnumerable<JobCategoryLookup>> GetJobCategoriesAsync();
    Task<IEnumerable<TrainingCenterLookup>> GetTrainingCentersAsync();
    /// <summary>Promotions whose PromoCode contains <paramref name="keyword"/> (all when blank), newest code first, at most <paramref name="take"/>.</summary>
    Task<IEnumerable<PromotionLookup>> GetPromotionsAsync(string? keyword, int take);
}
