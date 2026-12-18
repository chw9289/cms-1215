namespace CMS.API.Repositories;

/// <summary>LIKE patterns from user input, where every character the user typed matches only itself.</summary>
public static class SqlLike
{
    /// <summary>
    /// "%keyword%" for a keyword search, the keyword trimmed and its LIKE wildcards made literal: a typed % or _ matches
    /// itself, not any text, and a typed [ no longer starts a character class (which matched nothing when unclosed).
    /// </summary>
    public static string Contains(string keyword) => $"%{Escape(keyword.Trim())}%";

    /// <summary>Brackets the wildcard characters, so no ESCAPE clause is needed.</summary>
    public static string Escape(string value)
        => value.Replace("[", "[[]").Replace("%", "[%]").Replace("_", "[_]");
}
