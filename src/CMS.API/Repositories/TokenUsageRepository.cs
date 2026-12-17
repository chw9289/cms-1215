using System.Data;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class TokenUsageRepository(IDbConnectionFactory db) : ITokenUsageRepository
{
    public async Task<TokenUsageSaveResult> ReplaceSessionAsync(
        string sessionId, string userId, string project, IReadOnlyList<TokenUsageRow> rows)
    {
        using var conn = db.CreateConnection();
        conn.Open();
        using var tx = conn.BeginTransaction(IsolationLevel.Serializable);

        // UPDLOCK + serializable range lock on the session's key range: a concurrent report of the same session
        // waits here, so the ownership check and the replace see one consistent state.
        var owners = (await conn.QueryAsync<string>("""
            SELECT DISTINCT UserId FROM TokenUsage WITH (UPDLOCK, HOLDLOCK) WHERE SessionId = @sessionId
            """, new { sessionId }, tx)).ToList();
        if (owners.Any(o => !string.Equals(o, userId, StringComparison.OrdinalIgnoreCase)))
            return TokenUsageSaveResult.OwnedByOther;

        await conn.ExecuteAsync("DELETE FROM TokenUsage WHERE SessionId = @sessionId", new { sessionId }, tx);
        await SqlErrors.TranslateAsync(() => conn.ExecuteAsync("""
            INSERT INTO TokenUsage (SessionId, UsageDate, Model, AgentType, UserId, Project,
                                    InputTokens, CacheWrite5mTokens, CacheWrite1hTokens, CacheReadTokens, OutputTokens,
                                    CostUsd, ReportedAt)
            VALUES (@SessionId, @UsageDate, @Model, @AgentType, @UserId, @Project,
                    @InputTokens, @CacheWrite5mTokens, @CacheWrite1hTokens, @CacheReadTokens, @OutputTokens,
                    @CostUsd, GETUTCDATE())
            """, rows.Select(r => new
        {
            SessionId = new DbString { Value = sessionId, IsAnsi = true, Length = 64 },
            r.UsageDate,
            Model = new DbString { Value = r.Model, IsAnsi = true, Length = 100 },
            AgentType = new DbString { Value = r.AgentType, Length = 100 },
            UserId = userId,
            Project = project,
            r.InputTokens, r.CacheWrite5mTokens, r.CacheWrite1hTokens, r.CacheReadTokens, r.OutputTokens,
            r.CostUsd,
        }), tx));

        tx.Commit();
        return TokenUsageSaveResult.Saved;
    }

    public async Task<IEnumerable<TokenUsageDaily>> QueryAsync(TokenUsageFilter f)
    {
        var agentColumn = f.GroupByAgent ? "AgentType" : "CAST(NULL AS nvarchar(100)) AS AgentType";
        var sql = $"""
            SELECT UserId, UsageDate, Project, Model, {agentColumn},
                   SUM(InputTokens) AS InputTokens, SUM(CacheWrite5mTokens) AS CacheWrite5mTokens,
                   SUM(CacheWrite1hTokens) AS CacheWrite1hTokens, SUM(CacheReadTokens) AS CacheReadTokens,
                   SUM(OutputTokens) AS OutputTokens, SUM(CostUsd) AS CostUsd
            FROM vTokenUsageDaily
            WHERE UsageDate BETWEEN @From AND @To
            """
            + (f.UserId is null ? "" : " AND UserId = @UserId")
            + (string.IsNullOrEmpty(f.Project) ? "" : " AND Project LIKE '%' + @Project + '%'")
            + (string.IsNullOrEmpty(f.Model) ? "" : " AND Model = @Model")
            + (string.IsNullOrEmpty(f.AgentType) ? "" : " AND AgentType = @AgentType")
            + " GROUP BY UserId, UsageDate, Project, Model" + (f.GroupByAgent ? ", AgentType" : "")
            + " ORDER BY UsageDate DESC, UserId, Project, Model"
            + (f.GroupByAgent ? ", CASE WHEN AgentType = N'main' THEN 0 ELSE 1 END, AgentType" : "");

        using var conn = db.CreateConnection();
        return await conn.QueryAsync<TokenUsageDaily>(sql, new
        {
            f.From, f.To, f.UserId, Project = EscapeLike(f.Project), f.Model, f.AgentType,
        });
    }

    public async Task<IEnumerable<AgentTypeLookup>> GetAgentTypesAsync(string? userId)
    {
        var sql = "SELECT AgentType FROM TokenUsage"
            + (userId is null ? "" : " WHERE UserId = @userId")
            + " GROUP BY AgentType ORDER BY CASE WHEN AgentType = N'main' THEN 0 ELSE 1 END, AgentType";
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<AgentTypeLookup>(sql, new { userId });
    }

    public async Task<IEnumerable<ModelPrice>> GetPricesAsync(IEnumerable<string> models)
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<ModelPrice>("""
            SELECT Model, EffectiveFrom, InputPrice, CacheWrite5mPrice, CacheWrite1hPrice, CacheReadPrice, OutputPrice
            FROM ModelPrice WHERE Model IN @models
            """, new { models = models.Distinct().ToList() });
    }

    public async Task<IEnumerable<ModelLookup>> GetModelsAsync()
    {
        using var conn = db.CreateConnection();
        return await conn.QueryAsync<ModelLookup>("SELECT DISTINCT Model FROM ModelPrice ORDER BY Model");
    }

    /// <summary>A typed % or _ matches itself, not any text.</summary>
    private static string? EscapeLike(string? value)
        => value?.Replace("[", "[[]").Replace("%", "[%]").Replace("_", "[_]");
}
