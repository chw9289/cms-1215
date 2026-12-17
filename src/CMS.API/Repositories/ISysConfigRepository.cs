namespace CMS.API.Repositories;

public interface ISysConfigRepository
{
    /// <summary>The raw <c>configValue</c> for <paramref name="configKey"/>, or null when the key does not exist.</summary>
    Task<string?> GetValueAsync(string configKey);
}
