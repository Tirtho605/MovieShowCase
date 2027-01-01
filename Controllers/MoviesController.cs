using Microsoft.AspNetCore.Mvc;
using MovieShowcaseMvc.Models;

namespace MovieShowcaseMvc.Controllers;

[ApiController]
[Route("api")]
public class MoviesController : ControllerBase
{
    private readonly MovieGeneratorService _generator;

    public MoviesController(MovieGeneratorService generator)
    {
        _generator = generator;
    }

    [HttpGet("locales")]
    public IActionResult GetLocales() => Ok(_generator.GetAvailableLocales());

    [HttpGet("movies")]
    public IActionResult GetMovies(
        [FromQuery] string locale = "en-US",
        [FromQuery] string seed = "982347120934812",
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] double likes = 0,
        [FromQuery] double reviews = 0)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 50);
        likes = Math.Clamp(likes, 0.0, 10.0);
        reviews = Math.Clamp(reviews, 0.0, 10.0);

        var result = _generator.GeneratePage(locale, seed, page, pageSize, likes, reviews);
        return Ok(result);
    }
}