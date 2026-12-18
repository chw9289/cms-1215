using CMS.API.Services;

namespace CMS.API.Tests.Courses;

/// <summary>The public course link rule exists twice: <see cref="CourseLink"/> here and <c>courseShowUrl</c> in the
/// Angular app. Both are pinned to the same example links.</summary>
public class CourseLinkTests
{
    /// <summary>Shared example links. The same list, character for character, is in
    /// src/CMS.NG/src/app/features/courses/course-detail/course-detail.spec.ts (COURSE_LINK_EXAMPLES):
    /// change both together.</summary>
    public static readonly TheoryData<int, string, string> Examples = new()
    {
        { 3, "AZ-900", "https://www.uuu.com.tw/Course/Show/3/AZ-900" },
        { 7, "C# 101/A", "https://www.uuu.com.tw/Course/Show/7/C%23%20101%2FA" },
        { 12, "A!'(B)*", "https://www.uuu.com.tw/Course/Show/12/A!'(B)*" },
        { 15, "雲端-1+2&3", "https://www.uuu.com.tw/Course/Show/15/%E9%9B%B2%E7%AB%AF-1%2B2%263" },
    };

    [Theory]
    [MemberData(nameof(Examples))]
    public void Show_BuildsTheSameLinkAsTheAngularApp(int pkid, string courseId, string expected)
        => Assert.Equal(expected, CourseLink.Show("https://www.uuu.com.tw", pkid, courseId));

    [Fact]
    public void Show_IgnoresATrailingSlashOnTheSiteAddress()
        => Assert.Equal("https://example.test/Course/Show/3/AZ-900", CourseLink.Show("https://example.test/", 3, "AZ-900"));
}
