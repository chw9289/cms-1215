using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace CMS.API.Services;

/// <summary>What <see cref="PasswordHasher.Verify"/> found.</summary>
public enum PasswordCheck
{
    /// <summary>Wrong password, or a stored value in no known format.</summary>
    Failed,
    /// <summary>Right password, stored in the current format.</summary>
    Ok,
    /// <summary>Right password, stored in an older format (unsalted SHA-256, or fewer iterations): store a new hash.</summary>
    OkNeedsRehash,
}

/// <summary>
/// Hashes AppUser passwords: PBKDF2-HMAC-SHA256 with a random 16-byte salt per password, stored in
/// <c>PasswordHash</c> as <c>pbkdf2-sha256$&lt;iterations&gt;$&lt;salt base64&gt;$&lt;hash base64&gt;</c>.
/// Verifies that format and the older unsalted SHA-256 hex (64 characters) still in the table, so existing
/// passwords keep working; login upgrades them (<see cref="PasswordCheck.OkNeedsRehash"/>).
/// One instance is registered as a singleton; tests build one with fewer iterations so they stay fast.
/// </summary>
public sealed class PasswordHasher(int iterations = PasswordHasher.DefaultIterations)
{
    /// <summary>OWASP's figure for PBKDF2-HMAC-SHA256 (Password Storage Cheat Sheet).</summary>
    public const int DefaultIterations = 600_000;
    public const string Prefix = "pbkdf2-sha256";
    private const int SaltBytes = 16;
    private const int HashBytes = 32;

    private readonly Lazy<string> _dummy = new(() => Hash(iterations, "not a password"));

    public int Iterations => iterations;

    /// <summary>A new salted hash of <paramref name="password"/> (UTF-8), in the current format.</summary>
    public string Hash(string password) => Hash(Iterations, password);

    /// <summary>
    /// Checks <paramref name="password"/> against a stored PasswordHash, in constant time for a given format.
    /// A null <paramref name="stored"/> (unknown user) is checked against a dummy hash, so it takes as long as a
    /// real check and the response time does not reveal whether the user exists.
    /// </summary>
    public PasswordCheck Verify(string? stored, string password)
    {
        if (stored is null)
        {
            Verify(_dummy.Value, password);
            return PasswordCheck.Failed;
        }
        stored = stored.Trim();

        if (IsLegacySha256(stored))
        {
            var supplied = Encoding.ASCII.GetBytes(LegacySha256Hex(password));
            return CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(stored.ToLowerInvariant()), supplied)
                ? PasswordCheck.OkNeedsRehash
                : PasswordCheck.Failed;
        }

        var parts = stored.Split('$');
        if (parts.Length != 4 || parts[0] != Prefix
            || !int.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out var storedIterations)
            || storedIterations < 1)
            return PasswordCheck.Failed;
        byte[] salt, expected;
        try
        {
            salt = Convert.FromBase64String(parts[2]);
            expected = Convert.FromBase64String(parts[3]);
        }
        catch (FormatException)
        {
            return PasswordCheck.Failed;
        }
        if (salt.Length == 0 || expected.Length == 0) return PasswordCheck.Failed;

        var actual = Rfc2898DeriveBytes.Pbkdf2(
            Encoding.UTF8.GetBytes(password), salt, storedIterations, HashAlgorithmName.SHA256, expected.Length);
        if (!CryptographicOperations.FixedTimeEquals(actual, expected)) return PasswordCheck.Failed;
        return storedIterations < Iterations ? PasswordCheck.OkNeedsRehash : PasswordCheck.Ok;
    }

    /// <summary>The format every password had before salting: SHA-256 over UTF-8 bytes, 64 lowercase hex chars.</summary>
    public static string LegacySha256Hex(string password)
        => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(password)));

    private static bool IsLegacySha256(string stored) => stored.Length == 64 && stored.All(char.IsAsciiHexDigit);

    private static string Hash(int iterations, string password)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltBytes);
        var hash = Rfc2898DeriveBytes.Pbkdf2(
            Encoding.UTF8.GetBytes(password), salt, iterations, HashAlgorithmName.SHA256, HashBytes);
        return $"{Prefix}${iterations.ToString(CultureInfo.InvariantCulture)}${Convert.ToBase64String(salt)}${Convert.ToBase64String(hash)}";
    }
}
