using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CMS.API.Tests.Infrastructure;

/// <summary>Hosts the real API pipeline with the database-backed repositories swapped for in-memory fakes.</summary>
public class CmsApiFactory : WebApplicationFactory<Program>
{
    /// <summary>
    /// false (default): every request is signed in via <see cref="TestAuthHandler"/>.
    /// true: the real JWT bearer pipeline runs, so requests need a token from /api/auth/login.
    /// </summary>
    public bool UseRealJwt { get; init; }

    public FakeAppRoleRepository AppRoles { get; } = new();
    public FakeAppUserRepository AppUsers { get; } = new();
    public FakeSysConfigRepository SysConfig { get; } = new();
    public FakePublishStatusRepository PublishStatuses { get; } = new();
    public FakePartnerRepository Partners { get; } = new();
    public FakeCourseGroupRepository CourseGroups { get; } = new();
    public FakeCourseRepository Courses { get; }
    public FakeFeaturedPromoItemRepository FeaturedPromoItems { get; } = new();
    public FakeMenuRepository Menu { get; } = new();
    public FakeApiKeyRepository ApiKeys { get; } = new();
    public FakeTokenUsageRepository TokenUsage { get; } = new();

    /// <summary>The API's password hasher, with few iterations so tests stay fast (the format is the same).</summary>
    public PasswordHasher Hasher { get; } = new(iterations: 1_000);

    /// <summary>Password attempts per client per minute; high so only tests about the limit reach it.</summary>
    public int PasswordAttemptLimit { get; init; } = 10_000;

    /// <summary>The API's TimeProvider: real time unless a test pins it.</summary>
    public TestClock Clock { get; } = new();

    /// <summary>Where this factory's error log goes (a fresh temp folder, deleted on dispose), never src/CMS.API/logs.</summary>
    public string ErrorLogDirectory { get; } = Path.Combine(Path.GetTempPath(), "cms-api-tests", Guid.NewGuid().ToString("N"));

    public CmsApiFactory()
    {
        Courses = new FakeCourseRepository(Partners, CourseGroups, PublishStatuses);
        AppRoles.RoleDeleted = Menu.RemoveRole; // FK_AppRoleMenuItem_AppRole ON DELETE CASCADE
        AppRoles.IsActiveUser = AppUsers.IsActiveUser;  // Admin guard: the role's users must include an active one
        AppRoles.UserExists = AppUsers.UserExists;      // FK_AppUserRole_AppUser
        AppUsers.RoleExists = AppRoles.RoleExists;      // FK_AppUserRole_AppRole
        // FK_AppUserApiKey_AppUser / FK_TokenUsage_AppUser (no cascade): a user with keys (revoked ones too) or usage stays.
        AppUsers.IsReferenced = userId =>
            ApiKeys.Rows.Any(k => string.Equals(k.UserId, userId, StringComparison.OrdinalIgnoreCase))
            || TokenUsage.Stored.Any(u => string.Equals(u.UserId, userId, StringComparison.OrdinalIgnoreCase));
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ErrorLog:Path", Path.Combine(ErrorLogDirectory, "cms-.log"));
        builder.UseSetting($"{PasswordAttemptLimits.Section}:PermitLimit", PasswordAttemptLimit.ToString());
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<IAppRoleRepository>();
            services.AddSingleton<IAppRoleRepository>(AppRoles);
            services.RemoveAll<IAppUserRepository>();
            services.AddSingleton<IAppUserRepository>(AppUsers);
            services.RemoveAll<ISysConfigRepository>();
            services.AddSingleton<ISysConfigRepository>(SysConfig);
            services.RemoveAll<IPublishStatusRepository>();
            services.AddSingleton<IPublishStatusRepository>(PublishStatuses);
            services.RemoveAll<IPartnerRepository>();
            services.AddSingleton<IPartnerRepository>(Partners);
            services.RemoveAll<ICourseGroupRepository>();
            services.AddSingleton<ICourseGroupRepository>(CourseGroups);
            services.RemoveAll<ICourseRepository>();
            services.AddSingleton<ICourseRepository>(Courses);
            services.RemoveAll<IFeaturedPromoItemRepository>();
            services.AddSingleton<IFeaturedPromoItemRepository>(FeaturedPromoItems);
            services.RemoveAll<IMenuRepository>();
            services.AddSingleton<IMenuRepository>(Menu);
            services.RemoveAll<IApiKeyRepository>();
            services.AddSingleton<IApiKeyRepository>(ApiKeys);
            services.RemoveAll<ITokenUsageRepository>();
            services.AddSingleton<ITokenUsageRepository>(TokenUsage);
            services.RemoveAll<PasswordHasher>();
            services.AddSingleton(Hasher);
            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(Clock);
            services.RemoveAll<ILookupRepository>();
            services.AddSingleton<ILookupRepository>(
                new FakeLookupRepository(AppRoles, PublishStatuses, Partners, CourseGroups, Courses));
        });
        if (!UseRealJwt)
        {
            // ConfigureTestServices runs after Program.cs, so these defaults win over JwtBearer.
            builder.ConfigureTestServices(services => services
                .AddAuthentication(TestAuthHandler.SchemeName)
                .AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { }));
        }
    }

    /// <summary>Whether <paramref name="password"/> is the stored password of the user with <paramref name="pkid"/>.</summary>
    public bool HasPassword(int pkid, string password)
        => Hasher.Verify(AppUsers.GetPasswordHash(pkid) ?? "", password) != PasswordCheck.Failed;

    /// <summary>Everything written to the error log file so far ("" if nothing was).</summary>
    public string ReadErrorLog()
    {
        if (!Directory.Exists(ErrorLogDirectory)) return "";
        // The logger still holds the file open, so share it for writing.
        return string.Concat(Directory.GetFiles(ErrorLogDirectory, "cms-*.log").Select(f =>
        {
            using var stream = new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
            return new StreamReader(stream).ReadToEnd();
        }));
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();  // disposes the host and with it the logger, which releases the log file
        try { Directory.Delete(ErrorLogDirectory, recursive: true); }
        catch (IOException) { }  // already gone, or a derived factory still holds the file: temp, so leave it
    }
}
