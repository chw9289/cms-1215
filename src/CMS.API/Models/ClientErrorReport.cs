using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>POST /api/client-errors body: an error the Angular app could not handle (sent by its GlobalErrorHandler).
/// Over-long values are cut, not rejected, so a huge stack trace still gets logged.</summary>
public class ClientErrorReport
{
    public const int MaxMessageLength = 2000;
    public const int MaxStackLength = 8000;
    public const int MaxUrlLength = 2000;

    [Required]
    public string Message { get; set; } = "";
    public string? Stack { get; set; }
    /// <summary>The Angular route the user was on.</summary>
    public string? Url { get; set; }
}
