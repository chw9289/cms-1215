using CMS.API.Models;
using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>In-memory IPartnerRepository mirroring the SQL repository's behaviour.</summary>
public class FakePartnerRepository : IPartnerRepository
{
    private readonly object _lock = new();
    private short _nextPkid = 4;
    private readonly List<Partner> _rows =
    [
        new() { Pkid = 1, Name = "Microsoft", AppKey = "MS", NameOnPartnerMenu = "微軟 Microsoft 認證課程",
                NameOnCourseDetailPage = "微軟", DisplayOrder = 20, ImageFilename = "ms.png" },
        new() { Pkid = 2, Name = "Cisco", AppKey = "CISCO", NameOnPartnerMenu = "思科 Cisco 網路課程",
                NameOnCourseDetailPage = "思科", DisplayOrder = 10, ImageFilename = null },
        new() { Pkid = 3, Name = "Amazon Web Services", AppKey = "AWS", NameOnPartnerMenu = "AWS 雲端課程",
                NameOnCourseDetailPage = "AWS", DisplayOrder = 20, ImageFilename = "aws-logo.svg" },
    ];

    /// <summary>pkids simulated as still referenced by Course / Certification / PartnerCourseGroup (delete → FK violation).</summary>
    public HashSet<short> InUse { get; } = [1];

    private static Partner Copy(Partner p) => new()
    {
        Pkid = p.Pkid, Name = p.Name, AppKey = p.AppKey, NameOnPartnerMenu = p.NameOnPartnerMenu,
        NameOnCourseDetailPage = p.NameOnCourseDetailPage, DisplayOrder = p.DisplayOrder, ImageFilename = p.ImageFilename,
    };

    private IEnumerable<Partner> Ordered(IEnumerable<Partner> rows)
        => rows.OrderBy(p => p.DisplayOrder).ThenBy(p => p.Pkid).Select(Copy);

    public Task<IEnumerable<Partner>> GetAllAsync()
    {
        lock (_lock)
            return Task.FromResult<IEnumerable<Partner>>(Ordered(_rows).ToList());
    }

    public Task<IEnumerable<Partner>> QueryAsync(PartnerQuery q)
    {
        lock (_lock)
        {
            var kw = q.Keyword?.Trim();
            bool Has(string? s) => s is not null && s.Contains(kw!, StringComparison.OrdinalIgnoreCase);
            var result = _rows.Where(p => string.IsNullOrEmpty(kw)
                || Has(p.Name) || Has(p.AppKey) || Has(p.NameOnPartnerMenu)
                || Has(p.NameOnCourseDetailPage) || Has(p.ImageFilename));
            return Task.FromResult<IEnumerable<Partner>>(Ordered(result).ToList());
        }
    }

    public Task<Partner?> GetByIdAsync(short pkid)
    {
        lock (_lock)
        {
            var p = _rows.FirstOrDefault(x => x.Pkid == pkid);
            return Task.FromResult(p is null ? null : Copy(p));
        }
    }

    public Task<short> CreateAsync(PartnerRequest r)
    {
        lock (_lock)
        {
            var p = new Partner { Pkid = _nextPkid++ };
            Apply(p, r);
            _rows.Add(p);
            return Task.FromResult(p.Pkid);
        }
    }

    public Task<bool> UpdateAsync(PartnerRequest r)
    {
        lock (_lock)
        {
            var p = _rows.FirstOrDefault(x => x.Pkid == r.Pkid);
            if (p is null) return Task.FromResult(false);
            Apply(p, r);
            return Task.FromResult(true);
        }
    }

    public Task<DeleteResult> DeleteAsync(short pkid)
    {
        lock (_lock)
        {
            if (!_rows.Any(p => p.Pkid == pkid)) return Task.FromResult(DeleteResult.NotFound);
            if (InUse.Contains(pkid)) return Task.FromResult(DeleteResult.InUse);
            _rows.RemoveAll(p => p.Pkid == pkid);
            return Task.FromResult(DeleteResult.Deleted);
        }
    }

    private static void Apply(Partner p, PartnerRequest r)
    {
        p.Name = r.Name;
        p.AppKey = r.AppKey;
        p.NameOnPartnerMenu = r.NameOnPartnerMenu;
        p.NameOnCourseDetailPage = r.NameOnCourseDetailPage;
        p.DisplayOrder = r.DisplayOrder!.Value;
        p.ImageFilename = r.ImageFilename;
    }
}
