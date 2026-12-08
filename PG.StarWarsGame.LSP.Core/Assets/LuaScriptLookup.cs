// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Assets;

/// <summary>
///     Which file a Lua script name loads, the way the game finds it.
/// </summary>
/// <remarks>
///     Measured: the game loads a script by name through Lua's search path, which it builds itself:
///     <c>./?.lua;./?.lc</c> - the game folder - then <c>?.lua</c> and <c>?.lc</c> under each script
///     directory below, in this order. The name is pasted into every template as written - no
///     separator handling, no extension stripping, no dot turned into a separator - and the first
///     file that opens is the one loaded. Every template tries the mod paths, the disk and the
///     archives, so the resolver's name table answers for all three at once
///     (<see cref="AssetNameTable.ScriptsNamed" />); this holds the search rule it applies.
///     <para>
///         A loose file opens through Windows, which resolves <c>.</c> and <c>..</c> in the path. The
///         archive lookup does not: it turns <c>/</c> into <c>\</c> and drops one leading <c>.\</c> -
///         the one the template's own <c>./</c> puts there - and matches the rest as written. A name
///         carrying a <c>.</c> or <c>..</c> segment therefore reaches only a loose file.
///     </para>
///     <para>
///         A game object's <c>Lua_Script</c> and a script's own <c>require</c> are both answered here: a
///         <c>require</c> is Lua's lookup of a name over that same search path.
///     </para>
/// </remarks>
public static class LuaScriptLookup
{
    /// <summary>Where a game object's script is expected to live.</summary>
    public const string GameObjectDirectory = "Data/Scripts/GameObject/";

    /// <summary>The script directories in the order the game searches them, after the game folder.</summary>
    public static readonly IReadOnlyList<string> SearchDirectories =
    [
        "Data/Scripts/Library/",
        GameObjectDirectory,
        "Data/Scripts/FreeStore/",
        "Data/Scripts/Miscellaneous/",
        "Data/Scripts/Story/",
        "Data/Scripts/AI/",
        "Data/Scripts/AI/SpaceMode/",
        "Data/Scripts/AI/LandMode/",
        "Data/Scripts/AI/StoryArc/",
        "Data/Scripts/Interventions/",
        "Data/Scripts/Evaluators/"
    ];

    private static readonly string[] Extensions = [".lua", ".lc"];

    // The game folder first: the template's leading ./ is the one the archive lookup drops.
    private static readonly IReadOnlyList<string> Templates = ["", .. SearchDirectories];

    /// <summary>
    ///     Every path the game tries for <paramref name="name" />, in its search order, with the name
    ///     as written and any <c>.</c> or <c>..</c> resolved. A path above the game folder is left out.
    /// </summary>
    public static IEnumerable<ScriptCandidate> Candidates(string name)
    {
        foreach (var template in Templates)
        foreach (var extension in Extensions)
            if (Resolve(template + name + extension) is { } candidate)
                yield return candidate;
    }

    /// <summary>Whether a resolved path is in the GameObject directory or below it.</summary>
    public static bool IsInGameObjectDirectory(string path)
    {
        return path.StartsWith(GameObjectDirectory, StringComparison.OrdinalIgnoreCase);
    }

    private static ScriptCandidate? Resolve(string path)
    {
        var segments = path.Replace('\\', '/').Split('/');
        var kept = new List<string>(segments.Length);
        var looseOnly = false;
        foreach (var segment in segments)
            switch (segment)
            {
                case "" or ".":
                    looseOnly = true;
                    break;
                case "..":
                    looseOnly = true;
                    if (kept.Count == 0) return null;
                    kept.RemoveAt(kept.Count - 1);
                    break;
                default:
                    kept.Add(segment);
                    break;
            }

        return new ScriptCandidate(string.Join('/', kept), looseOnly);
    }
}

/// <summary>A path the game tries for a script name.</summary>
/// <param name="Path">The path from the game folder, spelled as the game spells it.</param>
/// <param name="LooseOnly">
///     Whether the name reached it only through a <c>.</c> or <c>..</c> segment, which the archive lookup
///     never resolves, so only a loose file there is found.
/// </param>
public readonly record struct ScriptCandidate(string Path, bool LooseOnly);