using CMS.API.Models;
using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>In-memory IPublishStatusRepository mirroring the SQL repository's behaviour.</summary>
public class FakePublishStatusRepository : IPublishStatusRepository
{
    private readonly object _lock = new();
    private readonly List<PublishStatus> _rows =
    [
        new() { Pkid = 1, Description = "草稿", IsDraft = true },
        new() { Pkid = 2, Description = "已發布", IsPublished = true },
        new() { Pkid = 3, Description = "已下架", IsDiscontinued = true },
    ];

    /// <summary>pkids simulated as still referenced by Course / Promotion2 (delete → FK violation).</summary>
    public HashSet<byte> InUse { get; } = [2];

    private static PublishStatus Copy(PublishStatus s) => new()
    {
        Pkid = s.Pkid, Description = s.Description,
        IsDraft = s.IsDraft, IsPublished = s.IsPublished, IsDiscontinued = s.IsDiscontinued,
    };

    public Task<IEnumerable<PublishStatus>> GetAllAsync()
    {
        lock (_lock)
            return Task.FromResult<IEnumerable<PublishStatus>>(_rows.OrderBy(s => s.Pkid).Select(Copy).ToList());
    }

    public Task<IEnumerable<PublishStatus>> QueryAsync(PublishStatusQuery q)
    {
        lock (_lock)
        {
            var kw = q.Keyword?.Trim();
            var result = _rows
                .Where(s => string.IsNullOrEmpty(kw) || s.Description.Contains(kw, StringComparison.OrdinalIgnoreCase))
                .Where(s => q.IsDraft is null || s.IsDraft == q.IsDraft)
                .Where(s => q.IsPublished is null || s.IsPublished == q.IsPublished)
                .Where(s => q.IsDiscontinued is null || s.IsDiscontinued == q.IsDiscontinued)
                .OrderBy(s => s.Pkid)
                .Select(Copy)
                .ToList();
            return Task.FromResult<IEnumerable<PublishStatus>>(result);
        }
    }

    public Task<PublishStatus?> GetByIdAsync(byte pkid)
    {
        lock (_lock)
        {
            var s = _rows.FirstOrDefault(x => x.Pkid == pkid);
            return Task.FromResult(s is null ? null : Copy(s));
        }
    }

    public Task<bool> ExistsAsync(byte pkid)
    {
        lock (_lock)
            return Task.FromResult(_rows.Any(s => s.Pkid == pkid));
    }

    /// <summary>Set by a test: inserted just before the next create, as if another request created it after the
    /// controller's ExistsAsync check (the race the primary key settles).</summary>
    public PublishStatus? CreatedConcurrentlyBeforeNextCreate { get; set; }

    public Task CreateAsync(PublishStatusRequest r)
    {
        lock (_lock)
        {
            if (CreatedConcurrentlyBeforeNextCreate is { } other)
            {
                CreatedConcurrentlyBeforeNextCreate = null;
                _rows.Add(other);
            }
            // PK_PublishingStatus: like SqlErrors.TranslateAsync on error 2627.
            if (_rows.Any(s => s.Pkid == r.Pkid))
                throw new DuplicateKeyException(new InvalidOperationException($"Duplicate pkid {r.Pkid}"));
            _rows.Add(new PublishStatus
            {
                Pkid = (byte)r.Pkid!.Value, Description = r.Description,
                IsDraft = r.IsDraft, IsPublished = r.IsPublished, IsDiscontinued = r.IsDiscontinued,
            });
        }
        return Task.CompletedTask;
    }

    public Task<bool> UpdateAsync(PublishStatusRequest r)
    {
        lock (_lock)
        {
            var s = _rows.FirstOrDefault(x => x.Pkid == r.Pkid);
            if (s is null) return Task.FromResult(false);
            s.Description = r.Description;
            s.IsDraft = r.IsDraft;
            s.IsPublished = r.IsPublished;
            s.IsDiscontinued = r.IsDiscontinued;
            return Task.FromResult(true);
        }
    }

    public Task<DeleteResult> DeleteAsync(byte pkid)
    {
        lock (_lock)
        {
            if (!_rows.Any(s => s.Pkid == pkid)) return Task.FromResult(DeleteResult.NotFound);
            if (InUse.Contains(pkid)) return Task.FromResult(DeleteResult.InUse);
            _rows.RemoveAll(s => s.Pkid == pkid);
            return Task.FromResult(DeleteResult.Deleted);
        }
    }
}
