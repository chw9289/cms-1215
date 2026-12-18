using System.Reflection;
using CMS.API.Models;

namespace CMS.API.Tests.Courses;

/// <summary>Course → CourseSheet: the one place that decides what a customer sees.</summary>
public class CourseSheetTests
{
    private const string Link = "https://www.uuu.com.tw/Course/Show/3/AZ-900";
    private static readonly DateOnly Today = new(2026, 12, 17);

    private static Course FullCourse() => new()
    {
        Pkid = 73519, Title = "Azure 雲端基礎", OfficialTitle = "Microsoft Azure Fundamentals", CourseId = "ZQX-CODE",
        ProdCourseId = "ZQX-PROD", FriendlyUrl = "zqx-friendly", DisplayOrder = 98765, PartnerPkid = 4411,
        CourseGroupPkid = 5522, PublishStatusPkid = 66, ScheduleOn = new(2031, 2, 3), ScheduleOff = new(2041, 5, 6),
        Hour = 7, ListPrice = 9000, LearningCredit = 1.5m, CanRepeat = true,
        Material = "原廠教材", Objective = "了解雲端概念", Target = "IT 人員", Prerequisites = "無",
        Outline = "1. 雲端概念\n2. Azure 架構", TowardCertOrExam = "AZ-900 考試", Note = "內部備註", OtherInfo = "內部資訊",
        Partner = new PartnerLookup { Pkid = 4411, Name = "Microsoft" },
        CourseGroup = new CourseGroupLookup { Pkid = 5522, Description = "群組名稱" },
        PublishStatus = new PublishStatusLookup { Pkid = 66, Description = "狀態名稱" },
        CertificationPkids = [8801], JobCategoryPkids = [9902],
    };

    [Fact]
    public void From_MapsEveryCustomerFacingField()
    {
        var sheet = CourseSheet.From(FullCourse(), Link, Today);

        Assert.Equal("Azure 雲端基礎", sheet.Title);
        Assert.Equal("Microsoft Azure Fundamentals", sheet.OfficialTitle);
        Assert.Equal("Microsoft", sheet.PartnerName);
        Assert.Equal((short)7, sheet.Hour);
        Assert.Equal(9000m, sheet.ListPrice);
        Assert.Equal(1.5m, sheet.LearningCredit);
        Assert.Equal("了解雲端概念", sheet.Objective);
        Assert.Equal("IT 人員", sheet.Target);
        Assert.Equal("無", sheet.Prerequisites);
        Assert.Equal("原廠教材", sheet.Material);
        Assert.Equal("1. 雲端概念\n2. Azure 架構", sheet.Outline);
        Assert.Equal("AZ-900 考試", sheet.TowardCertOrExam);
        Assert.Equal(Link, sheet.PublicUrl);
        Assert.Equal(Today, sheet.GeneratedOn);
    }

    [Fact]
    public void From_LeavesMissingOptionalFieldsEmpty()
    {
        var course = new Course { Pkid = 1, Title = "  CCNA 網路實務 ", CourseId = "CCNA", OfficialTitle = " ", Outline = "\n  " };

        var sheet = CourseSheet.From(course, Link, Today);

        Assert.Equal("CCNA 網路實務", sheet.Title);
        Assert.Null(sheet.OfficialTitle);
        Assert.Null(sheet.PartnerName);
        Assert.Null(sheet.Hour);
        Assert.Null(sheet.ListPrice);
        Assert.Null(sheet.LearningCredit);
        Assert.Null(sheet.Objective);
        Assert.Null(sheet.Target);
        Assert.Null(sheet.Prerequisites);
        Assert.Null(sheet.Material);
        Assert.Null(sheet.Outline);
        Assert.Null(sheet.TowardCertOrExam);
    }

    /// <summary>No property of the sheet carries an internal value of the course, whatever the property is called.
    /// (The public link is given to From() ready-made.)</summary>
    [Fact]
    public void From_CarriesNoInternalValue()
    {
        var sheet = CourseSheet.From(FullCourse(), Link, Today);
        var values = typeof(CourseSheet).GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Select(p => Convert.ToString(p.GetValue(sheet), System.Globalization.CultureInfo.InvariantCulture) ?? "")
            .ToList();

        string[] internalValues =
        [
            "73519", "ZQX-CODE", "ZQX-PROD", "zqx-friendly", "98765", "4411", "5522", "66", "2031", "2041",
            "內部備註", "內部資訊", "群組名稱", "狀態名稱", "8801", "9902",
        ];
        foreach (var value in internalValues) Assert.DoesNotContain(values, v => v.Contains(value));
    }

    /// <summary>A new property is a decision about what customers see: this list makes it a visible one.</summary>
    [Fact]
    public void Sheet_HasOnlyTheAgreedFields()
        => Assert.Equal(
            [
                "GeneratedOn", "Hour", "LearningCredit", "ListPrice", "Material", "Objective", "OfficialTitle", "Outline",
                "PartnerName", "Prerequisites", "PublicUrl", "Target", "Title", "TowardCertOrExam",
            ],
            typeof(CourseSheet).GetProperties(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
                .Select(p => p.Name).Order(StringComparer.Ordinal));
}
