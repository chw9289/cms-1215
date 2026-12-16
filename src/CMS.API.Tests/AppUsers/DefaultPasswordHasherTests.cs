using CMS.API.Services;

namespace CMS.API.Tests.AppUsers;

public class DefaultPasswordHasherTests
{
    [Fact]
    public void ComputeHash_IsSha256LowercaseHex()
    {
        // NIST test vector for SHA-256("abc")
        Assert.Equal("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            DefaultPasswordHasher.ComputeHash("abc"));
    }

    [Fact]
    public void ComputeHash_UsesUtf8()
    {
        // SHA-256 of the UTF-8 bytes of "密碼" (e5 af 86 e7 a2 bc)
        var expected = Convert.ToHexStringLower(
            System.Security.Cryptography.SHA256.HashData([0xe5, 0xaf, 0x86, 0xe7, 0xa2, 0xbc]));
        Assert.Equal(expected, DefaultPasswordHasher.ComputeHash("密碼"));
    }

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
