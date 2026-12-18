namespace CMS.API.Models;

/// <summary>
/// Token 使用量 — the body of <c>PUT /api/token-usage-reports/{sessionId}</c>: one Claude Code session's usage,
/// split by Taipei date and model. It replaces whatever was stored for the session.
/// Rules are checked in the controller (<see cref="TokenUsageMessages"/>), so every message is field-specific.
/// </summary>
public class TokenUsageReportRequest
{
    public string? Project { get; set; }
    public List<TokenUsageEntry>? Usage { get; set; }
}

public class TokenUsageEntry
{
    /// <summary>Taipei (UTC+8) date the tokens were used on.</summary>
    public DateOnly? UsageDate { get; set; }
    /// <summary>Model id as in the session log, with "-fast" added for fast mode.</summary>
    public string? Model { get; set; }
    /// <summary>
    /// Agent type: <see cref="AgentTypes.Main"/> for the main conversation, otherwise the subagent's type.
    /// Missing (hooks from before #28) means <see cref="AgentTypes.Main"/>.
    /// </summary>
    public string? AgentType { get; set; }
    public long InputTokens { get; set; }
    public long CacheWrite5mTokens { get; set; }
    public long CacheWrite1hTokens { get; set; }
    public long CacheReadTokens { get; set; }
    public long OutputTokens { get; set; }
}

/// <summary>代理類型 — who used the tokens in a Claude Code session.</summary>
public static class AgentTypes
{
    /// <summary>The main conversation.</summary>
    public const string Main = "main";
    public const int MaxLength = 100;
}

/// <summary>A TokenUsage row to store: one entry of a report, priced.</summary>
public class TokenUsageRow
{
    public DateOnly UsageDate { get; set; }
    public string Model { get; set; } = string.Empty;
    public string AgentType { get; set; } = AgentTypes.Main;
    public long InputTokens { get; set; }
    public long CacheWrite5mTokens { get; set; }
    public long CacheWrite1hTokens { get; set; }
    public long CacheReadTokens { get; set; }
    public long OutputTokens { get; set; }
    public decimal CostUsd { get; set; }
}

/// <summary>
/// A user's usage of one model in one project on one Taipei date, from vTokenUsageDaily: summed over agent types,
/// or for one agent type when the query asks to split by agent.
/// </summary>
public class TokenUsageDaily
{
    public string UserId { get; set; } = string.Empty;
    public DateOnly UsageDate { get; set; }
    public string Project { get; set; } = string.Empty;
    public string Model { get; set; } = string.Empty;
    /// <summary>Null unless the query splits by agent (<see cref="TokenUsageQuery.GroupByAgent"/>).</summary>
    public string? AgentType { get; set; }
    public long InputTokens { get; set; }
    public long CacheWrite5mTokens { get; set; }
    public long CacheWrite1hTokens { get; set; }
    public long CacheReadTokens { get; set; }
    /// <summary>Input + both cache writes + cache read.</summary>
    public long TokensIn => InputTokens + CacheWrite5mTokens + CacheWrite1hTokens + CacheReadTokens;
    public long OutputTokens { get; set; }
    /// <summary>List-price estimate, USD.</summary>
    public decimal CostUsd { get; set; }
}

public class TokenUsageTotals
{
    public long InputTokens { get; set; }
    public long CacheWrite5mTokens { get; set; }
    public long CacheWrite1hTokens { get; set; }
    public long CacheReadTokens { get; set; }
    public long TokensIn => InputTokens + CacheWrite5mTokens + CacheWrite1hTokens + CacheReadTokens;
    public long OutputTokens { get; set; }
    public decimal CostUsd { get; set; }
}

public class TokenUsageResult
{
    public List<TokenUsageDaily> Rows { get; set; } = [];
    public TokenUsageTotals Totals { get; set; } = new();
}

/// <summary>Query string of <c>GET /api/token-usages</c>. From and To are inclusive Taipei dates.</summary>
public class TokenUsageQuery
{
    public DateOnly? From { get; set; }
    public DateOnly? To { get; set; }
    /// <summary>Exact match; honoured for Admins only (everyone else always sees their own rows).</summary>
    public string? UserId { get; set; }
    /// <summary>Contains.</summary>
    public string? Project { get; set; }
    /// <summary>Exact match.</summary>
    public string? Model { get; set; }
    /// <summary>Exact match.</summary>
    public string? AgentType { get; set; }
    /// <summary>One row per agent type as well; otherwise rows are summed over agent types.</summary>
    public bool GroupByAgent { get; set; }
}

/// <summary>Trimmed <see cref="TokenUsageQuery"/> for the repository. <see cref="UserId"/> null = every user.</summary>
public record TokenUsageFilter(
    DateOnly From, DateOnly To, string? UserId, string? Project, string? Model, string? AgentType, bool GroupByAgent);

public class AgentTypeLookup
{
    public string AgentType { get; set; } = string.Empty;
}

/// <summary>模型價格 — USD per million tokens, in effect from <see cref="EffectiveFrom"/> until the model's next row.</summary>
public class ModelPrice
{
    public string Model { get; set; } = string.Empty;
    public DateOnly EffectiveFrom { get; set; }
    public decimal InputPrice { get; set; }
    public decimal CacheWrite5mPrice { get; set; }
    public decimal CacheWrite1hPrice { get; set; }
    public decimal CacheReadPrice { get; set; }
    public decimal OutputPrice { get; set; }
}

public class ModelLookup
{
    public string Model { get; set; } = string.Empty;
}

public static class TokenUsageMessages
{
    public const string SessionIdInvalid = "工作階段代碼須為 1 到 64 個英數字、- 或 _。";
    public const string ProjectRequired = "請提供專案。";
    public const string ProjectTooLong = "專案不可超過 200 個字。";
    public const string UsageRequired = "請提供至少一筆使用量。";
    public const string UsageTooMany = "使用量最多 100 筆。";
    public const string UsageEntryRequired = "使用量不可為 null。";
    public const string UsageDateRequired = "請提供日期。";
    public const string ModelRequired = "請提供模型。";
    public const string ModelTooLong = "模型不可超過 100 個字。";
    public const string DuplicateEntry = "同一日期、模型與代理類型只能有一筆。";
    public const string AgentTypeBlank = "代理類型不可空白。";
    public const string AgentTypeTooLong = "代理類型不可超過 100 個字。";
    public const string NegativeTokens = "Token 數不可小於 0。";
    public const string AllZero = "五種 Token 數不可全為 0。";
    public const string TooManyTokens = "每種 Token 數不可超過 10,000,000,000。";
    public const string SessionOwnedByOther = "此工作階段已由其他使用者回報。";
    public const string FromRequired = "請提供起始日期。";
    public const string ToRequired = "請提供結束日期。";
    public const string ToBeforeFrom = "結束日期不可早於起始日期。";
    public const string RangeTooLong = "日期區間不可超過 366 天。";

    public static string UsageDateTooLate(DateOnly latest) => $"日期不可晚於 {latest:yyyy-MM-dd}。";
    public static string UsageDateTooEarly(DateOnly earliest) => $"日期不可早於 {earliest:yyyy-MM-dd}。";
    public static string NoPrice(string model, DateOnly date) => $"模型 {model} 於 {date:yyyy-MM-dd} 沒有設定價格。";
}
