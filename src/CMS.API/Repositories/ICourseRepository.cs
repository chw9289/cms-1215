using CMS.API.Models;

namespace CMS.API.Repositories;

/// <summary>Outcome of an update that may hit a missing row or an unknown foreign key.</summary>
public enum SaveResult { Saved, NotFound, InvalidReference }

public interface ICourseRepository
{
    /// <summary>List columns only (long text omitted), with FK nav objects.</summary>
    Task<IEnumerable<Course>> GetAllAsync();
    Task<IEnumerable<Course>> QueryAsync(CourseQuery query);
    /// <summary>All columns, FK nav objects and N-N pkid lists.</summary>
    Task<Course?> GetByIdAsync(int pkid);
    /// <summary>Returns the new pkid, or null when a referenced row (FK / N-N) does not exist.</summary>
    Task<int?> CreateAsync(CourseRequest request);
    Task<SaveResult> UpdateAsync(CourseRequest request);
    Task<DeleteResult> DeleteAsync(int pkid);
}
