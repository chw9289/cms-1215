using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IAppUserRepository
{
    Task<IEnumerable<AppUser>> GetAllAsync();
    Task<IEnumerable<AppUser>> QueryAsync(AppUserQuery query);
    Task<AppUser?> GetByIdAsync(int pkid);
    Task<bool> UserIdExistsAsync(string userId);

    /// <summary>Inserts the user with the given (already hashed) password and syncs AppUserRole.</summary>
    Task<int> CreateAsync(AppUserRequest request, string passwordHash);

    /// <summary>Updates UserName / IsActive / roles. Never touches UserId or PasswordHash.</summary>
    Task<bool> UpdateAsync(AppUserRequest request);

    /// <summary>Sets PasswordHash and PasswordUpdatedTime; false when the user does not exist.</summary>
    Task<bool> ResetPasswordAsync(int pkid, string passwordHash);

    /// <summary>Self-service profile edit: sets only UserName for the given UserId; false when the user does not exist.</summary>
    Task<bool> UpdateUserNameAsync(string userId, string userName);

    /// <summary>Self-service password change: sets PasswordHash and PasswordUpdatedTime for the given UserId;
    /// false when the user does not exist. The caller has already verified the current password.</summary>
    Task<bool> ChangePasswordAsync(string userId, string passwordHash);

    Task<bool> DeleteAsync(int pkid);

    /// <summary>Login lookup by UserId (DB collation decides case): includes PasswordHash and RoleIds. Server-side only.</summary>
    Task<AppUserCredential?> GetCredentialAsync(string userId);
}
