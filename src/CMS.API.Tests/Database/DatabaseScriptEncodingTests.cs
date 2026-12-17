using System.Runtime.CompilerServices;

namespace CMS.API.Tests.Database;

/// <summary>
/// database/*.sql must be UTF-8 with a byte-order mark. Without one, sqlcmd reads the file in the system code page
/// (Big5 on a zh-TW machine): the Chinese seed text is garbled, and menu.sql has even reported success with no rows.
/// </summary>
public class DatabaseScriptEncodingTests
{
    private static readonly byte[] Utf8Bom = [0xEF, 0xBB, 0xBF];

    // From this source file's path, so it works wherever the build output goes (--artifacts-path included).
    private static string DatabaseFolder([CallerFilePath] string thisFile = "")
        => Path.GetFullPath(Path.Combine(Path.GetDirectoryName(thisFile)!, "..", "..", "..", "database"));

    public static TheoryData<string> Scripts()
    {
        var data = new TheoryData<string>();
        foreach (var path in Directory.GetFiles(DatabaseFolder(), "*.sql").Order())
            data.Add(Path.GetFileName(path));
        return data;
    }

    [Fact]
    public void ScriptsAreFound() => Assert.NotEmpty(Scripts());

    [Theory]
    [MemberData(nameof(Scripts))]
    public void Script_IsUtf8WithBom(string file)
    {
        var bytes = File.ReadAllBytes(Path.Combine(DatabaseFolder(), file));

        Assert.True(bytes.AsSpan().StartsWith(Utf8Bom),
            $"database/{file} has no UTF-8 byte-order mark: save it as \"UTF-8 with BOM\".");
        // The rest must also decode as UTF-8, or the BOM would label the wrong encoding.
        new System.Text.UTF8Encoding(encoderShouldEmitUTF8Identifier: true, throwOnInvalidBytes: true).GetString(bytes);
    }
}
