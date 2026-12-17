using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Services;

/// <summary>
/// Last-resort handler for exceptions no controller caught: logs the exception with the request it broke
/// (so it reaches the error log file, see <see cref="ErrorLog"/>) and answers 500 problem+json.
/// The response never carries the exception message or stack trace, only the trace id to find it in the log.
/// </summary>
public sealed class GlobalExceptionHandler(ILogger<GlobalExceptionHandler> logger, IProblemDetailsService problemDetails)
    : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken cancellationToken)
    {
        // The client went away mid-request: nothing broke and there is no one to answer.
        if (exception is OperationCanceledException && context.RequestAborted.IsCancellationRequested)
        {
            logger.LogInformation("Request {Method} {Path} was aborted by the client", context.Request.Method, context.Request.Path);
            return true;
        }

        logger.LogError(exception, "Unhandled exception for {Method} {Path} by {User} (trace {TraceId})",
            context.Request.Method,
            context.Request.Path,
            context.User.FindFirst(AccessTokenService.UserIdClaim)?.Value ?? "anonymous",
            context.TraceIdentifier);

        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        return await problemDetails.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = context,
            Exception = exception,
            ProblemDetails = new ProblemDetails
            {
                Status = StatusCodes.Status500InternalServerError,
                Title = "An unexpected error occurred.",
            },
        });
    }
}
