namespace CMS.API.Models;

/// <summary>Slim Certification item for dropdowns (Title is nchar → RTRIM'd; NULL → '').</summary>
public class CertificationLookup
{
    public int Pkid { get; set; }
    public string Title { get; set; } = string.Empty;
    public string PartnerName { get; set; } = string.Empty;
}
