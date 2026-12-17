using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>
/// PUT /api/auth/profile body. Deliberately has only UserName: the user is identified by the JWT,
/// so any userId / roleIds / isActive sent in the body is not bound and has no effect.
/// </summary>
public class ProfileUpdateRequest
{
    /// <summary>Trimmed by the server; blank after trimming is rejected (400).</summary>
    [Required, StringLength(200)]
    public string? UserName { get; set; }
}
