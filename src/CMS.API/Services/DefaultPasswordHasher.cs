using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CMS.API.Repositories;

namespace CMS.API.Services;

/// <summary>
/// Resolves the default password for new / reset users and hashes it.
/// Source: <c>SysConfig</c> row <c>configKey = 'appConfig'</c>, whose value is a JSON object with a
/// <c>defaultPassword</c> string property. Hash: SHA-256 over UTF-8 bytes, lowercase hex.
/// </summary>
public class DefaultPasswordHasher(ISysConfigRepository sysConfig)
{
    public const string ConfigKey = "appConfig";
    public const string PasswordProperty = "defaultPassword";
    public const string NotConfiguredMessage = "預設密碼未設定（SysConfig appConfig.defaultPassword）";

    /// <summary>SHA-256 hash of the configured default password, or null when it is not configured.</summary>
    public async Task<string?> GetDefaultPasswordHashAsync()
        => TryReadDefaultPassword(await sysConfig.GetValueAsync(ConfigKey), out var password)
            ? ComputeHash(password)
            : null;

    /// <summary>SHA-256 over the UTF-8 bytes of <paramref name="password"/>, as 64 lowercase hex chars.</summary>
    public static string ComputeHash(string password)
        => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(password)));

    /// <summary>Reads <c>defaultPassword</c> from the appConfig JSON; false when missing, blank or malformed.</summary>
    public static bool TryReadDefaultPassword(string? configJson, out string password)
    {
        password = string.Empty;
        if (string.IsNullOrWhiteSpace(configJson)) return false;
        try
        {
            using var doc = JsonDocument.Parse(configJson);
            if (doc.RootElement.ValueKind == JsonValueKind.Object
                && doc.RootElement.TryGetProperty(PasswordProperty, out var value)
                && value.ValueKind == JsonValueKind.String
                && !string.IsNullOrWhiteSpace(value.GetString()))
            {
                password = value.GetString()!;
                return true;
            }
        }
        catch (JsonException)
        {
            // malformed config → treated as not configured
        }
        return false;
    }
}
