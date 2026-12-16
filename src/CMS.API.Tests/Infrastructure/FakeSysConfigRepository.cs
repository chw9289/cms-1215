using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>In-memory ISysConfigRepository; tests may overwrite or remove values.</summary>
public class FakeSysConfigRepository : ISysConfigRepository
{
    public const string DefaultPassword = "Welcome@2026";
    public const string SigningKey = "test-signing-key-0123456789-abcdefghij";

    public Dictionary<string, string> Values { get; } = new(StringComparer.OrdinalIgnoreCase)
    {
        ["appConfig"] = $$"""{ "siteName": "CMS", "defaultPassword": "{{DefaultPassword}}", "symmetricSecurityKey": "{{SigningKey}}" }""",
    };

    public Task<string?> GetValueAsync(string configKey)
        => Task.FromResult(Values.TryGetValue(configKey, out var v) ? v : null);
}
