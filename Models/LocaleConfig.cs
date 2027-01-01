namespace MovieShowcaseMvc.Models;

public class LocaleConfig
{
    public string Code { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string BogusLocale { get; set; } = "en_US";
    public List<string> Genres { get; set; } = new();
    public List<string> TitlePatterns { get; set; } = new();
    public List<string> TitleSuffixes { get; set; } = new();
    public List<string> Taglines { get; set; } = new();
    public List<string> ReviewTemplates { get; set; } = new();
}