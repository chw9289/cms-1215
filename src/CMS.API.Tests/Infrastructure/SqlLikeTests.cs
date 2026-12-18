using CMS.API.Repositories;

namespace CMS.API.Tests.Infrastructure;

/// <summary>
/// The keyword pattern of the list searches (courses, partners, course groups, publish statuses, users, roles). The
/// fakes match keywords literally, so these pin the SQL side: SQL Server reads [_] [%] [[] as the literal character.
/// </summary>
public class SqlLikeTests
{
    [Theory]
    [InlineData("AZ-900", "%AZ-900%")]
    [InlineData("  aws  ", "%aws%")]
    [InlineData("A_1", "%A[_]1%")]
    [InlineData("%", "%[%]%")]
    [InlineData("50%_off", "%50[%][_]off%")]
    [InlineData("[新課]", "%[[]新課]%")]
    public void Contains_TrimsAndMakesEveryWildcardLiteral(string keyword, string expected)
        => Assert.Equal(expected, SqlLike.Contains(keyword));
}
