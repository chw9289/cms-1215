using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IAppRoleRepository
{
    Task<IEnumerable<AppRole>> GetAllAsync();
    Task<IEnumerable<AppRole>> QueryAsync(AppRoleQuery query);
    Task<AppRole?> GetByIdAsync(int pkid);
    Task<bool> RoleIdExistsAsync(string roleId);
    /// <summary>Throws <see cref="DuplicateKeyException"/> when the RoleId was taken meanwhile.</summary>
    Task<int> CreateAsync(AppRoleRequest request);
    /// <summary>Refused (<see cref="GuardedWrite.LastAdmin"/>, nothing saved) when it would leave the Admin role
    /// with no active user.</summary>
    Task<GuardedWrite> UpdateAsync(AppRoleRequest request);
    Task<bool> DeleteAsync(int pkid);
}
