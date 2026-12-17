using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>API 金鑰 — one of the signed-in user's API keys, as listed (never the key or its hash).</summary>
public class ApiKey
{
    public int Pkid { get; set; }
    public string Name { get; set; } = string.Empty;
    /// <summary>First characters of the key, to tell keys apart.</summary>
    public string KeyPrefix { get; set; } = string.Empty;
    /// <summary>UTC.</summary>
    public DateTime CreatedAt { get; set; }
    /// <summary>UTC: the last accepted token usage report sent with this key.</summary>
    public DateTime? LastUsedAt { get; set; }
    /// <summary>UTC; null while the key is active.</summary>
    public DateTime? RevokedAt { get; set; }
}

/// <summary>The response to creating a key: the only time the full key is returned.</summary>
public class ApiKeyCreated : ApiKey
{
    public string Key { get; set; } = string.Empty;
}

/// <summary>Create a key for the signed-in user.</summary>
public class ApiKeyRequest
{
    [Required(ErrorMessage = ApiKeyMessages.NameRequired), StringLength(100, ErrorMessage = ApiKeyMessages.NameTooLong)]
    public string Name { get; set; } = string.Empty;
}

/// <summary>Server-only: what authenticating a key needs. Never serialize this to a response.</summary>
public class ApiKeyCredential
{
    public int Pkid { get; set; }
    public string UserId { get; set; } = string.Empty;
    public DateTime? RevokedAt { get; set; }
}

public static class ApiKeyMessages
{
    public const string NameRequired = "請輸入名稱。";
    public const string NameTooLong = "名稱不可超過 100 個字。";
    public const string TooManyKeys = "使用中的金鑰最多 10 把，請先撤銷不再使用的金鑰。";
}
