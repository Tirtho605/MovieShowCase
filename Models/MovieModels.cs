namespace MovieShowcaseMvc.Models;

public record ReviewDto(int Id, string Author, int Rating, string Text);

public record TrailerThemeDto(string Bg1, string Bg2, string Accent, string Filter);

public record TrailerClipDto(int ClipId, double Speed, double Zoom, string SceneType);

public record TrailerAudioDto(double BaseFreq, int Bpm, bool HasThunder);

public record TrailerRecipeDto(
    int DurationMs,
    TrailerThemeDto Theme,
    string Tagline,
    string LeadActor,
    string TitleAnimation,
    string TaglineAnimation,
    string Transition,
    List<TrailerClipDto> Clips,
    TrailerAudioDto Audio,
    string Title
);

public record MovieDto(
    int Index,
    string Title,
    List<string> Actors,
    int Year,
    string Genre,
    int Likes,
    List<ReviewDto> Reviews,
    TrailerRecipeDto Trailer
);

public record MoviePageResponse(
    int Page,
    int PageSize,
    string Seed,
    string Locale,
    List<MovieDto> Items
);