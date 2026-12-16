namespace CMS.API.Repositories;

/// <summary>An INSERT hit a unique key (SQL 2627 / 2601), e.g. two simultaneous creates of the same natural key.</summary>
public class DuplicateKeyException(Exception inner) : Exception("Duplicate key", inner)
{
    public static bool Matches(Microsoft.Data.SqlClient.SqlException ex) => ex.Number is 2627 or 2601;
}
