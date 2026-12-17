using PdfSharp.Fonts;

namespace CMS.API.Services;

/// <summary>
/// The course sheet's fonts: Noto Sans TC regular and bold, embedded in this assembly (Fonts/*.ttf), so the PDF
/// never depends on fonts installed on the server. PDFsharp keeps one font resolver per process.
/// </summary>
public static class CourseSheetFonts
{
    public const string Family = "Noto Sans TC";

    private static readonly object Gate = new();
    private static bool _registered;

    /// <summary>Loads both fonts and hands them to PDFsharp. Called once at startup (Program.cs), so a build
    /// without the fonts fails there and not on a customer's PDF; later calls do nothing.</summary>
    public static void Register()
    {
        lock (Gate)
        {
            if (_registered) return;
            GlobalFontSettings.FontResolver = new Resolver(Load("NotoSansTC-Regular.ttf"), Load("NotoSansTC-Bold.ttf"));
            _registered = true;
        }
    }

    private static byte[] Load(string file)
    {
        var name = $"CMS.API.Fonts.{file}";
        using var stream = typeof(CourseSheetFonts).Assembly.GetManifestResourceStream(name)
            ?? throw new InvalidOperationException($"Font resource {name} is missing from the CMS.API assembly.");
        using var buffer = new MemoryStream();
        stream.CopyTo(buffer);
        return buffer.ToArray();
    }

    /// <summary>Every family name resolves to Noto Sans TC: there is no other font to fall back to.</summary>
    private sealed class Resolver(byte[] regular, byte[] bold) : IFontResolver
    {
        private const string RegularFace = "NotoSansTC#Regular";
        private const string BoldFace = "NotoSansTC#Bold";

        public FontResolverInfo ResolveTypeface(string familyName, bool isBold, bool isItalic)
            => new(isBold ? BoldFace : RegularFace);

        public byte[] GetFont(string faceName) => faceName == BoldFace ? bold : regular;
    }
}
