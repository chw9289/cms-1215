using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

namespace CMS.API.Services;

/// <summary>Configuration section <c>PasswordAttemptLimits</c>: how many password attempts a client gets per window.</summary>
public sealed class PasswordAttemptLimitOptions
{
    [Range(1, 100_000)] public int PermitLimit { get; set; } = 10;
    [Range(1, 86_400)] public int WindowSeconds { get; set; } = 60;
}

/// <summary>
/// The rate limit on endpoints that check a password (login, change-password), against password guessing.
/// A fixed window per client: the signed-in user (JWT <c>userId</c>) when there is one, else the client IP. Past the
/// limit the request is not run: 429, a <c>Retry-After</c> header in seconds and <c>{ message }</c>.
/// Limits are kept in memory, per API process. Behind a reverse proxy every client has the proxy's IP unless
/// forwarded headers are set up, so the IP limit would be shared by everyone.
/// </summary>
public static class PasswordAttemptLimits
{
    public const string Section = "PasswordAttemptLimits";
    public const string Policy = "password-attempts";

    public static string TooManyMessage(int seconds)
        => $"嘗試次數過多，請 {seconds.ToString(CultureInfo.InvariantCulture)} 秒後再試 (Too many attempts.)";

    public static IServiceCollection AddPasswordAttemptLimits(this IServiceCollection services)
    {
        services.AddOptions<PasswordAttemptLimitOptions>().BindConfiguration(Section)
            .ValidateDataAnnotations().ValidateOnStart();
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(Policy, http =>
            {
                var limits = http.RequestServices.GetRequiredService<IOptions<PasswordAttemptLimitOptions>>().Value;
                return RateLimitPartition.GetFixedWindowLimiter(PartitionKey(http), _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = limits.PermitLimit,
                    Window = TimeSpan.FromSeconds(limits.WindowSeconds),
                    QueueLimit = 0,
                });
            });
            options.OnRejected = async (context, cancellationToken) =>
            {
                var http = context.HttpContext;
                var seconds = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter)
                    ? Math.Max(1, (int)Math.Ceiling(retryAfter.TotalSeconds))
                    : http.RequestServices.GetRequiredService<IOptions<PasswordAttemptLimitOptions>>().Value.WindowSeconds;
                http.Response.Headers.RetryAfter = seconds.ToString(CultureInfo.InvariantCulture);
                await http.Response.WriteAsJsonAsync(new { message = TooManyMessage(seconds) }, cancellationToken);
            };
        });
        return services;
    }

    /// <summary><c>user:&lt;userId&gt;</c> when signed in (UserId matched case-insensitively, like the DB), else <c>ip:&lt;address&gt;</c>.</summary>
    public static string PartitionKey(HttpContext http)
    {
        var userId = http.User.FindFirst(AccessTokenService.UserIdClaim)?.Value;
        return string.IsNullOrEmpty(userId)
            ? $"ip:{http.Connection.RemoteIpAddress?.ToString() ?? "unknown"}"
            : $"user:{userId.ToLowerInvariant()}";
    }
}
