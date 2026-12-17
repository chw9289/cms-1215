using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IApiKeyRepository
{
    /// <summary>The user's keys, active and revoked, newest first.</summary>
    Task<IEnumerable<ApiKey>> ListAsync(string userId);

    /// <summary>
    /// Stores a key (only its hash) for the user, unless they already have <paramref name="maxActive"/> active keys:
    /// then null and nothing is stored. The count and the insert run under one lock per user.
    /// </summary>
    Task<ApiKey?> CreateAsync(string userId, string name, string keyHash, string keyPrefix, int maxActive);

    /// <summary>Sets RevokedAt (if not set yet) on the user's key; false when the user has no key with that pkid.</summary>
    Task<bool> RevokeAsync(string userId, int pkid);

    /// <summary>Authentication lookup by the key's SHA-256 hash (lowercase hex).</summary>
    Task<ApiKeyCredential?> FindByHashAsync(string keyHash);

    /// <summary>LastUsedAt = now (UTC).</summary>
    Task TouchAsync(int pkid);
}
