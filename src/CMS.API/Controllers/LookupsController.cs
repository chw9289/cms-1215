using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/lookups")]
public class LookupsController(ILookupRepository repo) : ControllerBase
{
    [HttpGet("app-users")]
    public async Task<ActionResult<IEnumerable<AppUserLookup>>> AppUsers()
        => Ok(await repo.GetAppUsersAsync());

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
}
