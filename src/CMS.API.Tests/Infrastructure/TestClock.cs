namespace CMS.API.Tests.Infrastructure;

/// <summary>
/// The API's <see cref="TimeProvider"/> in tests (see <see cref="CmsApiFactory.Clock"/>): real time until a test
/// pins it, so tests that don't care keep running on the real clock.
/// </summary>
public class TestClock : TimeProvider
{
    private DateTimeOffset? _now;

    public override DateTimeOffset GetUtcNow() => _now ?? System.GetUtcNow();

    public void SetUtcNow(DateTimeOffset now) => _now = now.ToUniversalTime();

    /// <summary>Pins the clock to <paramref name="date"/> in Taipei (UTC+8), at noon unless <paramref name="time"/> is given.</summary>
    public void SetTaipeiNow(DateOnly date, TimeOnly? time = null)
        => SetUtcNow(new DateTimeOffset(date.ToDateTime(time ?? new TimeOnly(12, 0)), TimeSpan.FromHours(8)));

    public void Reset() => _now = null;
}
