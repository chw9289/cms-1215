using CMS.API.Services;

namespace CMS.API.Tests.AppUsers;

public class DefaultPasswordHasherTests
{
    [Theory]
    [InlineData("""{"defaultPassword":"P@ss"}""", "P@ss")]
    [InlineData("""{ "other": 1, "defaultPassword": " spaced " }""", " spaced ")]
    public void TryReadDefaultPassword_ReadsProperty(string json, string expected)
    {
        Assert.True(DefaultPasswordHasher.TryReadDefaultPassword(json, out var pwd));
        Assert.Equal(expected, pwd);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not json")]
    [InlineData("""["defaultPassword"]""")]
    [InlineData("""{"other":"x"}""")]
    [InlineData("""{"defaultPassword":""}""")]
    [InlineData("""{"defaultPassword":"   "}""")]
    [InlineData("""{"defaultPassword":123}""")]
    [InlineData("""{"DefaultPassword":"case-sensitive"}""")]
    public void TryReadDefaultPassword_RejectsMissingOrInvalid(string? json)
    {
        Assert.False(DefaultPasswordHasher.TryReadDefaultPassword(json, out _));
    }
}
