using CMS.API.Models;

namespace CMS.API.Repositories;

public enum DeleteResult { Deleted, NotFound, InUse }

public interface IPublishStatusRepository
{
    Task<IEnumerable<PublishStatus>> GetAllAsync();
    Task<IEnumerable<PublishStatus>> QueryAsync(PublishStatusQuery query);
    Task<PublishStatus?> GetByIdAsync(byte pkid);
    Task<bool> ExistsAsync(byte pkid);
    Task CreateAsync(PublishStatusRequest request);
    Task<bool> UpdateAsync(PublishStatusRequest request);
    Task<DeleteResult> DeleteAsync(byte pkid);
}
