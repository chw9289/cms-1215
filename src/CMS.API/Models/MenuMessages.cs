namespace CMS.API.Models;

/// <summary>Validation rules and messages shared by the menu write DTOs and controllers (tests assert on them).</summary>
public static class MenuMessages
{
    /// <summary>A leading slash and one path segment: letters, digits, '-' or '_'. No query string or sub-path.</summary>
    /// <summary>One lowercase segment: Angular matches routes case-sensitively, and every page path is lowercase.</summary>
    public const string RoutePattern = @"^\s*/[a-z0-9_-]+\s*$";

    public const string LabelZhRequired = "請輸入中文名稱";
    public const string LabelEnRequired = "請輸入英文名稱";
    public const string RouteRequired = "請輸入路徑";
    public const string ChangedMeanwhile = "選單已被其他人變更，請重新整理後再試";

    public const string RouteFormat = "路徑須為 / 開頭的單一小寫路徑（a-z、0-9、- 或 _），例如 /courses";
    public const string TooLong = "{0} 長度不可超過 {1} 個字元";
    public const string GroupNotFound = "選單群組不存在";
    public const string GroupOrderMismatch = "排序清單須列出每個選單群組各一次";
    public const string ItemOrderMismatch = "排序清單須列出此群組的每個選單項目各一次";

    public const string AdminNeedsNoGrants = "Admin 角色可看到所有選單項目，不需授權";

    public static string UnknownItems(IEnumerable<int> pkids) => $"選單項目不存在：{string.Join(", ", pkids)}";

    public static string RouteExists(string route) => $"路徑 '{route}' 已存在";

    public static string GroupNotEmpty(string labelZh, int count)
        => $"選單群組「{labelZh}」仍有 {count} 個選單項目，請先刪除或移動這些項目";
}
