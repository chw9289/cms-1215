using Microsoft.AspNetCore.Authorization;

namespace CMS.API.Services;

/// <summary>Named authorization policies, registered in Program.cs.</summary>
public static class AuthPolicies
{
    /// <summary>Policy name: the caller must hold the <see cref="AdminRole"/> role claim.</summary>
    public const string Admin = "Admin";

    /// <summary>The RoleId that grants admin-only actions (the Angular app's <c>ADMIN_ROLE</c>).</summary>
    public const string AdminRole = "Admin";

    /// <summary>
    /// Authenticated, with a <c>role</c> claim equal to <see cref="AdminRole"/> ignoring case — RoleIds compare
    /// case-insensitively in SQL Server and in the Angular app's <c>hasRole</c>, so "admin" counts too.
    /// Unauthenticated → 401; authenticated without the role → 403.
    /// </summary>
    public static AuthorizationPolicy BuildAdminPolicy()
        => new AuthorizationPolicyBuilder()
            .RequireAuthenticatedUser()
            .RequireAssertion(ctx => ctx.User.FindAll(AccessTokenService.RoleClaim)
                .Any(c => string.Equals(c.Value, AdminRole, StringComparison.OrdinalIgnoreCase)))
            .Build();
}
