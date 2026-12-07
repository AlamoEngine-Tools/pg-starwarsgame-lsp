// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Core.Assets;

/// <summary>
///     The resolver's name table (#498): the asset names a project lists, and the rules a reference as XML
///     writes it is matched by, the way the engine resolves it.
/// </summary>
/// <remarks>
///     <para>
///         Answered from memory - the listing and the mega textures' icon names - so the per-keystroke XML
///         checks, hover and completion can ask it as often as they read a name. The resolver hands it out as
///         <see cref="IGameAssetResolver.Names" />; nothing else builds one, so every caller matches a name by
///         one set of rules. Two copies of these rules drifted before: hover matched by its own, and a
///         texture's existence was decided once by the file lookup and once by the icon catalog.
///     </para>
///     <para>
///         A reference may be written the way the ENGINE spells paths. Measured: vanilla writes
///         <c>./Data/Music/Credits.mp3</c>, EaWX writes 304 references as <c>Data\Audio\SFX\...</c>, and
///         the engine's own compiled-in paths are backslash (<c>.\Data\XML\...</c>) - it opens files through
///         the Win32 API, which takes either separator. The listing is lowercase forward-slash, so a
///         reference is put in that form before it is matched.
///     </para>
/// </remarks>
public sealed class AssetNameTable(IAssetFileIndex listing, IIconNameIndex? icons = null)
{
    /// <summary>A table that lists nothing: a resolver with no listing behind it.</summary>
    public static readonly AssetNameTable Empty = new(EmptyAssetFileIndex.Instance);

    /// <summary>
    ///     The listed path <paramref name="reference" /> resolves to, or null: the first of the names the lookup
    ///     tries that the listing holds.
    /// </summary>
    /// <param name="reference">The name as written: a whole game-relative path, a partial one, or a bare name.</param>
    /// <param name="extensions">
    ///     The extensions a partial or bare name may be matched against, so it only meets listed names of the
    ///     right asset type. An empty list accepts any.
    /// </param>
    /// <param name="textureLookup">
    ///     Whether the name is looked up as the game looks up a texture (<see cref="GameTextureName.Candidates" />):
    ///     as written, then its first-dot stem as a <c>.dds</c>. False means the name as written only.
    /// </param>
    public string? Find(string reference, IReadOnlyList<string> extensions, bool textureLookup)
    {
        foreach (var candidate in textureLookup ? GameTextureName.Candidates(reference) : [reference])
            if (FindOne(candidate, extensions) is { } found)
                return found;

        return null;
    }

    /// <summary>
    ///     Whether a mega texture packs the art <paramref name="reference" /> names: an icon is an entry of a
    ///     <c>.mtd</c>, not a file, so only a kind whose art the game reads from a mega texture asks.
    /// </summary>
    public bool IsIcon(string reference)
    {
        return icons?.Contains(reference) == true;
    }

    /// <summary>
    ///     For a missing texture named as a <c>.dds</c> whose <c>.tga</c> IS listed, that <c>.tga</c>: the game
    ///     does not look for it (#420, FR-5). Null otherwise.
    /// </summary>
    public string? UnsearchedTga(string reference, IReadOnlyList<string> extensions)
    {
        return GameTextureName.UnsearchedTga(reference) is { } tga && FindOne(tga, extensions) is not null
            ? tga
            : null;
    }

    /// <summary>
    ///     The <c>.dds</c> the game never reaches for the texture <paramref name="reference" />, or null: the
    ///     listed path of the <c>.dds</c> of its stem, when <paramref name="found" /> is the name as written and
    ///     that <c>.dds</c> ships in a layer ABOVE it.
    /// </summary>
    /// <remarks>
    ///     Measured in the game (#420): the name as written is looked for through the whole file system - mod
    ///     folders, loose files, archives - before the <c>.dds</c> is tried anywhere. So a project's
    ///     <c>foo.dds</c> does not replace the <c>foo.tga</c> a lower layer or the game ships for a reference
    ///     that says <c>foo.tga</c>, where any other file of the higher layer would win. Only that case is
    ///     answered: in one layer the name as written is the obvious pick, and a <c>.dds</c> below it loses
    ///     as every lower file does.
    /// </remarks>
    public string? UnreachedDds(string reference, string found, IReadOnlyList<string> extensions)
    {
        var candidates = GameTextureName.Candidates(reference);
        if (candidates.Count < 2)
            return null;

        // A bare listed name is an icon inside a mega texture, not a file the texture lookup opens: which
        // file a name finds is then not this rule's to say.
        if (!found.Contains('/'))
            return null;

        // Found by the fallback already: the .dds IS what the game opens.
        if (!string.Equals(MergedAssetFileIndex.FileNameOf(found),
                MergedAssetFileIndex.FileNameOf(Canonical(candidates[0])), StringComparison.OrdinalIgnoreCase))
            return null;

        return FindOne(candidates[1], extensions) is { } dds && Precedence(dds) > Precedence(found)
            ? dds
            : null;
    }

    /// <summary>
    ///     Every listed path <paramref name="reference" /> may mean, whole, partial or bare, of the extension it
    ///     is written with; through the texture lookup's candidates when <paramref name="textureLookup" />, the
    ///     first candidate that matches anything. What hover lists.
    /// </summary>
    public IReadOnlyList<string> FindAll(string reference, bool textureLookup)
    {
        foreach (var candidate in textureLookup ? GameTextureName.Candidates(reference) : [reference])
        {
            var canonical = Canonical(candidate);
            var fileName = MergedAssetFileIndex.FileNameOf(canonical);
            if (fileName.Length == 0)
                continue;

            var extension = Path.GetExtension(canonical);
            var matches = listing.GetByFileName(fileName)
                .Where(path => path.EndsWith(extension, StringComparison.OrdinalIgnoreCase))
                .Where(path => string.Equals(path, canonical, StringComparison.OrdinalIgnoreCase) ||
                               path.EndsWith("/" + canonical, StringComparison.OrdinalIgnoreCase))
                .ToList();
            if (matches.Count > 0)
                return matches;
        }

        return [];
    }

    /// <summary>Every listed path of <paramref name="extension" />.</summary>
    public IEnumerable<string> Enumerate(string extension)
    {
        return listing.GetByExtension(extension);
    }

    /// <summary>Whether the game ships <paramref name="path" /> and no project replaces it.</summary>
    public bool IsShipped(string path)
    {
        return listing.IsPackedAsset(path);
    }

    /// <summary>
    ///     The rank of the project <paramref name="path" /> comes from, the highest of several; none for a file
    ///     the game ships or one no project declares the folder of.
    /// </summary>
    public int? LayerOf(string path)
    {
        return listing.LayerRankOf(path);
    }

    /// <summary>
    ///     Every file the Lua script <paramref name="name" /> would load, in the game's search order
    ///     (<see cref="LuaScriptLookup.Candidates" />); the first is the one it does load. A path reached
    ///     through a <c>.</c> or <c>..</c> segment counts only as a loose file, never a packed one. A
    ///     game object's <c>Lua_Script</c> and a script's <c>require</c> both ask this.
    /// </summary>
    public IEnumerable<string> ScriptsNamed(string name)
    {
        return LuaScriptLookup.Candidates(name)
            .Where(candidate => Opens(candidate))
            .Select(candidate => candidate.Path)
            .Distinct(StringComparer.OrdinalIgnoreCase);

        bool Opens(ScriptCandidate candidate)
        {
            var path = candidate.Path.ToLowerInvariant();
            return listing.Contains(path) && !(candidate.LooseOnly && listing.IsPackedAsset(path));
        }
    }

    /// <summary>The names the lookup tries after the name as written: none unless it is a texture lookup.</summary>
    public static IEnumerable<string> AlternateNames(string reference, bool textureLookup)
    {
        return textureLookup ? GameTextureName.Candidates(reference).Skip(1) : [];
    }

    /// <summary>
    ///     Where a listed path stands among the layers: the rank of its project, with the game's own files
    ///     below every project. A loose file no project declares stands with the lowest project.
    /// </summary>
    private int Precedence(string path)
    {
        return listing.LayerRankOf(path) ?? (listing.IsPackedAsset(path) ? -1 : 0);
    }

    private static bool HasExtension(string path, IReadOnlyList<string> extensions)
    {
        if (extensions.Count == 0)
            return true;

        for (var i = 0; i < extensions.Count; i++)
            if (path.EndsWith(extensions[i], StringComparison.OrdinalIgnoreCase))
                return true;

        return false;
    }

    /// <summary>The reference as the listing spells paths: forward slashes, no <c>./</c> anchor, no leading separator.</summary>
    private static string Canonical(string reference)
    {
        var path = GamePaths.Forward(reference);
        if (path.StartsWith("./", StringComparison.Ordinal))
            path = path[2..];
        return GamePaths.Normalize(path);
    }

    private string? FindOne(string reference, IReadOnlyList<string> extensions)
    {
        var canonical = Canonical(reference);

        // Exact relative-path match (e.g. "data/art/textures/foo.tga").
        if (listing.Contains(canonical))
            return canonical;

        // Bare filename or partial path (e.g. "foo.tga", "textures/foo.tga"): match any listed path of the
        // right asset type whose path ends with "/<value>". The leading separator is what keeps this anchored
        // at a segment boundary - "oo.tga" must not satisfy "foo.tga".
        //
        // Candidates come from the filename bucket rather than from every path of the allowed extensions. A
        // reference's final segment IS the filename of anything that can match it, so the bucket cannot
        // exclude a true match. Scanning instead made this quadratic: MEASURED, one prop file spent 24.6s of
        // an 83s workspace sweep here, because each of its models names textures that each rescanned ~38,000
        // paths, worst of all when the texture really was missing and every extension was scanned to no purpose.
        var fileName = MergedAssetFileIndex.FileNameOf(canonical);
        if (fileName.Length == 0)
            return null;

        var suffix = "/" + canonical;
        foreach (var path in listing.GetByFileName(fileName))
        {
            if (!HasExtension(path, extensions))
                continue;

            if (path.EndsWith(suffix, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(path, canonical, StringComparison.OrdinalIgnoreCase))
                return path;
        }

        return null;
    }
}