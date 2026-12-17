using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>我的 API 金鑰: the signed-in user's own API keys (for tools/token-report). Self-service only.</summary>
[ApiController]
[Route("api/api-keys")]
public class ApiKeysController(IApiKeyRepository repo) : ControllerBase
{
    private string CurrentUserId => User.FindFirst(AccessTokenService.UserIdClaim)!.Value;

    [HttpGet]
    public async Task<ActionResult<IEnumerable<ApiKey>>> List() => Ok(await repo.ListAsync(CurrentUserId));

    /// <summary>Creates a key. The response is the only time the full key is returned.</summary>
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<ApiKeyCreated>> Create([FromBody] ApiKeyRequest request)
    {
        var name = request.Name.Trim();
        if (name.Length == 0)
        {
            ModelState.AddModelError("name", ApiKeyMessages.NameRequired);
            return ValidationProblem(ModelState);
        }

        var key = ApiKeyAuthentication.NewKey();
        var created = await repo.CreateAsync(CurrentUserId, name, ApiKeyAuthentication.Hash(key),
            ApiKeyAuthentication.DisplayPrefix(key), ApiKeyAuthentication.MaxActiveKeysPerUser);
        if (created is null)
        {
            ModelState.AddModelError("name", ApiKeyMessages.TooManyKeys);
            return ValidationProblem(ModelState);
        }

        return StatusCode(StatusCodes.Status201Created, new ApiKeyCreated
        {
            Pkid = created.Pkid,
            Name = created.Name,
            KeyPrefix = created.KeyPrefix,
            CreatedAt = created.CreatedAt,
            LastUsedAt = created.LastUsedAt,
            RevokedAt = created.RevokedAt,
            Key = key,
        });
    }

    /// <summary>Revokes one of the caller's keys (the row is kept). Someone else's key is 404.</summary>
    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Revoke(int id)
        => await repo.RevokeAsync(CurrentUserId, id) ? NoContent() : NotFound();
}
