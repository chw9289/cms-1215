using CMS.API.Models;
using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>In-memory ITokenUsageRepository (TokenUsage, vTokenUsageDaily, ModelPrice) mirroring the SQL repository.</summary>
public class FakeTokenUsageRepository : ITokenUsageRepository
{
    private readonly object _lock = new();
    private readonly List<StoredRow> _rows = [];

    public class StoredRow
    {
        public string SessionId { get; set; } = string.Empty;
        public string UserId { get; set; } = string.Empty;
        public string Project { get; set; } = string.Empty;
        public TokenUsageRow Row { get; set; } = new();
        public DateTime ReportedAt { get; set; }
    }

    /// <summary>ModelPrice rows. Seeded with a few models at 2026-01-01; tests add more.</summary>
    public List<ModelPrice> Prices { get; } =
    [
        Price("claude-opus-5-5", new DateOnly(2026, 1, 1), 4m, 5m, 8m, 0.2m, 20m),
        Price("claude-opus-5-5-fast", new DateOnly(2026, 1, 1), 8m, 10m, 16m, 0.4m, 40m),
        Price("claude-sonnet-5-5", new DateOnly(2026, 1, 1), 2m, 2.5m, 4m, 0.1m, 10m),
        Price("claude-haiku-5-5", new DateOnly(2026, 1, 1), 0.1m, 0.125m, 0.2m, 0.01m, 0.5m),
    ];

    public static ModelPrice Price(string model, DateOnly from, decimal input, decimal write5m, decimal write1h, decimal read, decimal output)
        => new()
        {
            Model = model, EffectiveFrom = from, InputPrice = input, CacheWrite5mPrice = write5m,
            CacheWrite1hPrice = write1h, CacheReadPrice = read, OutputPrice = output,
        };

    public List<StoredRow> Stored
    {
        get { lock (_lock) return _rows.ToList(); }
    }

    /// <summary>Adds rows directly, as if reported earlier.</summary>
    public void Add(string sessionId, string userId, string project, params TokenUsageRow[] rows)
    {
        lock (_lock)
            _rows.AddRange(rows.Select(r => new StoredRow
                { SessionId = sessionId, UserId = userId, Project = project, Row = r, ReportedAt = DateTime.UtcNow }));
    }

    public Task<TokenUsageSaveResult> ReplaceSessionAsync(string sessionId, string userId, string project, IReadOnlyList<TokenUsageRow> rows)
    {
        lock (_lock)
        {
            var existing = _rows.Where(r => string.Equals(r.SessionId, sessionId, StringComparison.OrdinalIgnoreCase)).ToList();
            if (existing.Any(r => !string.Equals(r.UserId, userId, StringComparison.OrdinalIgnoreCase)))
                return Task.FromResult(TokenUsageSaveResult.OwnedByOther);
            foreach (var r in existing) _rows.Remove(r);
            _rows.AddRange(rows.Select(r => new StoredRow
                { SessionId = sessionId, UserId = userId, Project = project, Row = r, ReportedAt = DateTime.UtcNow }));
            return Task.FromResult(TokenUsageSaveResult.Saved);
        }
    }

    public Task<IEnumerable<TokenUsageDaily>> QueryAsync(DateOnly from, DateOnly to, string? userId, string? project, string? model)
    {
        lock (_lock)
        {
            var result = _rows
                .Where(s => s.Row.UsageDate >= from && s.Row.UsageDate <= to)
                .Where(s => userId is null || string.Equals(s.UserId, userId, StringComparison.OrdinalIgnoreCase))
                .Where(s => string.IsNullOrEmpty(project) || s.Project.Contains(project, StringComparison.OrdinalIgnoreCase))
                .Where(s => string.IsNullOrEmpty(model) || string.Equals(s.Row.Model, model, StringComparison.OrdinalIgnoreCase))
                .GroupBy(s => (s.UserId, s.Row.UsageDate, s.Project, s.Row.Model))
                .Select(g => new TokenUsageDaily
                {
                    UserId = g.Key.UserId, UsageDate = g.Key.UsageDate, Project = g.Key.Project, Model = g.Key.Model,
                    InputTokens = g.Sum(s => s.Row.InputTokens),
                    CacheWrite5mTokens = g.Sum(s => s.Row.CacheWrite5mTokens),
                    CacheWrite1hTokens = g.Sum(s => s.Row.CacheWrite1hTokens),
                    CacheReadTokens = g.Sum(s => s.Row.CacheReadTokens),
                    OutputTokens = g.Sum(s => s.Row.OutputTokens),
                    CostUsd = g.Sum(s => s.Row.CostUsd),
                })
                .OrderByDescending(d => d.UsageDate)
                .ThenBy(d => d.UserId, StringComparer.Ordinal)
                .ThenBy(d => d.Project, StringComparer.Ordinal)
                .ThenBy(d => d.Model, StringComparer.Ordinal)
                .ToList();
            return Task.FromResult<IEnumerable<TokenUsageDaily>>(result);
        }
    }

    public Task<IEnumerable<ModelPrice>> GetPricesAsync(IEnumerable<string> models)
    {
        var wanted = models.ToHashSet(StringComparer.OrdinalIgnoreCase);
        return Task.FromResult<IEnumerable<ModelPrice>>(Prices.Where(p => wanted.Contains(p.Model)).ToList());
    }

    public Task<IEnumerable<ModelLookup>> GetModelsAsync()
        => Task.FromResult<IEnumerable<ModelLookup>>(Prices
            .Select(p => p.Model).Distinct(StringComparer.OrdinalIgnoreCase).Order(StringComparer.Ordinal)
            .Select(m => new ModelLookup { Model = m }).ToList());
}
