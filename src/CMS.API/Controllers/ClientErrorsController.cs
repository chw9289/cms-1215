using System.Text.RegularExpressions;
using CMS.API.Models;
using CMS.API.Services;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>
/// Writes errors reported by the Angular app to the API log (and so the error log file, see <see cref="ErrorLog"/>).
/// Requires a signed-in user like every other endpoint, so errors before login stay in the browser console only.
/// </summary>
[ApiController]
[Route("api/client-errors")]
public partial class ClientErrorsController(ILogger<ClientErrorsController> logger) : ControllerBase
{
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public IActionResult Report([FromBody] ClientErrorReport report)
    {
        logger.LogError("Client error at {ClientUrl} by {User}: {ClientMessage}{NewLine}{ClientStack}",
            OneLine(report.Url, ClientErrorReport.MaxUrlLength),
            User.FindFirst(AccessTokenService.UserIdClaim)?.Value,
            OneLine(report.Message, ClientErrorReport.MaxMessageLength),
            Environment.NewLine,
            Indented(report.Stack, ClientErrorReport.MaxStackLength));
        return NoContent();
    }

    // The text comes from the browser: keep it from starting a line of its own, which could pass for a log entry.
    private static string OneLine(string? value, int max) => LineBreaks().Replace(Cut(value, max), " ");

    private static string Indented(string? value, int max) => "    " + LineBreaks().Replace(Cut(value, max), Environment.NewLine + "    ");

    private static string Cut(string? value, int max)
        => value is null ? "" : value.Length <= max ? value : value[..max] + "…(truncated)";

    [GeneratedRegex(@"\r\n|\r|\n|\u2028|\u2029")]
    private static partial Regex LineBreaks();
}
