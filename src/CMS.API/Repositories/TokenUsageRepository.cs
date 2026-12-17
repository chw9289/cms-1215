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
            INSERT INTO TokenUsage (SessionId, UsageDate, Model, UserId, Project,
                                    InputTokens, CacheWrite5mTokens, CacheWrite1hTokens, CacheReadTokens, OutputTokens,
                                    CostUsd, ReportedAt)
            VALUES (@SessionId, @UsageDate, @Model, @UserId, @Project,
                    @InputTokens, @CacheWrite5mTokens, @CacheWrite1hTokens, @CacheReadTokens, @OutputTokens,
                    @CostUsd, GETUTCDATE())
            """, rows.Select(r => new
        {
            SessionId = new DbString { Value = sessionId, IsAnsi = true, Length = 64 },
            r.UsageDate,
            Model = new DbString { Value = r.Model, IsAnsi = true, Length = 100 },
            UserId = userId,
            Project = project,
            r.InputTokens, r.CacheWrite5mTokens, r.CacheWrite1hTokens, r.CacheReadTokens, r.OutputTokens,
            r.CostUsd,
        }), tx));

        tx.Commit();
        return TokenUsageSaveResult.Saved;
    }

    public async Task<IEnumerable<TokenUsageDaily>> QueryAsync(DateOnly from, DateOnly to, string? userId, string? project, string? model)
    {
        var sql = """
            SELECT UserId, UsageDate, Project, Model,
                   InputTokens, CacheWrite5mTokens, CacheWrite1hTokens, CacheReadTokens, OutputTokens, CostUsd
            FROM vTokenUsageDaily
            WHERE UsageDate BETWEEN @from AND @to
            """
            + (userId is null ? "" : " AND UserId = @userId")
            + (string.IsNullOrEmpty(project) ? "" : " AND Project LIKE '%' + @project + '%'")
            + (string.IsNullOrEmpty(model) ? "" : " AND Model = @model")
            + " ORDER BY UsageDate DESC, UserId, Project, Model";

        using var conn = db.CreateConnection();
        return await conn.QueryAsync<TokenUsageDaily>(sql, new { from, to, userId, project = EscapeLike(project), model });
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
