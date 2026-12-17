using CMS.API.Models;
using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>In-memory ICourseGroupRepository mirroring the SQL repository's behaviour.</summary>
public class FakeCourseGroupRepository : ICourseGroupRepository
{
    private readonly object _lock = new();
    private short _nextPkid = 4;
    private readonly List<CourseGroup> _rows =
    [
        new() { Pkid = 1, Description = "雲端運算 Cloud" },
        new() { Pkid = 2, Description = "資訊安全 Security" },
        new() { Pkid = 3, Description = "程式開發 Development" },
    ];

    /// <summary>pkids simulated as still referenced by Course / PartnerCourseGroup (delete → FK violation).</summary>
    public HashSet<short> InUse { get; } = [1];

    private static CourseGroup Copy(CourseGroup g) => new() { Pkid = g.Pkid, Description = g.Description };

    private static IEnumerable<CourseGroup> Ordered(IEnumerable<CourseGroup> rows)
        => rows.OrderByDescending(g => g.Pkid).Select(Copy);

    public Task<IEnumerable<CourseGroup>> GetAllAsync()
    {
        lock (_lock)
            return Task.FromResult<IEnumerable<CourseGroup>>(Ordered(_rows).ToList());
    }

    public Task<IEnumerable<CourseGroup>> QueryAsync(CourseGroupQuery q)
    {
        lock (_lock)
        {
            var kw = q.Keyword?.Trim();
            var result = _rows.Where(g => string.IsNullOrEmpty(kw)
                || g.Description.Contains(kw, StringComparison.OrdinalIgnoreCase));
            return Task.FromResult<IEnumerable<CourseGroup>>(Ordered(result).ToList());
        }
    }

    public Task<CourseGroup?> GetByIdAsync(short pkid)
    {
        lock (_lock)
        {
            var g = _rows.FirstOrDefault(x => x.Pkid == pkid);
            return Task.FromResult(g is null ? null : Copy(g));
        }
    }

    public Task<short> CreateAsync(CourseGroupRequest r)
    {
        lock (_lock)
        {
            var g = new CourseGroup { Pkid = _nextPkid++, Description = r.Description };
            _rows.Add(g);
            return Task.FromResult(g.Pkid);
        }
    }

    public Task<bool> UpdateAsync(CourseGroupRequest r)
    {
        lock (_lock)
        {
            var g = _rows.FirstOrDefault(x => x.Pkid == r.Pkid);
            if (g is null) return Task.FromResult(false);
            g.Description = r.Description;
            return Task.FromResult(true);
        }
    }

    public Task<DeleteResult> DeleteAsync(short pkid)
    {
        lock (_lock)
        {
            if (!_rows.Any(g => g.Pkid == pkid)) return Task.FromResult(DeleteResult.NotFound);
            if (InUse.Contains(pkid)) return Task.FromResult(DeleteResult.InUse);
            _rows.RemoveAll(g => g.Pkid == pkid);
            return Task.FromResult(DeleteResult.Deleted);
        }
    }
}
