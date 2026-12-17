using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>
/// 選單項目 — write DTO for create / update. DisplayOrder is not set here: a new item, or an item moved to another
/// group, goes last in its group; reorder moves it.
/// </summary>
public class MenuItemRequest
{
    public int MenuGroupPkid { get; set; }

    [Required(ErrorMessage = MenuMessages.LabelZhRequired), StringLength(100, ErrorMessage = MenuMessages.TooLong)]
    public string LabelZh { get; set; } = string.Empty;

    [Required(ErrorMessage = MenuMessages.LabelEnRequired), StringLength(100, ErrorMessage = MenuMessages.TooLong)]
    public string LabelEn { get; set; } = string.Empty;

    /// <summary>One path segment with a leading slash, e.g. "/courses"; covers the page's sub-routes too.</summary>
    [Required(ErrorMessage = MenuMessages.RouteRequired), StringLength(200, ErrorMessage = MenuMessages.TooLong)]
    [RegularExpression(MenuMessages.RoutePattern, ErrorMessage = MenuMessages.RouteFormat)]
    public string Route { get; set; } = string.Empty;

    /// <summary>PrimeIcons class, e.g. "pi pi-book"; blank = none.</summary>
    [StringLength(100, ErrorMessage = MenuMessages.TooLong)]
    public string? Icon { get; set; }

    public bool IsActive { get; set; } = true;
}
