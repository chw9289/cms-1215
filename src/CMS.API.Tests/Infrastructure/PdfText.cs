using System.Text.RegularExpressions;
using UglyToad.PdfPig;
using UglyToad.PdfPig.Annotations;
using UglyToad.PdfPig.Content;

namespace CMS.API.Tests.Infrastructure;

/// <summary>What a reader can select and search in a PDF, read back with PdfPig.</summary>
public sealed class PdfText
{
    /// <summary>Text of each page, whitespace removed: a wrapped line reads back without its line break, so
    /// compare against <see cref="Squash"/>ed expectations.</summary>
    public required IReadOnlyList<string> Pages { get; init; }
    /// <summary>All pages joined.</summary>
    public required string All { get; init; }
    public required IReadOnlyList<(double Width, double Height)> PageSizes { get; init; }
    /// <summary>Bounding box of every drawn character, per page (PDF points, origin bottom-left).</summary>
    public required IReadOnlyList<IReadOnlyList<Letter>> Letters { get; init; }
    /// <summary>Targets of the link annotations, in page order.</summary>
    public required IReadOnlyList<string> Links { get; init; }

    public static PdfText Read(byte[] pdf)
    {
        using var document = PdfDocument.Open(pdf);
        var pages = document.GetPages().ToList();
        var texts = pages.Select(p => Squash(p.Text)).ToList();
        return new PdfText
        {
            Pages = texts,
            All = string.Concat(texts),
            PageSizes = pages.Select(p => (p.Width, p.Height)).ToList(),
            Letters = pages.Select(p => (IReadOnlyList<Letter>)p.Letters.ToList()).ToList(),
            Links = pages.SelectMany(p => p.GetAnnotations())
                .Where(a => a.Type == AnnotationType.Link)
                .Select(a => a.Action is UglyToad.PdfPig.Actions.UriAction uri ? uri.Uri : "")
                .ToList(),
        };
    }

    public static string Squash(string text) => Regex.Replace(text, @"\s+", "");
}
