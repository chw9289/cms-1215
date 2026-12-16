namespace CMS.API.Models;

/// <summary>Validation rules and messages shared by the menu write DTOs and controllers (tests assert on them).</summary>
public static class MenuMessages
{
    /// <summary>A leading slash and one path segment: letters, digits, '-' or '_'. No query string or sub-path.</summary>
    public const string RoutePattern = @"^\s*/[A-Za-z0-9_-]+\s*$";

    public const string LabelZhRequired = "請輸入中文名稱";
    public const string LabelEnRequired = "請輸入英文名稱";
    public const string RouteRequired = "請輸入路徑";
    public const string RouteFormat = "路徑須為 / 開頭的單一路徑，例如 /courses";
    public const string TooLong = "{0} 長度不可超過 {1} 個字元";
    public const string GroupNotFound = "選單群組不存在";
    public const string GroupOrderMismatch = "排序清單須列出每個選單群組各一次";
    public const string ItemOrderMismatch = "排序清單須列出此群組的每個選單項目各一次";

    public static string RouteExists(string route) => $"路徑 '{route}' 已存在";

    public static string GroupNotEmpty(string labelZh, int count)
        => $"選單群組「{labelZh}」仍有 {count} 個選單項目，請先刪除或移動這些項目";
}
