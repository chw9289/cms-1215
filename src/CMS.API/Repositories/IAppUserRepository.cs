using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IAppUserRepository
{
    Task<IEnumerable<AppUser>> GetAllAsync();
    Task<IEnumerable<AppUser>> QueryAsync(AppUserQuery query);
    Task<AppUser?> GetByIdAsync(int pkid);
    Task<bool> UserIdExistsAsync(string userId);

    /// <summary>Which of the given UserIds exist (as stored).</summary>
    Task<IReadOnlyList<string>> ExistingUserIdsAsync(IEnumerable<string> userIds);

    /// <summary>Inserts the user with the given (already hashed) password and syncs AppUserRole.
    /// Throws <see cref="DuplicateKeyException"/> when the UserId was taken meanwhile.</summary>
    Task<int> CreateAsync(AppUserRequest request, string passwordHash);

    /// <summary>Updates UserName / IsActive / roles. Never touches UserId or PasswordHash.
    /// Refused (<see cref="GuardedWrite.LastAdmin"/>, nothing saved) when it would leave no active Admin.</summary>
    Task<GuardedWrite> UpdateAsync(AppUserRequest request);

    /// <summary>Self-service profile edit: sets only UserName for the given UserId; false when the user does not exist.</summary>
    Task<bool> UpdateUserNameAsync(string userId, string userName);

    /// <summary>Sets PasswordHash (already hashed) and PasswordUpdatedTime = now (UTC) for the given UserId;
    /// false when the user does not exist. Used by self-service change-password (after the current password is
    /// verified) and the Admin reset-to-default. The only way the password changes after create.</summary>
    Task<bool> SetPasswordAsync(string userId, string passwordHash);

    /// <summary>Replaces an old-format PasswordHash with a new hash of the same password, after a login proved it.
    /// Only while the stored value is still <paramref name="currentHash"/> (a password changed meanwhile wins), and
    /// PasswordUpdatedTime is left alone: the password did not change, so no session ends.</summary>
    Task UpgradePasswordHashAsync(string userId, string currentHash, string newHash);

    /// <summary>Refused (<see cref="GuardedWrite.LastAdmin"/>) when it would leave no active Admin.</summary>
    Task<GuardedWrite> DeleteAsync(int pkid);

    /// <summary>Login lookup by UserId (DB collation decides case): includes PasswordHash and RoleIds. Server-side only.</summary>
    Task<AppUserCredential?> GetCredentialAsync(string userId);
}
