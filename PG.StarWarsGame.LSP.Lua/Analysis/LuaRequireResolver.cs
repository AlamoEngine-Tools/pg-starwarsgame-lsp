// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Concurrent;
using System.Runtime.CompilerServices;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Lua.Analysis;

/// <summary>
///     The project script a <c>require</c> loads, found the way the game finds it: the name as written
///     over the game's search path (<see cref="LuaScriptLookup.Candidates" />), the first path that
///     holds a script winning, and of the layers that hold one there the highest.
/// </summary>
/// <remarks>
///     A relative name is joined onto the search path like any other, never onto the calling
///     script. Every indexed document is a loose file, which Windows opens with <c>.</c> and
///     <c>..</c> resolved, so a candidate reached through them counts here; the game's packed
///     scripts are no documents and are answered by <see cref="AssetNameTable.ScriptsNamed" />.
/// </remarks>
internal static class LuaRequireResolver
{
    private const string ScriptsRoot = "/data/scripts/";

    // Documents by their path from the game folder. An index snapshot's document map is immutable,
    // so it is keyed by instance and built once per snapshot rather than once per require.
    private static readonly ConditionalWeakTable<IReadOnlyDictionary<string, DocumentIndex>,
        Dictionary<string, List<DocumentIndex>>> s_byGamePath = new();

    // What each name loads in a snapshot. One analysis asks for every require of the project several times.
    private static readonly ConditionalWeakTable<IReadOnlyDictionary<string, DocumentIndex>,
        ConcurrentDictionary<string, string?>> s_resolved = new();

    // The spelling the scripts of a snapshot require each file by, built once per snapshot as well.
    private static readonly ConditionalWeakTable<IReadOnlyDictionary<string, DocumentIndex>,
        Dictionary<string, string>> s_spellings = new();

    public static string? Resolve(string requireArg, IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        return s_resolved.GetOrCreateValue(documents).GetOrAdd(requireArg, Find, documents);
    }

    private static string? Find(string requireArg, IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        var byGamePath = s_byGamePath.GetValue(documents, Index);
        foreach (var candidate in LuaScriptLookup.Candidates(requireArg))
            if (byGamePath.TryGetValue(candidate.Path, out var found))
                return found.MaxBy(doc => doc.LayerRank)!.DocumentUri;
        return null;
    }

    /// <summary>
    ///     The shortest name that loads <paramref name="documentUri" />: its path below the first
    ///     script directory holding it, or else its whole path from the game folder, which the
    ///     search path's leading game-folder template reaches. Null for a document outside
    ///     <c>Data/Scripts</c> or one no name loads.
    /// </summary>
    public static string? NameFor(string documentUri, IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        if (GamePathOf(documentUri) is not { } path) return null;
        var extension = Path.GetExtension(path);
        var withoutExtension = path[..^extension.Length];
        var names = LuaScriptLookup.SearchDirectories
            .Where(directory => withoutExtension.StartsWith(directory, StringComparison.OrdinalIgnoreCase))
            .Select(directory => withoutExtension[directory.Length..])
            .Append(withoutExtension);
        return names.FirstOrDefault(name =>
            string.Equals(Resolve(name, documents), documentUri, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>
    ///     The name to write in a new <c>require</c> of <paramref name="documentUri" />: the spelling
    ///     the project's scripts already require it by, the most used first, else
    ///     <see cref="NameFor" />. The game loads a file once per spelling, so a second spelling would
    ///     run it again.
    /// </summary>
    public static string? SpellingFor(string documentUri, IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        return s_spellings.GetValue(documents, Spellings).GetValueOrDefault(documentUri) ??
               NameFor(documentUri, documents);
    }

    /// <summary>The spelling each required file is required by most, the first by name among equals.</summary>
    private static Dictionary<string, string> Spellings(IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        return documents.Values
            .Where(doc => !doc.RequireArgs.IsDefaultOrEmpty)
            .SelectMany(doc => doc.RequireArgs)
            .GroupBy(arg => arg, StringComparer.Ordinal)
            .Select(uses => (Name: uses.Key, Count: uses.Count(), Uri: Resolve(uses.Key, documents)))
            .Where(spelling => spelling.Uri is not null)
            .GroupBy(spelling => spelling.Uri!, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(file => file.Key, file => file
                .OrderByDescending(spelling => spelling.Count)
                .ThenBy(spelling => spelling.Name, StringComparer.Ordinal)
                .First().Name, StringComparer.OrdinalIgnoreCase);
    }

    private static Dictionary<string, List<DocumentIndex>> Index(IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        var byGamePath = new Dictionary<string, List<DocumentIndex>>(StringComparer.OrdinalIgnoreCase);
        foreach (var doc in documents.Values)
            if (GamePathOf(doc.DocumentUri) is { } path)
            {
                if (!byGamePath.TryGetValue(path, out var list))
                    byGamePath[path] = list = [];
                list.Add(doc);
            }

        return byGamePath;
    }

    /// <summary>
    ///     The document's path from the game folder. Every script directory lies under
    ///     <c>Data/Scripts</c> of its layer, so the path starts there. Null for a document outside of it:
    ///     no search path the tool can place reaches one.
    /// </summary>
    public static string? GamePathOf(string documentUri)
    {
        var at = documentUri.IndexOf(ScriptsRoot, StringComparison.OrdinalIgnoreCase);
        return at < 0 ? null : Uri.UnescapeDataString(documentUri[(at + 1)..]);
    }
}
