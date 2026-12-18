using CMS.API.Data;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.OpenApi.Models;

var builder = WebApplication.CreateBuilder(args);

DapperConfig.RegisterTypeHandlers();

// Logging: console + warnings/errors to logs/cms-<date>.log (see ErrorLog). Unhandled exceptions: GlobalExceptionHandler.
builder.Services.AddErrorLog();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

builder.Services.AddSingleton<IDbConnectionFactory, SqlConnectionFactory>();
builder.Services.AddScoped<IAppRoleRepository, AppRoleRepository>();
builder.Services.AddScoped<IAppUserRepository, AppUserRepository>();
builder.Services.AddScoped<ISysConfigRepository, SysConfigRepository>();
builder.Services.AddSingleton(new PasswordHasher());
builder.Services.AddScoped<DefaultPasswordHasher>();
// Login and change-password: at most PasswordAttemptLimits:PermitLimit attempts per client per window, then 429.
builder.Services.AddPasswordAttemptLimits();
builder.Services.AddScoped<AccessTokenService>();
builder.Services.AddScoped<IPublishStatusRepository, PublishStatusRepository>();
builder.Services.AddScoped<IPartnerRepository, PartnerRepository>();
builder.Services.AddScoped<ICourseGroupRepository, CourseGroupRepository>();
builder.Services.AddScoped<ICourseRepository, CourseRepository>();
builder.Services.AddScoped<IFeaturedPromoItemRepository, FeaturedPromoItemRepository>();
builder.Services.AddScoped<ILookupRepository, LookupRepository>();
builder.Services.AddScoped<IMenuRepository, MenuRepository>();
builder.Services.AddScoped<IApiKeyRepository, ApiKeyRepository>();
builder.Services.AddScoped<ITokenUsageRepository, TokenUsageRepository>();
builder.Services.AddSingleton(TimeProvider.System);

// Course sheet PDF (GET /api/courses/{id}/pdf): fonts loaded once here, so a build without them fails at startup.
CourseSheetFonts.Register();
builder.Services.AddSingleton<CourseSheetPdfRenderer>();
builder.Services.AddOptions<PublicSiteOptions>().BindConfiguration(PublicSiteOptions.Section)
    .ValidateDataAnnotations().ValidateOnStart();

// JWT bearer auth: every endpoint requires a valid token unless marked [AllowAnonymous] (only POST /api/auth/login).
builder.Services.AddHttpContextAccessor();
// API keys (X-Api-Key) only on endpoints that name the scheme: PUT /api/token-usage-reports/{sessionId}.
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer()
    .AddScheme<AuthenticationSchemeOptions, ApiKeyAuthenticationHandler>(ApiKeyAuthentication.SchemeName, null);
builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<IHttpContextAccessor>(JwtBearerSetup.Configure);
builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build())
    .AddPolicy(AuthPolicies.Admin, AuthPolicies.BuildAdminPolicy());

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    // Swagger UI "Authorize" button: paste the accessToken from /api/auth/login.
    var bearer = new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        Description = "accessToken returned by POST /api/auth/login",
        Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" },
    };
    options.AddSecurityDefinition("Bearer", bearer);
    options.AddSecurityRequirement(new OpenApiSecurityRequirement { [bearer] = [] });
    // For PUT /api/token-usage-reports/{sessionId}: a key from 我的 API 金鑰.
    options.AddSecurityDefinition(ApiKeyAuthentication.SchemeName, new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.ApiKey,
        In = ParameterLocation.Header,
        Name = ApiKeyAuthentication.HeaderName,
        Description = "Personal API key (token usage reports only)",
    });
});

const string LocalhostCors = "LocalhostCors";
builder.Services.AddCors(options => options.AddPolicy(LocalhostCors, policy => policy
    .SetIsOriginAllowed(origin => Uri.TryCreate(origin, UriKind.Absolute, out var uri) && uri.IsLoopback)
    .AllowAnyHeader()
    .AllowAnyMethod()));

var app = builder.Build();

app.UseExceptionHandler(); // first, so it catches exceptions from everything after it

app.UseSwagger();
app.UseSwaggerUI(); // served at /swagger

app.UseCors(LocalhostCors);
app.UseAuthentication();
app.UseRateLimiter(); // after authentication: change-password is limited per signed-in user
app.UseAuthorization();
app.MapControllers();

app.Run();

public partial class Program;
