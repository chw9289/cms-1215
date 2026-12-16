namespace CMS.API.Services;

/// <summary>
/// New-password complexity: at least <see cref="MinLength"/> characters and at least 3 of the 4 classes
/// ASCII uppercase / ASCII lowercase / digit 0-9 / symbol (printable ASCII punctuation, e.g. <c>!@#$%</c>).
/// Other characters (spaces, non-ASCII) are allowed but count toward no class.
/// Mirrored by <c>isPasswordComplex</c> in the Angular change-password form.
/// </summary>
public static class PasswordPolicy
{
    public const int MinLength = 8;
    public const int MinClasses = 3;

    public const string ComplexityMessage =
        "密碼長度至少需 8 碼，且內容須至少包含四種字元的其中三種：大寫英文／小寫英文／數字／符號 " +
        "(Password must be at least 8 characters and contain at least 3 of the 4 classes: " +
        "uppercase / lowercase / digit / symbol.)";

    public static bool IsComplex(string? password)
    {
        if (password is null || password.Length < MinLength) return false;
        var classes = 0;
        if (password.Any(char.IsAsciiLetterUpper)) classes++;
        if (password.Any(char.IsAsciiLetterLower)) classes++;
        if (password.Any(char.IsAsciiDigit)) classes++;
        if (password.Any(IsSymbol)) classes++;
        return classes >= MinClasses;
    }

    /// <summary>Printable ASCII that is neither a letter, a digit nor a space: <c>!"#$%&amp;'()*+,-./:;&lt;=&gt;?@[\]^_`{|}~</c>.</summary>
    private static bool IsSymbol(char c) => c is > ' ' and <= '~' && !char.IsAsciiLetterOrDigit(c);
}
