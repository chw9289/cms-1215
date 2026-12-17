using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/lookups")]
public class LookupsController(ILookupRepository repo) : ControllerBase
{
    /// <summary>Admin only, like the 角色 / 使用者 pages that use it: account names are not for every user.</summary>
    [HttpGet("app-users")]
    [Authorize(Policy = AuthPolicies.Admin)]
    public async Task<ActionResult<IEnumerable<AppUserLookup>>> AppUsers()
        => Ok(await repo.GetAppUsersAsync());

    [HttpGet("app-roles")]
    [Authorize(Policy = AuthPolicies.Admin)]
    public async Task<ActionResult<IEnumerable<AppRoleLookup>>> AppRoles()
        => Ok(await repo.GetAppRolesAsync());

    [HttpGet("publish-statuses")]
    public async Task<ActionResult<IEnumerable<PublishStatusLookup>>> PublishStatuses()
        => Ok(await repo.GetPublishStatusesAsync());

    [HttpGet("partners")]
    public async Task<ActionResult<IEnumerable<PartnerLookup>>> Partners()
        => Ok(await repo.GetPartnersAsync());

    [HttpGet("course-groups")]
    public async Task<ActionResult<IEnumerable<CourseGroupLookup>>> CourseGroups()
        => Ok(await repo.GetCourseGroupsAsync());

    [HttpGet("courses")]
    public async Task<ActionResult<IEnumerable<CourseLookup>>> Courses()
        => Ok(await repo.GetCoursesAsync());

    [HttpGet("certifications")]
    public async Task<ActionResult<IEnumerable<CertificationLookup>>> Certifications()
        => Ok(await repo.GetCertificationsAsync());

    [HttpGet("job-categories")]
    public async Task<ActionResult<IEnumerable<JobCategoryLookup>>> JobCategories()
        => Ok(await repo.GetJobCategoriesAsync());

    [HttpGet("training-centers")]
    public async Task<ActionResult<IEnumerable<TrainingCenterLookup>>> TrainingCenters()
        => Ok(await repo.GetTrainingCentersAsync());

    /// <summary>Models with a ModelPrice row, for the Token 使用量 filter.</summary>
    [HttpGet("models")]
    public async Task<ActionResult<IEnumerable<ModelLookup>>> Models([FromServices] ITokenUsageRepository tokenUsage)
        => Ok(await tokenUsage.GetModelsAsync());

    /// <summary>Agent types in TokenUsage, for the Token 使用量 filter: an Admin's from every user, anyone else's from their own rows.</summary>
    [HttpGet("agent-types")]
    public async Task<ActionResult<IEnumerable<AgentTypeLookup>>> AgentTypes(
        [FromServices] ITokenUsageRepository tokenUsage, [FromServices] IAuthorizationService authorization)
    {
        var isAdmin = (await authorization.AuthorizeAsync(User, AuthPolicies.Admin)).Succeeded;
        var userId = isAdmin ? null : User.FindFirst(AccessTokenService.UserIdClaim)!.Value;
        return Ok(await tokenUsage.GetAgentTypesAsync(userId));
    }

    /// <summary>PromoCode autocomplete: codes containing <paramref name="keyword"/>, newest first, at most <paramref name="take"/> (clamped to 1–100).</summary>
    [HttpGet("promotions")]
    public async Task<ActionResult<IEnumerable<PromotionLookup>>> Promotions([FromQuery] string? keyword, [FromQuery] int take = 20)
        => Ok(await repo.GetPromotionsAsync(keyword, Math.Clamp(take, 1, 100)));
}
