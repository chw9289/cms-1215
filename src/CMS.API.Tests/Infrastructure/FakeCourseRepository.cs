using CMS.API.Models;
using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>In-memory ICourseRepository mirroring the SQL repository's behaviour: JOINed nav objects come from
/// the shared fake Partner / CourseGroup / PublishStatus repositories, and unknown references fail like FK 547.</summary>
public class FakeCourseRepository(FakePartnerRepository partners, FakeCourseGroupRepository courseGroups,
    FakePublishStatusRepository publishStatuses) : ICourseRepository
{
    private readonly object _lock = new();
    private int _nextPkid = 4;
    private readonly List<Course> _rows =
    [
        new()
        {
            Pkid = 1, Title = "Azure 雲端基礎", OfficialTitle = "Microsoft Azure Fundamentals", CourseId = "AZ-900",
            ProdCourseId = "MSAZ900", FriendlyUrl = "az-900", DisplayOrder = 10, PartnerPkid = 1, CourseGroupPkid = 1,
            PublishStatusPkid = 2, ScheduleOn = new(2026, 1, 1), ScheduleOff = new(2036, 1, 1), Hour = 7,
            ListPrice = 9000, LearningCredit = 1.5m, CanRepeat = true,
            Objective = "了解雲端概念\n認識 Azure 服務", Outline = "1. 雲端概念\n2. Azure 架構",
            CertificationPkids = [1], JobCategoryPkids = [1, 2],
        },
        new()
        {
            Pkid = 2, Title = "CCNA 網路實務", CourseId = "CCNA", ProdCourseId = "CSCCNA", FriendlyUrl = "ccna",
            DisplayOrder = 20, PartnerPkid = 2, CourseGroupPkid = null, PublishStatusPkid = 1,
            ScheduleOn = new(2026, 3, 1), ScheduleOff = new(2026, 12, 31), Hour = 35, ListPrice = 45000,
            LearningCredit = 4, CanRepeat = false,
        },
        new()
        {
            Pkid = 3, Title = "AWS 解決方案架構師", OfficialTitle = "AWS Solutions Architect – Associate",
            CourseId = "SAA-C03", ProdCourseId = "AWSSAA", FriendlyUrl = "aws-saa", DisplayOrder = 10,
            PartnerPkid = 3, CourseGroupPkid = 1, PublishStatusPkid = 3, ScheduleOn = new(2025, 6, 15),
            ScheduleOff = new(2035, 6, 15), Hour = 21, ListPrice = 30000, LearningCredit = 3, CanRepeat = true,
        },
    ];

    /// <summary>pkids simulated as still referenced by CourseFAQ / CourseRelatedLink / HotCourse (delete → FK violation).</summary>
    public HashSet<int> InUse { get; } = [1];

    /// <summary>Copies a row and attaches nav objects, like the JOINed SELECT. List results omit long text and N-N.</summary>
    private Course Project(Course c, bool detail)
    {
        var partner = partners.GetByIdAsync(c.PartnerPkid).Result!;
        var group = c.CourseGroupPkid is { } g ? courseGroups.GetByIdAsync(g).Result : null;
        var status = publishStatuses.GetByIdAsync(c.PublishStatusPkid).Result!;
        return new Course
        {
            Pkid = c.Pkid, Title = c.Title, OfficialTitle = c.OfficialTitle, CourseId = c.CourseId,
            ProdCourseId = c.ProdCourseId, FriendlyUrl = c.FriendlyUrl, DisplayOrder = c.DisplayOrder,
            PartnerPkid = c.PartnerPkid, CourseGroupPkid = c.CourseGroupPkid, PublishStatusPkid = c.PublishStatusPkid,
            ScheduleOn = c.ScheduleOn, ScheduleOff = c.ScheduleOff, Hour = c.Hour, ListPrice = c.ListPrice,
            LearningCredit = c.LearningCredit, CanRepeat = c.CanRepeat,
            Material = detail ? c.Material : null, Objective = detail ? c.Objective : null,
            Target = detail ? c.Target : null, Prerequisites = detail ? c.Prerequisites : null,
            Outline = detail ? c.Outline : null, TowardCertOrExam = detail ? c.TowardCertOrExam : null,
            Note = detail ? c.Note : null, OtherInfo = detail ? c.OtherInfo : null,
            Partner = new PartnerLookup { Pkid = partner.Pkid, Name = partner.Name },
            CourseGroup = group is null ? null : new CourseGroupLookup { Pkid = group.Pkid, Description = group.Description },
            PublishStatus = new PublishStatusLookup { Pkid = status.Pkid, Description = status.Description },
            CertificationPkids = detail ? [.. c.CertificationPkids.Order()] : [],
            JobCategoryPkids = detail ? [.. c.JobCategoryPkids.Order()] : [],
        };
    }

    public Task<IEnumerable<Course>> GetAllAsync() => QueryAsync(new CourseQuery());

    public Task<IEnumerable<Course>> QueryAsync(CourseQuery q)
    {
        lock (_lock)
        {
            var kw = q.Keyword?.Trim();
            bool Has(string? s) => s is not null && s.Contains(kw!, StringComparison.OrdinalIgnoreCase);
            var result = _rows
                .Where(c => string.IsNullOrEmpty(kw) || Has(c.Title) || Has(c.OfficialTitle) || Has(c.CourseId)
                    || Has(c.ProdCourseId) || Has(c.FriendlyUrl))
                .Where(c => q.PartnerPkid is null || c.PartnerPkid == q.PartnerPkid)
                .Where(c => q.CourseGroupPkid is null || c.CourseGroupPkid == q.CourseGroupPkid)
                .Where(c => q.PublishStatusPkid is null || c.PublishStatusPkid == q.PublishStatusPkid)
                .Where(c => q.CanRepeat is null || c.CanRepeat == q.CanRepeat)
                .Where(c => q.ScheduleOnFrom is null || c.ScheduleOn >= q.ScheduleOnFrom)
                .Where(c => q.ScheduleOnTo is null || c.ScheduleOn <= q.ScheduleOnTo)
                .Where(c => q.ScheduleOffFrom is null || c.ScheduleOff >= q.ScheduleOffFrom)
                .Where(c => q.ScheduleOffTo is null || c.ScheduleOff <= q.ScheduleOffTo)
                .OrderBy(c => c.DisplayOrder).ThenByDescending(c => c.Pkid)
                .Select(c => Project(c, detail: false))
                .ToList();
            return Task.FromResult<IEnumerable<Course>>(result);
        }
    }

    public Task<Course?> GetByIdAsync(int pkid)
    {
        lock (_lock)
        {
            var c = _rows.FirstOrDefault(x => x.Pkid == pkid);
            return Task.FromResult(c is null ? null : Project(c, detail: true));
        }
    }

    public Task<int?> CreateAsync(CourseRequest r)
    {
        lock (_lock)
        {
            if (!ReferencesExist(r)) return Task.FromResult<int?>(null);
            var c = new Course { Pkid = _nextPkid++ };
            Apply(c, r);
            _rows.Add(c);
            return Task.FromResult<int?>(c.Pkid);
        }
    }

    public Task<SaveResult> UpdateAsync(CourseRequest r)
    {
        lock (_lock)
        {
            var c = _rows.FirstOrDefault(x => x.Pkid == r.Pkid);
            if (c is null) return Task.FromResult(SaveResult.NotFound);
            if (!ReferencesExist(r)) return Task.FromResult(SaveResult.InvalidReference);
            Apply(c, r);
            return Task.FromResult(SaveResult.Saved);
        }
    }

    public Task<DeleteResult> DeleteAsync(int pkid)
    {
        lock (_lock)
        {
            if (!_rows.Any(c => c.Pkid == pkid)) return Task.FromResult(DeleteResult.NotFound);
            if (InUse.Contains(pkid)) return Task.FromResult(DeleteResult.InUse);
            _rows.RemoveAll(c => c.Pkid == pkid);
            return Task.FromResult(DeleteResult.Deleted);
        }
    }

    private bool ReferencesExist(CourseRequest r)
        => partners.GetByIdAsync(r.PartnerPkid!.Value).Result is not null
           && (r.CourseGroupPkid is not { } g || courseGroups.GetByIdAsync(g).Result is not null)
           && publishStatuses.GetByIdAsync(r.PublishStatusPkid!.Value).Result is not null
           && r.CertificationPkids.All(id => FakeLookupRepository.Certifications.Any(x => x.Pkid == id))
           && r.JobCategoryPkids.All(id => FakeLookupRepository.JobCategories.Any(x => x.Pkid == id));

    private static void Apply(Course c, CourseRequest r)
    {
        c.Title = r.Title;
        c.OfficialTitle = r.OfficialTitle;
        c.CourseId = r.CourseId;
        c.ProdCourseId = r.ProdCourseId;
        c.FriendlyUrl = r.FriendlyUrl;
        c.DisplayOrder = r.DisplayOrder!.Value;
        c.PartnerPkid = r.PartnerPkid!.Value;
        c.CourseGroupPkid = r.CourseGroupPkid;
        c.PublishStatusPkid = r.PublishStatusPkid!.Value;
        c.ScheduleOn = r.ScheduleOn!.Value;
        c.ScheduleOff = r.ScheduleOff!.Value;
        c.Hour = r.Hour!.Value;
        c.ListPrice = r.ListPrice!.Value;
        c.LearningCredit = r.LearningCredit!.Value;
        c.CanRepeat = r.CanRepeat;
        c.Material = r.Material;
        c.Objective = r.Objective;
        c.Target = r.Target;
        c.Prerequisites = r.Prerequisites;
        c.Outline = r.Outline;
        c.TowardCertOrExam = r.TowardCertOrExam;
        c.Note = r.Note;
        c.OtherInfo = r.OtherInfo;
        c.CertificationPkids = r.CertificationPkids.Distinct().ToList();
        c.JobCategoryPkids = r.JobCategoryPkids.Distinct().ToList();
    }
}
