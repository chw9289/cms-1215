using Microsoft.Data.SqlClient;

namespace CMS.API.Repositories;

/// <summary>Turns the SQL errors a concurrent change can cause into exceptions controllers map to 400 / 409.</summary>
internal static class SqlErrors
{
    public static async Task<T> TranslateAsync<T>(Func<Task<T>> write)
    {
        try
        {
            return await write();
        }
        catch (SqlException ex) when (DuplicateKeyException.Matches(ex))
        {
            throw new DuplicateKeyException(ex);
        }
        catch (SqlException ex) when (ex.Number == 547)
        {
            throw new ReferenceMissingException(ex);
        }
    }

    public static Task TranslateAsync(Func<Task> write) => TranslateAsync(async () => { await write(); return 0; });
}
