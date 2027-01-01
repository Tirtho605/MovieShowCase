namespace MovieShowcaseMvc.Models;

public sealed class SeededRng
{
    private uint _state;

    public SeededRng(string seedString)
    {
        _state = (uint)HashToSeed64(seedString);
    }

    public static int HashToSeed32(string input)
    {
        return unchecked((int)HashToSeed64(input));
    }

    public static ulong HashToSeed64(string input)
    {
        ulong h = 0xcbf29ce484222325UL;
        foreach (char c in input)
        {
            h ^= c;
            h *= 0x100000001b3UL;
        }
        return h;
    }

    public double NextDouble()
    {
        _state += 0x6d2b79f5U;
        uint t = _state;
        t = (t ^ (t >> 15)) * (t | 1U);
        t ^= t + (t ^ (t >> 7)) * (t | 61U);
        return (t ^ (t >> 14)) / 4294967296.0;
    }

    public int NextInt(int min, int maxInclusive)
    {
        return (int)Math.Floor(NextDouble() * (maxInclusive - min + 1)) + min;
    }

    public T Pick<T>(IReadOnlyList<T> items)
    {
        return items[(int)Math.Floor(NextDouble() * items.Count)];
    }

    /// <summary>
    /// Probabilistic fractional count: e.g., 3.7 yields 3 (30%) or 4 (70%).
    /// </summary>
    public int FractionalCount(double average)
    {
        double clamped = Math.Clamp(average, 0.0, 10.0);
        int baseCount = (int)Math.Floor(clamped);
        double fraction = clamped - baseCount;
        return NextDouble() < fraction ? baseCount + 1 : baseCount;
    }
}