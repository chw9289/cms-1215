using System.Globalization;
using System.Text;
using CMS.API.Models;
using PdfSharp;
using PdfSharp.Drawing;
using PdfSharp.Fonts;
using PdfSharp.Pdf;
using QRCoder;

namespace CMS.API.Services;

/// <summary>The PDF and the characters the font could not draw (each shown as □ in the PDF).</summary>
public sealed record CourseSheetPdf(byte[] Content, IReadOnlyList<string> UnsupportedCharacters);

/// <summary>
/// Draws a <see cref="CourseSheet"/> as an A4 PDF with real, selectable text. Layout only: it has no database
/// access and never sees <see cref="Course"/>.
/// PDFsharp draws single lines, so wrapping (Chinese has no spaces to break at) and page breaks are done here.
/// </summary>
public sealed class CourseSheetPdfRenderer
{
    /// <summary>Drawn in place of a character Noto Sans TC lacks, so it is never a silent blank.</summary>
    public const string MissingGlyph = "□";

    public const double Margin = 48;
    private const double FooterHeight = 30;
    private const double BodySize = 10.5;
    private const double BodyLine = 16.5;
    private const double QrSize = 84;

    private static readonly XBrush Ink = new XSolidBrush(XColor.FromArgb(0x1F, 0x29, 0x37));
    private static readonly XBrush Muted = new XSolidBrush(XColor.FromArgb(0x6B, 0x72, 0x80));
    private static readonly XBrush Accent = new XSolidBrush(XColor.FromArgb(0x1D, 0x4E, 0x89));
    private static readonly XColor RuleColor = XColor.FromArgb(0xD1, 0xD5, 0xDB);

    // Line-breaking rules for Chinese text: never start a line with the first set, never end one with the second.
    private const string NoLineStart = "，。、；：！？）」』】》〉〕｝％…‥·・ー々”’,.;:!?)]}%";
    private const string NoLineEnd = "（「『【《〈〔｛“‘([{";

    public CourseSheetPdfRenderer() => CourseSheetFonts.Register();

    public CourseSheetPdf Render(CourseSheet sheet)
    {
        using var document = new PdfDocument();
        document.Info.Title = sheet.Title;
        document.Info.Creator = "CMS";

        var run = new Run(document);
        run.Draw(sheet);

        using var buffer = new MemoryStream();
        document.Save(buffer);
        return new CourseSheetPdf(buffer.ToArray(), run.Unsupported);
    }

    /// <summary>One rendering: the current page, the cursor and the fonts.</summary>
    private sealed class Run(PdfDocument document)
    {
        private readonly XFont _title = new(CourseSheetFonts.Family, 20, XFontStyleEx.Bold);
        private readonly XFont _subtitle = new(CourseSheetFonts.Family, 12);
        private readonly XFont _heading = new(CourseSheetFonts.Family, 12.5, XFontStyleEx.Bold);
        private readonly XFont _body = new(CourseSheetFonts.Family, BodySize);
        private readonly XFont _factValue = new(CourseSheetFonts.Family, 13, XFontStyleEx.Bold);
        private readonly XFont _small = new(CourseSheetFonts.Family, 9);

        private readonly Dictionary<(XFont Font, string Text), double> _widths = [];
        private readonly List<string> _unsupported = [];
        private readonly List<PdfPage> _pages = [];
        private XGraphics? _g;
        private double _y;
        private double _width;   // of the text column
        private double _bottom;  // lowest y content may reach

        public IReadOnlyList<string> Unsupported => _unsupported;

        private XGraphics G => _g ?? throw new InvalidOperationException("No page yet.");

        public void Draw(CourseSheet sheet)
        {
            NewPage();

            Text(sheet.Title, _title, Ink, 28);
            if (sheet.OfficialTitle is { } official) Text(official, _subtitle, Muted, 18);
            if (sheet.PartnerName is { } partner) Text($"原廠　{partner}", _body, Muted, BodyLine);
            _y += 8;
            Rule();
            _y += 12;

            Facts(sheet);

            Section("課程目標", sheet.Objective);
            Section("適合對象", sheet.Target);
            Section("預備知識", sheet.Prerequisites);
            Section("教材", sheet.Material);
            Section("課程大綱", sheet.Outline);
            Section("相關認證／考試", sheet.TowardCertOrExam);

            QrCode(sheet.PublicUrl);
            _g?.Dispose();
            _g = null;

            Footers(sheet.GeneratedOn);
        }

        private void NewPage()
        {
            _g?.Dispose();
            var page = document.AddPage();
            page.Size = PageSize.A4;
            _pages.Add(page);
            _g = XGraphics.FromPdfPage(page);
            _y = Margin;
            _width = page.Width.Point - 2 * Margin;
            _bottom = page.Height.Point - Margin - FooterHeight;
        }

        /// <summary>Starts a new page unless <paramref name="height"/> still fits on this one.</summary>
        private void Need(double height)
        {
            if (_y + height > _bottom) NewPage();
        }

        private void Rule()
            => G.DrawLine(new XPen(RuleColor, 0.75), Margin, _y, Margin + _width, _y);

        /// <summary>時數 / 定價 / 點數 side by side; the ones the course lacks are left out.</summary>
        private void Facts(CourseSheet sheet)
        {
            var facts = new List<(string Label, string Value)>();
            if (sheet.Hour is { } hour) facts.Add(("時數", $"{hour.ToString(CultureInfo.InvariantCulture)} 小時"));
            if (sheet.ListPrice is { } price) facts.Add(("定價", price.ToString("#,0.##", CultureInfo.InvariantCulture)));
            if (sheet.LearningCredit is { } credit) facts.Add(("點數", credit.ToString("#,0.##", CultureInfo.InvariantCulture)));
            if (facts.Count == 0) return;

            const double labelLine = 13, valueLine = 20;
            Need(labelLine + valueLine);
            var column = _width / 3;
            for (var i = 0; i < facts.Count; i++)
            {
                var x = Margin + i * column;
                G.DrawString(facts[i].Label, _small, Muted, new XRect(x, _y, column, labelLine), XStringFormats.TopLeft);
                G.DrawString(facts[i].Value, _factValue, Ink, new XRect(x, _y + labelLine, column, valueLine), XStringFormats.TopLeft);
            }
            _y += labelLine + valueLine + 10;
            Rule();
            _y += 12;
        }

        private void Section(string heading, string? text)
        {
            if (text is null) return;
            Need(20 + BodyLine);  // a heading is never the last line of a page
            Text(heading, _heading, Accent, 20);
            Text(text, _body, Ink, BodyLine);
            _y += 12;
        }

        /// <summary>Draws text as plain text: line breaks kept, long lines wrapped, nothing interpreted as markup.</summary>
        private void Text(string text, XFont font, XBrush brush, double lineHeight)
        {
            foreach (var paragraph in Clean(text, font).Split('\n'))
            {
                if (paragraph.Trim().Length == 0)
                {
                    _y += lineHeight / 2;
                    continue;
                }
                foreach (var line in Wrap(paragraph, font, _width))
                {
                    Need(lineHeight);
                    G.DrawString(line, font, brush, new XRect(Margin, _y, _width, lineHeight), XStringFormats.TopLeft);
                    _y += lineHeight;
                }
            }
        }

        /// <summary>QR code of the public course page (also a clickable link), with a caption beside it.</summary>
        private void QrCode(string url)
        {
            Need(QrSize + 8);
            _y += 8;
            using var generator = new QRCodeGenerator();
            using var data = generator.CreateQrCode(url, QRCodeGenerator.ECCLevel.M);
            var modules = data.ModuleMatrix;  // includes the quiet zone
            var cell = QrSize / modules.Count;
            for (var row = 0; row < modules.Count; row++)
            {
                for (var col = 0; col < modules.Count; col++)
                {
                    if (!modules[row][col]) continue;
                    var start = col;
                    while (col + 1 < modules.Count && modules[row][col + 1]) col++;
                    // A hair wider and taller than the cell, so viewers show no seams between dark cells.
                    G.DrawRectangle(XBrushes.Black, Margin + start * cell, _y + row * cell, (col - start + 1) * cell + 0.05, cell + 0.05);
                }
            }
            var box = new XRect(Margin, _y, QrSize, QrSize);
            _pages[^1].AddWebLink(new PdfRectangle(G.Transformer.WorldToDefaultPage(box)), url);

            var textX = Margin + QrSize + 12;
            G.DrawString("課程網頁", _heading, Accent, new XRect(textX, _y + 22, _width - QrSize - 12, 20), XStringFormats.TopLeft);
            G.DrawString("掃描 QR Code 前往課程網頁", _body, Muted, new XRect(textX, _y + 44, _width - QrSize - 12, BodyLine), XStringFormats.TopLeft);
            _y += QrSize;
        }

        /// <summary>製表日期 and "page / pages" on every page; drawn last, once the page count is known.</summary>
        private void Footers(DateOnly generatedOn)
        {
            for (var i = 0; i < _pages.Count; i++)
            {
                using var g = XGraphics.FromPdfPage(_pages[i]);
                var top = _pages[i].Height.Point - Margin - FooterHeight + 8;
                g.DrawLine(new XPen(RuleColor, 0.75), Margin, top, Margin + _width, top);
                var line = new XRect(Margin, top + 4, _width, 12);
                g.DrawString($"製表日期 {generatedOn:yyyy-MM-dd}", _small, Muted, line, XStringFormats.TopLeft);
                g.DrawString($"{i + 1} / {_pages.Count}", _small, Muted, line, XStringFormats.TopRight);
            }
        }

        /// <summary>Normalises line breaks and spaces, drops invisible characters, and swaps every character the font
        /// lacks for <see cref="MissingGlyph"/> (remembering it).</summary>
        private string Clean(string text, XFont font)
        {
            var result = new StringBuilder(text.Length);
            foreach (var rune in text.ReplaceLineEndings("\n").EnumerateRunes())
            {
                if (rune.Value == '\n') result.Append('\n');
                else if (rune.Value == '\t') result.Append("    ");
                else if (rune.Value == 0xA0) result.Append(' ');
                else if (IsInvisible(rune)) continue;
                else if (GlyphHelper.GlyphIndexFromCodePoint(rune.Value, font) != 0) result.Append(rune.ToString());
                else
                {
                    var character = rune.ToString();
                    if (!_unsupported.Contains(character)) _unsupported.Add(character);
                    result.Append(MissingGlyph);
                }
            }
            return result.ToString();
        }

        /// <summary>Control and format characters (zero-width space, BOM, …), variation selectors and lone surrogates.</summary>
        private static bool IsInvisible(Rune rune)
            => Rune.GetUnicodeCategory(rune) is UnicodeCategory.Control or UnicodeCategory.Format or UnicodeCategory.Surrogate
               || rune.Value is >= 0xFE00 and <= 0xFE0F or >= 0xE0100 and <= 0xE01EF;

        private double Measure(string text, XFont font)
        {
            if (!_widths.TryGetValue((font, text), out var width))
                _widths[(font, text)] = width = G.MeasureString(text, font).Width;
            return width;
        }

        /// <summary>Greedy line breaking of one paragraph. Leading spaces (outline indentation) are kept; the spaces
        /// a break falls on are dropped.</summary>
        private List<string> Wrap(string paragraph, XFont font, double maxWidth)
        {
            var lines = new List<string>();
            var line = new StringBuilder();
            double lineWidth = 0;
            var hasInk = false;  // the line holds more than indentation

            void Flush()
            {
                lines.Add(line.ToString().TrimEnd());
                line.Clear();
                lineWidth = 0;
                hasInk = false;
            }

            foreach (var unit in Units(paragraph))
            {
                var isSpace = unit is " " or "\u3000";
                var width = Measure(unit, font);
                if (lineWidth + width <= maxWidth)
                {
                    line.Append(unit);
                    lineWidth += width;
                    hasInk |= !isSpace;
                    continue;
                }
                if (isSpace)
                {
                    if (hasInk) Flush();  // the break falls on this space
                    continue;
                }
                if (hasInk) Flush();
                else { line.Clear(); lineWidth = 0; }  // indentation alone filled the line: drop it

                if (width <= maxWidth)
                {
                    line.Append(unit);
                    lineWidth = width;
                    hasInk = true;
                    continue;
                }
                // Wider than a whole line (a long URL, say): break it between characters.
                foreach (var rune in unit.EnumerateRunes())
                {
                    var character = rune.ToString();
                    var characterWidth = Measure(character, font);
                    if (lineWidth + characterWidth > maxWidth && line.Length > 0) Flush();
                    line.Append(character);
                    lineWidth += characterWidth;
                    hasInk = true;
                }
            }
            if (line.Length > 0 && hasInk) Flush();
            return lines;
        }

        /// <summary>Splits a paragraph into pieces a line may break between: single spaces, single CJK characters and
        /// whole words of other scripts, with punctuation glued to the neighbour it must stay with.</summary>
        private static List<string> Units(string paragraph)
        {
            var units = new List<string>();
            var word = new StringBuilder();

            void Add(string atom)
            {
                var gluable = units.Count > 0 && units[^1] != " ";
                if (gluable && (NoLineStart.Contains(atom[0]) || NoLineEnd.Contains(units[^1][^1]))) units[^1] += atom;
                else units.Add(atom);
            }

            void FlushWord()
            {
                if (word.Length == 0) return;
                Add(word.ToString());
                word.Clear();
            }

            foreach (var rune in paragraph.EnumerateRunes())
            {
                if (rune.Value is ' ' or 0x3000)
                {
                    FlushWord();
                    units.Add(rune.Value == ' ' ? " " : "\u3000");
                }
                else if (IsCjk(rune))
                {
                    FlushWord();
                    Add(rune.ToString());
                }
                else word.Append(rune.ToString());
            }
            FlushWord();
            return units;
        }

        /// <summary>Characters written without spaces between them: CJK ideographs, kana, bopomofo, CJK and
        /// full-width punctuation.</summary>
        private static bool IsCjk(Rune rune)
            => rune.Value is >= 0x2E80 and <= 0x9FFF or >= 0xF900 and <= 0xFAFF or >= 0xFE30 and <= 0xFE4F
                or >= 0xFF00 and <= 0xFFEF or >= 0x20000 and <= 0x3FFFF;
    }
}
