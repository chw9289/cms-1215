using CMS.API.Models;

namespace CMS.API.Repositories;

public enum TokenUsageSaveResult
{
    Saved,
    /// <summary>The session's rows belong to another user; nothing changed.</summary>
    OwnedByOther,
}

public interface ITokenUsageRepository
{
    /// <summary>
    /// In one transaction: refuses when the session has rows of another user, otherwise deletes the session's rows
    /// and inserts <paramref name="rows"/> (ReportedAt = now, UTC).
    /// </summary>
    Task<TokenUsageSaveResult> ReplaceSessionAsync(string sessionId, string userId, string project, IReadOnlyList<TokenUsageRow> rows);

    /// <summary>vTokenUsageDaily rows in [From, To], ordered UsageDate DESC, UserId, Project, Model.
    /// <paramref name="userId"/> null = every user.</summary>
    Task<IEnumerable<TokenUsageDaily>> QueryAsync(DateOnly from, DateOnly to, string? userId, string? project, string? model);

    /// <summary>Every ModelPrice row of the given models.</summary>
    Task<IEnumerable<ModelPrice>> GetPricesAsync(IEnumerable<string> models);

    /// <summary>Distinct ModelPrice models, by name.</summary>
    Task<IEnumerable<ModelLookup>> GetModelsAsync();
}
