using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IAppUserRepository
{
    Task<IEnumerable<AppUser>> GetAllAsync();
    Task<IEnumerable<AppUser>> QueryAsync(AppUserQuery query);
    Task<AppUser?> GetByIdAsync(int pkid);
    Task<bool> UserIdExistsAsync(string userId);

    /// <summary>UserIds of active users holding the role (RoleId compared by DB collation).</summary>
    Task<IReadOnlyList<string>> GetActiveUserIdsInRoleAsync(string roleId);

    /// <summary>Which of the given UserIds exist (as stored).</summary>
    Task<IReadOnlyList<string>> ExistingUserIdsAsync(IEnumerable<string> userIds);

    /// <summary>Inserts the user with the given (already hashed) password and syncs AppUserRole.
    /// Throws <see cref="DuplicateKeyException"/> when the UserId was taken meanwhile.</summary>
    Task<int> CreateAsync(AppUserRequest request, string passwordHash);

    /// <summary>Updates UserName / IsActive / roles. Never touches UserId or PasswordHash.</summary>
    Task<bool> UpdateAsync(AppUserRequest request);

    /// <summary>Self-service profile edit: sets only UserName for the given UserId; false when the user does not exist.</summary>
    Task<bool> UpdateUserNameAsync(string userId, string userName);

    /// <summary>Sets PasswordHash (already hashed) and PasswordUpdatedTime = now (UTC) for the given UserId;
    /// false when the user does not exist. Used by self-service change-password (after the current password is
    /// verified) and the Admin reset-to-default. The only way PasswordHash changes after create.</summary>
    Task<bool> SetPasswordAsync(string userId, string passwordHash);

    Task<bool> DeleteAsync(int pkid);

    /// <summary>Login lookup by UserId (DB collation decides case): includes PasswordHash and RoleIds. Server-side only.</summary>
    Task<AppUserCredential?> GetCredentialAsync(string userId);
}
