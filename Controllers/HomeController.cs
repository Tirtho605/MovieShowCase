using Microsoft.AspNetCore.Mvc;

namespace MovieShowcaseMvc.Controllers;

public class HomeController : Controller
{
    public IActionResult Index() => View();
}