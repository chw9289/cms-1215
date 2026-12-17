namespace CMS.API.Models;

/// <summary>
/// GET /api/menu-groups/mine: the signed-in user's current roles (read from the database on this request, so
/// a demotion or promotion shows without signing in again) and the menu those roles may see.
/// </summary>
public class UserMenu
{
    public List<string> Roles { get; set; } = [];
    public List<UserMenuGroup> Groups { get; set; } = [];
}
