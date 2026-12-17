using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/courses")]
public class CoursesController(ICourseRepository repo, CourseSheetPdfRenderer sheetRenderer,
    IOptions<PublicSiteOptions> publicSite, TimeProvider clock, ILogger<CoursesController> logger) : ControllerBase
{
    private const string InvalidReferenceMessage = "原廠、課程群組、上架狀態、相關認證或職務類別不存在";

    [HttpGet]
    public async Task<ActionResult<IEnumerable<Course>>> GetAll()
        => Ok(await repo.GetAllAsync());

    [HttpPost("query")]
    public async Task<ActionResult<IEnumerable<Course>>> Query([FromBody] CourseQuery query)
        => Ok(await repo.QueryAsync(query));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<Course>> GetById(int id)
    {
        var course = await repo.GetByIdAsync(id);
        return course is null ? NotFound() : Ok(course);
    }

    /// <summary>課程簡章: a customer-ready PDF of the course (see <see cref="CourseSheet"/> for what it may show).
    /// Any existing course, whatever its publish status. The Angular app names the saved file itself; the
    /// attachment name here is for Swagger and direct use.</summary>
    [HttpGet("{id:int}/pdf")]
    public async Task<IActionResult> GetPdf(int id)
    {
        var course = await repo.GetByIdAsync(id);
        if (course is null) return NotFound();

        var link = CourseLink.Show(publicSite.Value.BaseUrl, course.Pkid, course.CourseId);
        var sheet = CourseSheet.From(course, link, TokenCost.TaipeiToday(clock));
        var pdf = sheetRenderer.Render(sheet);
        if (pdf.UnsupportedCharacters.Count > 0)
        {
            logger.LogWarning("Course sheet PDF for course {Pkid}: no glyph for {Characters}; drawn as {Placeholder}",
                id, string.Join(" ", pdf.UnsupportedCharacters), CourseSheetPdfRenderer.MissingGlyph);
        }
        return File(pdf.Content, "application/pdf", SheetFileName(sheet.Title));
    }

    [HttpPost]
    public async Task<ActionResult<Course>> Create([FromBody] CourseRequest request)
    {
        if (Validate(request) is { } invalid) return invalid;
        Normalize(request);

        var pkid = await repo.CreateAsync(request);
        if (pkid is null) return BadRequest(new { message = InvalidReferenceMessage });

        var created = await repo.GetByIdAsync(pkid.Value);
        return CreatedAtAction(nameof(GetById), new { id = pkid.Value }, created);
    }

    [HttpPut]
    public async Task<IActionResult> Update([FromBody] CourseRequest request)
    {
        if (Validate(request) is { } invalid) return invalid;
        Normalize(request);

        return await repo.UpdateAsync(request) switch
        {
            SaveResult.Saved => NoContent(),
            SaveResult.InvalidReference => BadRequest(new { message = InvalidReferenceMessage }),
            _ => NotFound(),
        };
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
        => await repo.DeleteAsync(id) switch
        {
            DeleteResult.Deleted => NoContent(),
            DeleteResult.InUse => Conflict(new { message = $"主代碼 {id} 仍被課程問答、相關連結或熱門課程使用，無法刪除" }),
            _ => NotFound(),
        };

    /// <summary>Cross-field and precision rules the data annotations cannot express.
    /// ([ApiController] has already rejected missing / out-of-range values.)</summary>
    private ActionResult? Validate(CourseRequest r)
    {
        if (r.ScheduleOff < r.ScheduleOn)
            ModelState.AddModelError(nameof(r.ScheduleOff), "下架日期不可早於上架日期");
        if (r.ListPrice is { } price && decimal.Round(price, 0) != price)
            ModelState.AddModelError(nameof(r.ListPrice), "定價必須為整數");
        if (r.LearningCredit is { } credit && decimal.Round(credit, 1) != credit)
            ModelState.AddModelError(nameof(r.LearningCredit), "點數最多一位小數");
        return ModelState.IsValid ? null : ValidationProblem(ModelState);
    }

    /// <summary>Trims every string; blank optional strings become NULL.
    /// ([Required] has already rejected blank required strings.)</summary>
    private static void Normalize(CourseRequest r)
    {
        r.Title = r.Title.Trim();
        r.CourseId = r.CourseId.Trim();
        r.ProdCourseId = r.ProdCourseId.Trim();
        r.FriendlyUrl = r.FriendlyUrl.Trim();
        r.OfficialTitle = NullIfBlank(r.OfficialTitle);
        r.Material = NullIfBlank(r.Material);
        r.Objective = NullIfBlank(r.Objective);
        r.Target = NullIfBlank(r.Target);
        r.Prerequisites = NullIfBlank(r.Prerequisites);
        r.Outline = NullIfBlank(r.Outline);
        r.TowardCertOrExam = NullIfBlank(r.TowardCertOrExam);
        r.Note = NullIfBlank(r.Note);
        r.OtherInfo = NullIfBlank(r.OtherInfo);
        r.CertificationPkids = r.CertificationPkids.Distinct().ToList();
        r.JobCategoryPkids = r.JobCategoryPkids.Distinct().ToList();
    }

    /// <summary>The course title with the characters Windows / macOS refuse in file names replaced, plus .pdf.</summary>
    private static string SheetFileName(string title)
    {
        char[] invalid = [.. Path.GetInvalidFileNameChars(), '"', '<', '>', '|', ':', '*', '?', '\\', '/'];
        var name = string.Join("_", title.Split(invalid, StringSplitOptions.RemoveEmptyEntries)).Trim();
        return (name.Length == 0 ? "course" : name) + ".pdf";
    }

    private static string? NullIfBlank(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
}
