using System.Net;
using System.Text;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.Courses;

/// <summary>Endpoint tests for GET /api/courses/{id}/pdf (課程簡章). The real renderer runs; PdfPig reads the text back.
/// Seed courses: see <see cref="CoursesControllerTests"/>.</summary>
public class CoursePdfEndpointTests : IDisposable
{
    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public CoursePdfEndpointTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private async Task<PdfText> GetPdfText(int pkid)
    {
        var res = await _client.GetAsync($"/api/courses/{pkid}/pdf");
        res.EnsureSuccessStatusCode();
        return PdfText.Read(await res.Content.ReadAsByteArrayAsync());
    }

    [Fact]
    public async Task GetPdf_ReturnsAPdfFile_NamedAfterTheTitle()
    {
        var res = await _client.GetAsync("/api/courses/1/pdf");

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("application/pdf", res.Content.Headers.ContentType?.MediaType);
        var bytes = await res.Content.ReadAsByteArrayAsync();
        Assert.Equal("%PDF-", Encoding.ASCII.GetString(bytes, 0, 5));
        var disposition = res.Content.Headers.ContentDisposition!;
        Assert.Equal("attachment", disposition.DispositionType);
        Assert.Equal("Azure 雲端基礎.pdf", disposition.FileNameStar);
    }

    [Fact]
    public async Task GetPdf_ContainsTheCourseAsSelectableChineseText()
    {
        var pdf = await GetPdfText(1);

        string[] expected =
        [
            "Azure 雲端基礎", "Microsoft Azure Fundamentals", "原廠　Microsoft", "7 小時", "9,000", "1.5",
            "課程目標", "了解雲端概念", "認識 Azure 服務", "課程大綱", "1. 雲端概念", "2. Azure 架構",
        ];
        foreach (var text in expected) Assert.Contains(PdfText.Squash(text), pdf.All);
        Assert.Equal(["https://www.uuu.com.tw/Course/Show/1/AZ-900"], pdf.Links);
    }

    /// <summary>Internal values are chosen so that nothing printed on purpose (hours, price, date, page numbers) can
    /// contain them. The pkid is left out of the check: it is a small number here, and it has no field on CourseSheet.</summary>
    [Fact]
    public async Task GetPdf_ContainsNoInternalField()
    {
        var pkid = await _factory.Courses.CreateAsync(new CourseRequest
        {
            Title = "資安入門", OfficialTitle = "Security Basics", CourseId = "ZQX-CODE", ProdCourseId = "ZQX-PROD",
            FriendlyUrl = "zqx-friendly", DisplayOrder = 98765, PartnerPkid = 2, CourseGroupPkid = 1, PublishStatusPkid = 1,
            ScheduleOn = new DateOnly(2031, 2, 3), ScheduleOff = new DateOnly(2041, 5, 6), Hour = 14, ListPrice = 12000,
            LearningCredit = 2.5m, CanRepeat = true, Objective = "認識資安威脅", Outline = "第一章",
            Note = "內部備註勿外流", OtherInfo = "內部其他資訊", CertificationPkids = [1], JobCategoryPkids = [2],
        });

        var pdf = await GetPdfText(pkid!.Value);

        Assert.Contains("資安入門", pdf.All);
        Assert.Contains("原廠Cisco", pdf.All);
        string[] internalValues =
        [
            "ZQX-CODE", "ZQX-PROD", "zqx-friendly", "98765", "2031", "2041", "內部備註勿外流", "內部其他資訊", "備註", "其他資訊",
            "草稿", "雲端運算", "簡介代碼", "科目代碼", "友善網址", "顯示順序", "上架", "下架", "主代碼", "重聽", "uuu.com.tw",
        ];
        foreach (var value in internalValues) Assert.DoesNotContain(value, pdf.All);
        // The public link (pkid + 簡介代碼, already public) is in the QR code and its link only.
        Assert.Equal([$"https://www.uuu.com.tw/Course/Show/{pkid}/ZQX-CODE"], pdf.Links);
    }

    [Theory]
    [InlineData(2)]  // 草稿
    [InlineData(3)]  // 已下架
    public async Task GetPdf_IsGeneratedWhateverThePublishStatus(int pkid)
        => Assert.Single((await GetPdfText(pkid)).Pages);

    [Fact]
    public async Task GetPdf_LogsTheCharactersTheFontLacks()
    {
        var pkid = await _factory.Courses.CreateAsync(new CourseRequest
        {
            Title = "表情符號課程", CourseId = "EMOJI", ProdCourseId = "EMOJI", FriendlyUrl = "emoji", DisplayOrder = 1,
            PartnerPkid = 1, PublishStatusPkid = 1, ScheduleOn = new DateOnly(2026, 1, 1), ScheduleOff = new DateOnly(2027, 1, 1),
            Hour = 1, ListPrice = 1, LearningCredit = 1, Outline = "歡迎😀",
        });

        var pdf = await GetPdfText(pkid!.Value);

        Assert.Contains("歡迎□", pdf.All);
        var log = _factory.ReadErrorLog();
        Assert.Contains($"Course sheet PDF for course {pkid}", log);
        Assert.Contains("😀", log);
    }

    [Fact]
    public async Task GetPdf_UnknownId_Returns404()
        => Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync("/api/courses/999/pdf")).StatusCode);

    [Fact]
    public async Task GetPdf_WithoutSigningIn_Returns401()
    {
        using var factory = new CmsApiFactory { UseRealJwt = true };
        using var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/courses/1/pdf")).StatusCode);
    }

    [Fact]
    public async Task GetPdf_AsASignedInNonAdmin_Returns200()
    {
        using var factory = new CmsApiFactory { UseRealJwt = true };
        using var client = await factory.CreateClientAsAsync("pdfreader", "Editor");

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/courses/1/pdf")).StatusCode);
    }
}
