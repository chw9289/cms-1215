using CMS.API.Models;
using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>In-memory IApiKeyRepository mirroring the SQL repository's behaviour (AppUserApiKey).</summary>
public class FakeApiKeyRepository : IApiKeyRepository
{
    private readonly object _lock = new();
    private readonly List<Row> _rows = [];
    private int _nextPkid = 1;

    public class Row
    {
        public int Pkid { get; set; }
        public string UserId { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string KeyHash { get; set; } = string.Empty;
        public string KeyPrefix { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public DateTime? LastUsedAt { get; set; }
        public DateTime? RevokedAt { get; set; }
    }

    /// <summary>A copy of every stored row, hashes included (what the table holds).</summary>
    public List<Row> Rows
    {
        get { lock (_lock) return _rows.Select(Copy).ToList(); }
    }

    private static Row Copy(Row r) => new()
    {
        Pkid = r.Pkid, UserId = r.UserId, Name = r.Name, KeyHash = r.KeyHash, KeyPrefix = r.KeyPrefix,
        CreatedAt = r.CreatedAt, LastUsedAt = r.LastUsedAt, RevokedAt = r.RevokedAt,
    };

    private static ApiKey ToApiKey(Row r) => new()
    {
        Pkid = r.Pkid, Name = r.Name, KeyPrefix = r.KeyPrefix,
        CreatedAt = r.CreatedAt, LastUsedAt = r.LastUsedAt, RevokedAt = r.RevokedAt,
    };

    public Task<IEnumerable<ApiKey>> ListAsync(string userId)
    {
        lock (_lock)
            return Task.FromResult<IEnumerable<ApiKey>>(_rows
                .Where(r => string.Equals(r.UserId, userId, StringComparison.OrdinalIgnoreCase))
                .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Pkid)
                .Select(ToApiKey).ToList());
    }

    public Task<ApiKey?> CreateAsync(string userId, string name, string keyHash, string keyPrefix, int maxActive)
    {
        lock (_lock)
        {
            var active = _rows.Count(r => string.Equals(r.UserId, userId, StringComparison.OrdinalIgnoreCase) && r.RevokedAt is null);
            if (active >= maxActive) return Task.FromResult<ApiKey?>(null);
            if (_rows.Any(r => r.KeyHash == keyHash)) throw new InvalidOperationException("IX_AppUserApiKey_KeyHash");
            var row = new Row
            {
                Pkid = _nextPkid++, UserId = userId, Name = name, KeyHash = keyHash, KeyPrefix = keyPrefix,
                CreatedAt = DateTime.UtcNow,
            };
            _rows.Add(row);
            return Task.FromResult<ApiKey?>(ToApiKey(row));
        }
    }

    public Task<bool> RevokeAsync(string userId, int pkid)
    {
        lock (_lock)
        {
            var row = _rows.FirstOrDefault(r => r.Pkid == pkid && string.Equals(r.UserId, userId, StringComparison.OrdinalIgnoreCase));
            if (row is null) return Task.FromResult(false);
            row.RevokedAt ??= DateTime.UtcNow;
            return Task.FromResult(true);
        }
    }

    public Task<ApiKeyCredential?> FindByHashAsync(string keyHash)
    {
        lock (_lock)
        {
            var row = _rows.FirstOrDefault(r => r.KeyHash == keyHash);
            return Task.FromResult(row is null ? null : new ApiKeyCredential { Pkid = row.Pkid, UserId = row.UserId, RevokedAt = row.RevokedAt });
        }
    }

    public Task TouchAsync(int pkid)
    {
        lock (_lock)
        {
            var row = _rows.FirstOrDefault(r => r.Pkid == pkid);
            if (row is not null) row.LastUsedAt = DateTime.UtcNow;
        }
        return Task.CompletedTask;
    }
}
