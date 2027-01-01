using System.Text.Json;
using Bogus;

namespace MovieShowcaseMvc.Models;

public class MovieGeneratorService
{
    private readonly Dictionary<string, LocaleConfig> _locales = new(StringComparer.OrdinalIgnoreCase);

    private static readonly TrailerThemeDto[] Themes =
    {
        new("#0f172a", "#312e81", "#38bdf8", "contrast(1.2) saturate(1.3)"),
        new("#1c1917", "#7f1d1d", "#fb923c", "sepia(0.25) contrast(1.25)"),
        new("#064e3b", "#022c22", "#34d399", "hue-rotate(15deg) brightness(0.95)"),
        new("#2e1065", "#4c1d95", "#f472b6", "saturate(1.6) contrast(1.15)"),
        new("#18181b", "#27272a", "#eab308", "grayscale(0.6) contrast(1.3)")
    };

    private static readonly string[] Animations = { "zoom-in", "slide-left", "glitch-reveal", "fade-scale", "tracking-expand" };
    private static readonly string[] Transitions = { "fade-black", "flash-white", "wipe-horizontal", "zoom-cut" };
    private static readonly string[] SceneTypes = { "city-lights", "warp-starfield", "rain-neon", "lens-flare", "horizon-dust" };
    private static readonly double[] BassFreqs = { 55.0, 65.41, 73.42, 82.41 };

    public MovieGeneratorService(IWebHostEnvironment env)
    {
        var localesDir = Path.Combine(env.ContentRootPath, "Locales");
        var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };

        foreach (var file in Directory.GetFiles(localesDir, "*.json"))
        {
            var json = File.ReadAllText(file);
            var config = JsonSerializer.Deserialize<LocaleConfig>(json, options);
            if (config != null && !string.IsNullOrWhiteSpace(config.Code))
            {
                _locales[config.Code] = config;
            }
        }
    }

    public IEnumerable<object> GetAvailableLocales() =>
        _locales.Values.Select(l => new { code = l.Code, label = l.Label });

    public MoviePageResponse GeneratePage(string localeCode, string seed, int page, int pageSize, double avgLikes, double avgReviews)
    {
        var config = _locales.TryGetValue(localeCode, out var found)
            ? found
            : _locales.Values.First();

        int startIndex = (page - 1) * pageSize + 1;
        var items = new List<MovieDto>(pageSize);

        for (int i = 0; i < pageSize; i++)
        {
            int index = startIndex + i;

            // 1. Core data — independent of likes & reviews
            var coreSeedStr = $"{seed}:{config.Code}:{index}:core";
            var coreRng = new SeededRng(coreSeedStr);
            var faker = new Faker(config.BogusLocale)
            {
                Random = new Randomizer(SeededRng.HashToSeed32(coreSeedStr))
            };

            string genre = coreRng.Pick(config.Genres);
            int year = coreRng.NextInt(1985, 2026);
            string adj = Capitalize(faker.Hacker.Adjective());
            string noun = Capitalize(faker.Hacker.Noun());
            string noun2 = Capitalize(faker.Commerce.Department());
            string verb = Capitalize(faker.Hacker.Verb());
            string suffix = coreRng.Pick(config.TitleSuffixes);
            string pattern = coreRng.Pick(config.TitlePatterns);

            string title = pattern
                .Replace("{adj}", adj)
                .Replace("{noun}", noun)
                .Replace("{verb}", verb)
                .Replace("{suffix}", suffix);

            // Replace a second {noun} if present
            if (title.Contains("{noun}"))
                title = title.Replace("{noun}", noun2);

            int actorCount = coreRng.NextInt(2, 4);
            var actors = Enumerable.Range(0, actorCount)
                .Select(_ => faker.Name.FullName())
                .ToList();

            // 2. Trailer recipe — independent of likes & reviews
            var trailerRng = new SeededRng($"{seed}:{config.Code}:{index}:trailer");
            string tagline = trailerRng.Pick(config.Taglines);
            var trailer = BuildTrailer(trailerRng, title, tagline, actors);

            // 3. Likes — independent sub-seed
            var likesRng = new SeededRng($"{seed}:{config.Code}:{index}:likes");
            int likes = likesRng.FractionalCount(avgLikes);

            // 4. Reviews — count independent of text
            var reviewCountRng = new SeededRng($"{seed}:{config.Code}:{index}:reviewCount");
            int reviewCount = reviewCountRng.FractionalCount(avgReviews);
            var reviews = new List<ReviewDto>(reviewCount);

            for (int r = 0; r < reviewCount; r++)
            {
                var rSeedStr = $"{seed}:{config.Code}:{index}:review:{r}";
                var rRng = new SeededRng(rSeedStr);
                var rFaker = new Faker(config.BogusLocale)
                {
                    Random = new Randomizer(SeededRng.HashToSeed32(rSeedStr))
                };

                string template = rRng.Pick(config.ReviewTemplates);
                string text = template
                    .Replace("{genre}", genre)
                    .Replace("{title}", title)
                    .Replace("{actor}", rRng.Pick(actors))
                    .Replace("{adj}", rFaker.Hacker.Adjective())
                    .Replace("{year}", year.ToString());

                reviews.Add(new ReviewDto(r + 1, rFaker.Name.FullName(), rRng.NextInt(3, 5), text));
            }

            items.Add(new MovieDto(index, title, actors, year, genre, likes, reviews, trailer));
        }

        return new MoviePageResponse(page, pageSize, seed, config.Code, items);
    }

    private static TrailerRecipeDto BuildTrailer(SeededRng rng, string title, string tagline, List<string> actors)
    {
        var theme = rng.Pick(Themes);
        int clipCount = rng.NextInt(2, 3);
        var clips = new List<TrailerClipDto>(clipCount);

        for (int i = 0; i < clipCount; i++)
        {
            clips.Add(new TrailerClipDto(
                ClipId: rng.NextInt(1, 500),
                Speed: Math.Round(0.7 + rng.NextDouble() * 0.8, 2),
                Zoom: Math.Round(1.0 + rng.NextDouble() * 0.35, 2),
                SceneType: rng.Pick(SceneTypes)
            ));
        }

        var audio = new TrailerAudioDto(
            BaseFreq: rng.Pick(BassFreqs),
            Bpm: rng.NextInt(70, 125),
            HasThunder: rng.NextDouble() > 0.35
        );

        return new TrailerRecipeDto(
            DurationMs: rng.NextInt(6000, 9000),
            Theme: theme,
            Tagline: tagline,
            LeadActor: actors.FirstOrDefault()?.ToUpperInvariant() ?? "STARRING CAST",
            TitleAnimation: rng.Pick(Animations),
            TaglineAnimation: rng.Pick(Animations),
            Transition: rng.Pick(Transitions),
            Clips: clips,
            Audio: audio,
            Title: title
        );
    }

    private static string Capitalize(string s) =>
        string.IsNullOrEmpty(s) ? s : char.ToUpper(s[0]) + s[1..];
}