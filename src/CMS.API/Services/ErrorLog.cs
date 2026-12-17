using Serilog;
using Serilog.Events;

namespace CMS.API.Services;

/// <summary>
/// Logging setup: Serilog writes every event to the console and warnings and errors to a daily rolling file.
/// Configuration: <c>Serilog:MinimumLevel</c> (levels) and <c>ErrorLog:Path</c> / <c>ErrorLog:RetainedFileCountLimit</c>
/// (the file). A relative path is resolved against the content root (<c>src/CMS.API</c>), not the working directory.
/// </summary>
public static class ErrorLog
{
    public const string DefaultPath = "logs/cms-.log";   // rolls to logs/cms-20261217.log
    public const int DefaultRetainedFileCountLimit = 30;

    public static IServiceCollection AddErrorLog(this IServiceCollection services) => services.AddSerilog((sp, log) =>
    {
        var config = sp.GetRequiredService<IConfiguration>();
        var env = sp.GetRequiredService<IHostEnvironment>();
        var path = Path.Combine(env.ContentRootPath, config["ErrorLog:Path"] ?? DefaultPath);

        log.ReadFrom.Configuration(config)
            // GlobalExceptionHandler logs unhandled exceptions with more context; .NET 9 has no switch to stop the
            // middleware logging the same exception again, so silence its category instead.
            .MinimumLevel.Override("Microsoft.AspNetCore.Diagnostics.ExceptionHandlerMiddleware", LogEventLevel.Fatal)
            .Enrich.FromLogContext()
            .WriteTo.Console()
            .WriteTo.File(
                path,
                restrictedToMinimumLevel: LogEventLevel.Warning,
                rollingInterval: RollingInterval.Day,
                retainedFileCountLimit: config.GetValue("ErrorLog:RetainedFileCountLimit", DefaultRetainedFileCountLimit),
                shared: true,
                outputTemplate: "{Timestamp:yyyy-MM-dd HH:mm:ss.fff zzz} [{Level:u3}] {SourceContext}: {Message:lj}{NewLine}{Exception}");
    },
    // Each host keeps its own logger instead of sharing the static Log.Logger (tests run several hosts at once).
    preserveStaticLogger: true);
}
