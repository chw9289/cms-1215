using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>選單群組 — write DTO for create / update. DisplayOrder is not set here: new groups go last, reorder moves them.</summary>
public class MenuGroupRequest
{
    [Required(ErrorMessage = MenuMessages.LabelZhRequired), StringLength(100, ErrorMessage = MenuMessages.TooLong)]
    public string LabelZh { get; set; } = string.Empty;

    [Required(ErrorMessage = MenuMessages.LabelEnRequired), StringLength(100, ErrorMessage = MenuMessages.TooLong)]
    public string LabelEn { get; set; } = string.Empty;

    /// <summary>PrimeIcons class, e.g. "pi pi-book"; blank = none.</summary>
    [StringLength(100, ErrorMessage = MenuMessages.TooLong)]
    public string? Icon { get; set; }

    public bool IsActive { get; set; } = true;
}
