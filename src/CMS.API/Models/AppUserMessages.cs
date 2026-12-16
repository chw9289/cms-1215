namespace CMS.API.Models;

/// <summary>Messages for 使用者 / 角色 administration rules.</summary>
public static class AppUserMessages
{
    public const string LastAdmin = "至少需保留一位啟用中的 Admin 使用者，否則將無人能管理角色與使用者";
    public const string AdminRoleUndeletable = "Admin 角色不可刪除";

    public static string UnknownRoles(IEnumerable<string> roleIds) => $"角色不存在：{string.Join(", ", roleIds)}";
    public static string UnknownUsers(IEnumerable<string> userIds) => $"使用者不存在：{string.Join(", ", userIds)}";
    public static string UserIdExists(string userId) => $"使用者帳號 '{userId}' 已存在";
    public static string RoleIdExists(string roleId) => $"角色代碼 '{roleId}' 已存在";
}
