using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using CMS.API.Tests.Infrastructure;

namespace CMS.API.Tests.ErrorHandling;

/// <summary>POST /api/client-errors: errors reported by the Angular app go to the error log file.</summary>
public class ClientErrorsControllerTests : IDisposable
{
    private const string Url = "/api/client-errors";
    private readonly CmsApiFactory _factory = new();
    private readonly HttpClient _client;

    public ClientErrorsControllerTests() => _client = _factory.CreateClient();

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private static ClientErrorReport Report(string message, string? stack = null, string? url = "/app-roles/3")
        => new() { Message = message, Stack = stack, Url = url };

    private string[] LogLines() => _factory.ReadErrorLog().Split(Environment.NewLine);

    [Fact]
    public async Task Report_Returns204_AndLogsErrorWithUserUrlAndStack()
    {
        var res = await _client.PostAsJsonAsync(Url, Report(
            "TypeError: Cannot read properties of undefined (reading 'roleName')",
            "TypeError: Cannot read properties of undefined\n    at AppRoleDetail.ngOnInit (main.js:1:2)"));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var log = _factory.ReadErrorLog();
        Assert.Contains("[ERR] CMS.API.Controllers.ClientErrorsController: Client error at /app-roles/3 by test-user: " +
                        "TypeError: Cannot read properties of undefined (reading 'roleName')", log);
        Assert.Contains("    at AppRoleDetail.ngOnInit (main.js:1:2)", log);
    }

    [Fact]
    public async Task Report_KeepsBrowserTextFromStartingItsOwnLogLine()
    {
        const string forged = "2026-01-01 00:00:00.000 +08:00 [ERR] Fake entry";
        var res = await _client.PostAsJsonAsync(Url, Report($"boom\n{forged}", stack: $"line1\r\n{forged}", url: $"/x\r{forged}"));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var lines = LogLines();
        Assert.Contains(lines, l => l.Contains("Client error at /x " + forged) && l.Contains($"boom {forged}"));
        Assert.Contains($"    {forged}", lines);
        Assert.DoesNotContain(lines, l => l.StartsWith(forged));
    }

    [Fact]
    public async Task Report_TreatsUnicodeLineAndParagraphSeparatorsAsLineBreaks()
    {
        var res = await _client.PostAsJsonAsync(Url, Report("a\u2028b\u2029c", stack: "s1\u2028s2", url: "/u\u2029v"));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var log = _factory.ReadErrorLog();
        Assert.Contains("Client error at /u v by test-user: a b c", log);
        Assert.Contains("s1" + Environment.NewLine + "    s2", log);
        Assert.DoesNotContain('\u2028', log);
        Assert.DoesNotContain('\u2029', log);
    }

    [Fact]
    public async Task Report_CutsOverLongValues()
    {
        var res = await _client.PostAsJsonAsync(Url, Report(new string('m', 5000), stack: new string('s', 20000)));

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var log = _factory.ReadErrorLog();
        Assert.Contains(new string('m', ClientErrorReport.MaxMessageLength) + "…(truncated)", log);
        Assert.DoesNotContain(new string('m', ClientErrorReport.MaxMessageLength + 1), log);
        Assert.Contains(new string('s', ClientErrorReport.MaxStackLength) + "…(truncated)", log);
        Assert.DoesNotContain(new string('s', ClientErrorReport.MaxStackLength + 1), log);
    }

    [Fact]
    public async Task Report_WithoutMessage_Returns400_AndLogsNothing()
    {
        var res = await _client.PostAsJsonAsync(Url, new { stack = "at x" });

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.DoesNotContain("Client error", _factory.ReadErrorLog());
    }

    [Fact]
    public async Task Report_WithoutToken_Returns401_AndLogsNothing()
    {
        await using var factory = new CmsApiFactory { UseRealJwt = true };
        var res = await factory.CreateClient().PostAsJsonAsync(Url, Report("boom"));

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        Assert.DoesNotContain("Client error", factory.ReadErrorLog());
    }
}
