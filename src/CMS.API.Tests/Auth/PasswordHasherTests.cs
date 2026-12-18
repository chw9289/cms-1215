using System.Security.Cryptography;
using System.Text;
using CMS.API.Services;

namespace CMS.API.Tests.Auth;

public class PasswordHasherTests
{
    private readonly PasswordHasher _hasher = new(iterations: 1_000);

    [Fact]
    public void DefaultIterations_AreOwaspsFigureForPbkdf2Sha256()
        => Assert.Equal(600_000, new PasswordHasher().Iterations);

    [Fact]
    public void Hash_IsPbkdf2Sha256WithIterationsSaltAndHash()
    {
        var parts = _hasher.Hash("S3cret!pw").Split('$');

        Assert.Equal(["pbkdf2-sha256", "1000"], parts[..2]);
        Assert.Equal(16, Convert.FromBase64String(parts[2]).Length);
        Assert.Equal(32, Convert.FromBase64String(parts[3]).Length);
    }

    [Fact]
    public void Hash_MatchesPbkdf2OfTheUtf8Password()
    {
        var parts = _hasher.Hash("密碼").Split('$');

        var expected = Rfc2898DeriveBytes.Pbkdf2(
            Encoding.UTF8.GetBytes("密碼"), Convert.FromBase64String(parts[2]), 1_000, HashAlgorithmName.SHA256, 32);
        Assert.Equal(Convert.ToBase64String(expected), parts[3]);
    }

    [Fact]
    public void Hash_IsSaltedSoTheSamePasswordNeverGivesTheSameValue()
        => Assert.NotEqual(_hasher.Hash("S3cret!pw"), _hasher.Hash("S3cret!pw"));

    [Fact]
    public void Hash_FitsThePasswordHashColumn() // nvarchar(800)
        => Assert.True(new PasswordHasher().Hash(new string('x', 200)).Length <= 800);

    [Fact]
    public void Verify_CurrentFormat()
    {
        var stored = _hasher.Hash("S3cret!pw");

        Assert.Equal(PasswordCheck.Ok, _hasher.Verify(stored, "S3cret!pw"));
        Assert.Equal(PasswordCheck.Failed, _hasher.Verify(stored, "s3cret!pw"));
        Assert.Equal(PasswordCheck.Failed, _hasher.Verify(stored, ""));
    }

    [Fact]
    public void Verify_FewerIterationsThanNow_AsksForARehash()
    {
        var stored = new PasswordHasher(iterations: 500).Hash("S3cret!pw");

        Assert.Equal(PasswordCheck.OkNeedsRehash, _hasher.Verify(stored, "S3cret!pw"));
        Assert.Equal(PasswordCheck.Failed, _hasher.Verify(stored, "wrong"));
    }

    [Theory]
    [InlineData("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")] // SHA-256("abc"), NIST vector
    [InlineData("BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD")] // upper-case hex, as before
    [InlineData(" ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad ")]
    public void Verify_OldUnsaltedSha256_StillSignsInAndAsksForARehash(string stored)
    {
        Assert.Equal(PasswordCheck.OkNeedsRehash, _hasher.Verify(stored, "abc"));
        Assert.Equal(PasswordCheck.Failed, _hasher.Verify(stored, "abd"));
    }

    [Fact]
    public void LegacySha256Hex_UsesUtf8() // SHA-256 of the UTF-8 bytes of "密碼" (e5 af 86 e7 a2 bc)
        => Assert.Equal(Convert.ToHexStringLower(SHA256.HashData([0xe5, 0xaf, 0x86, 0xe7, 0xa2, 0xbc])),
            PasswordHasher.LegacySha256Hex("密碼"));

    [Theory]
    [InlineData("")]
    [InlineData("seed-hash-1")]
    [InlineData("pbkdf2-sha256$1000$not base64$AAAA")]
    [InlineData("pbkdf2-sha256$0$AAAAAAAAAAAAAAAAAAAAAA==$AAAA")]
    [InlineData("pbkdf2-sha256$-5$AAAAAAAAAAAAAAAAAAAAAA==$AAAA")]
    [InlineData("pbkdf2-sha256$1000$$AAAA")]
    [InlineData("pbkdf2-sha1$1000$AAAAAAAAAAAAAAAAAAAAAA==$AAAA")]
    [InlineData("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015")] // 62 hex chars
    public void Verify_UnknownFormat_Fails(string stored)
        => Assert.Equal(PasswordCheck.Failed, _hasher.Verify(stored, "abc"));

    [Fact]
    public void Verify_NoStoredHash_FailsAfterAFullCheck()
        => Assert.Equal(PasswordCheck.Failed, _hasher.Verify(null, "abc"));
}
