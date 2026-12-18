namespace CMS.API.Models;

/// <summary>Messages for 使用者 / 角色 administration rules.</summary>
public static class AppUserMessages
{
    public const string LastAdmin = "至少需保留一位啟用中的 Admin 使用者，否則將無人能管理角色與使用者";
    public const string AdminRoleUndeletable = "Admin 角色不可刪除";
    public const string Busy = "系統忙碌，請稍後再試";
    public const string UserInUse = "此使用者已有 API 金鑰或 Token 使用量紀錄，無法刪除；請改為停用";
    public const string ResetOwnPassword = "請使用「變更密碼」修改自己的密碼 (Use Change Password for your own account.)";

    public static string UnknownRoles(IEnumerable<string> roleIds) => $"角色不存在：{string.Join(", ", roleIds)}";
    public static string UnknownUsers(IEnumerable<string> userIds) => $"使用者不存在：{string.Join(", ", userIds)}";
    public static string UserIdExists(string userId) => $"使用者帳號 '{userId}' 已存在";
    public static string RoleIdExists(string roleId) => $"角色代碼 '{roleId}' 已存在";
}
