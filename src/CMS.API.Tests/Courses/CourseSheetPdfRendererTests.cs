using System.Text;
using CMS.API.Models;
using CMS.API.Services;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.Courses;

/// <summary>The real renderer (PDFsharp + the bundled Noto Sans TC), its output read back with PdfPig.</summary>
public class CourseSheetPdfRendererTests
{
    private const string Link = "https://www.uuu.com.tw/Course/Show/3/AZ-900";
    private readonly CourseSheetPdfRenderer _renderer = new();

    private static CourseSheet Sheet() => new()
    {
        Title = "Azure 雲端基礎", OfficialTitle = "Microsoft Azure Fundamentals", PartnerName = "Microsoft",
        Hour = 7, ListPrice = 9000, LearningCredit = 1.5m,
        Objective = "了解雲端概念\n認識 Azure 服務", Target = "資訊人員", Prerequisites = "基本電腦操作",
        Material = "原廠教材", Outline = "1. 雲端概念\n2. Azure 架構", TowardCertOrExam = "AZ-900 認證考試",
        PublicUrl = Link, GeneratedOn = new DateOnly(2026, 12, 17),
    };

    private PdfText Render(CourseSheet sheet) => PdfText.Read(_renderer.Render(sheet).Content);

    /// <summary>Every character sits inside the page margins (PDF points; PdfPig's origin is bottom-left).</summary>
    private static void AssertInsideMargins(PdfText pdf)
    {
        for (var i = 0; i < pdf.Pages.Count; i++)
        {
            var (width, height) = pdf.PageSizes[i];
            foreach (var letter in pdf.Letters[i].Where(l => !string.IsNullOrWhiteSpace(l.Value)))
            {
                var box = letter.GlyphRectangle;
                Assert.True(box.Left >= CourseSheetPdfRenderer.Margin - 1 && box.Right <= width - CourseSheetPdfRenderer.Margin + 1,
                    $"'{letter.Value}' on page {i + 1} spans x {box.Left:F0}–{box.Right:F0} of {width:F0}");
                Assert.True(box.Bottom >= CourseSheetPdfRenderer.Margin - 1 && box.Top <= height - CourseSheetPdfRenderer.Margin + 1,
                    $"'{letter.Value}' on page {i + 1} spans y {box.Bottom:F0}–{box.Top:F0} of {height:F0}");
            }
        }
    }

    [Fact]
    public void Render_ShowsEveryFieldAsSelectableText()
    {
        var pdf = Render(Sheet());

        Assert.Single(pdf.Pages);
        Assert.Equal((595, 842), (Math.Round(pdf.PageSizes[0].Width), Math.Round(pdf.PageSizes[0].Height)));  // A4
        string[] expected =
        [
            "Azure 雲端基礎", "Microsoft Azure Fundamentals", "原廠　Microsoft",
            "時數", "7 小時", "定價", "9,000", "點數", "1.5",
            "課程目標", "了解雲端概念", "認識 Azure 服務", "適合對象", "資訊人員", "預備知識", "基本電腦操作",
            "教材", "原廠教材", "課程大綱", "1. 雲端概念", "2. Azure 架構", "相關認證／考試", "AZ-900 認證考試",
            "課程網頁", "製表日期 2026-12-17", "1 / 1",
        ];
        foreach (var text in expected) Assert.Contains(PdfText.Squash(text), pdf.All);
        AssertInsideMargins(pdf);
    }

    [Fact]
    public void Render_KeepsTheSectionsInTheDetailPageOrder()
    {
        var text = Render(Sheet()).All;

        string[] headings = ["課程目標", "適合對象", "預備知識", "教材原廠教材", "課程大綱", "相關認證／考試", "課程網頁"];
        var positions = headings.Select(h => text.IndexOf(h, StringComparison.Ordinal)).ToList();
        Assert.DoesNotContain(-1, positions);
        Assert.Equal(positions.Order(), positions);
    }

    [Fact]
    public void Render_OmitsEmptyFields_WithoutPlaceholders()
    {
        var sheet = new CourseSheet { Title = "CCNA 網路實務", Outline = "第一章", PublicUrl = Link, GeneratedOn = new(2026, 12, 17) };

        var text = Render(sheet).All;

        Assert.Contains(PdfText.Squash("CCNA 網路實務"), text);
        Assert.Contains("課程大綱第一章", text);
        foreach (var absent in new[] { "原廠", "時數", "小時", "定價", "點數", "課程目標", "適合對象", "預備知識", "教材", "相關認證", "—" })
            Assert.DoesNotContain(absent, text);
    }

    [Fact]
    public void Render_ShowsOnlyTheFactsTheCourseHas()
    {
        var text = Render(Sheet() with { ListPrice = null, LearningCredit = null }).All;

        Assert.Contains("時數7小時", text);
        Assert.DoesNotContain("定價", text);
        Assert.DoesNotContain("點數", text);
    }

    [Fact]
    public void Render_WrapsChineseTextThatHasNoSpaces()
    {
        var sentence = string.Concat(Enumerable.Repeat("這一段文字沒有任何空白，用來確認中文可以自動換行而不會超出頁面邊界。", 12));

        var pdf = Render(Sheet() with { Title = string.Concat(Enumerable.Repeat("很長的課程名稱", 12)), Objective = sentence });

        Assert.Contains(sentence, pdf.All);
        AssertInsideMargins(pdf);
        // Punctuation never starts a line: no "，" or "。" at the left margin.
        Assert.DoesNotContain(pdf.Letters[0], l => l.Value is "，" or "。" && l.GlyphRectangle.Left < CourseSheetPdfRenderer.Margin + 5);
    }

    [Fact]
    public void Render_BreaksAWordWiderThanTheLine()
    {
        var url = "https://example.test/" + new string('a', 300);

        var pdf = Render(Sheet() with { Material = url });

        Assert.Contains(url, pdf.All);
        AssertInsideMargins(pdf);
    }

    [Fact]
    public void Render_PaginatesAVeryLongOutline()
    {
        var outline = new StringBuilder();
        for (var i = 1; i <= 200; i++) outline.Append($"第 {i} 單元：虛擬機器、儲存體帳戶與虛擬網路的規劃與部署\n");

        var pdf = Render(Sheet() with { Outline = outline.ToString() });

        Assert.True(pdf.Pages.Count >= 4, $"expected several pages, got {pdf.Pages.Count}");
        Assert.Contains("第1單元：", pdf.Pages[0]);
        for (var i = 1; i <= 200; i++) Assert.Contains($"第{i}單元：虛擬機器", pdf.All);
        Assert.Contains("相關認證／考試", pdf.Pages[^1]);  // what follows the outline is still there
        for (var i = 0; i < pdf.Pages.Count; i++)
        {
            Assert.Contains($"{i + 1}/{pdf.Pages.Count}", pdf.Pages[i]);
            Assert.Contains("製表日期2026-12-17", pdf.Pages[i]);
        }
        AssertInsideMargins(pdf);
    }

    [Fact]
    public void Render_KeepsLineBreaksIndentationAndBlankLines_AsPlainText()
    {
        var pdf = Render(Sheet() with { Outline = "<b>第一章</b> &amp; 簡介\r\n    1.1 縮排項目\n\n\t第二章" });

        Assert.Contains("<b>第一章</b>&amp;簡介1.1縮排項目第二章", pdf.All);  // markup is printed, never interpreted
        var letters = pdf.Letters[0];
        double LeftOf(string value) => letters.First(l => l.Value == value).GlyphRectangle.Left;
        double TopOf(string value) => letters.First(l => l.Value == value).GlyphRectangle.Top;
        Assert.True(LeftOf("縮") > LeftOf("<") + 10, "leading spaces indent the line");
        Assert.True(TopOf("<") > TopOf("縮") && TopOf("縮") > TopOf("二"), "each line break starts a new line");
    }

    [Fact]
    public void Render_ShowsAPlaceholder_ForCharactersTheFontLacks()
    {
        var result = _renderer.Render(Sheet() with { Target = "工程師😀與한국어讀者" });

        var text = PdfText.Read(result.Content).All;
        Assert.Contains("工程師□與□□□讀者", text);  // visible, never a silent blank
        Assert.Equal(["😀", "한", "국", "어"], result.UnsupportedCharacters);
    }

    [Fact]
    public void Render_ReportsNothing_WhenTheFontHasEveryCharacter()
    {
        var result = _renderer.Render(Sheet() with { Outline = "● 臺灣｜堃喆犇 ※ → ★ ① ～ “引號” …\u200B\uFEFF" });

        Assert.Empty(result.UnsupportedCharacters);
        Assert.Contains("●臺灣｜堃喆犇※→★①～“引號”…", PdfText.Read(result.Content).All);
    }

    [Fact]
    public void Render_LinksTheQrCodeToThePublicCoursePage_WithoutPrintingTheLink()
    {
        var pdf = Render(Sheet());

        Assert.Equal([Link], pdf.Links);
        Assert.DoesNotContain("uuu.com.tw", pdf.All);
        Assert.DoesNotContain("Course/Show", pdf.All);
    }

    [Fact]
    public void Render_ProducesASmallFile()
    {
        var bytes = _renderer.Render(Sheet()).Content;

        Assert.Equal("%PDF-", Encoding.ASCII.GetString(bytes, 0, 5));
        Assert.True(bytes.Length < 500_000, $"fonts must be embedded as subsets; got {bytes.Length:N0} bytes");
    }
}
