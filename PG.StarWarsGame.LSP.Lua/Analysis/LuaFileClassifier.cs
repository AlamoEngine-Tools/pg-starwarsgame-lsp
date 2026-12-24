// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Lua.Analysis;

internal static class LuaFileClassifier
{
    private const string LibrarySegment = "/library/";

    public static bool IsLibraryUri(string uri)
    {
        return uri.Contains(LibrarySegment, StringComparison.OrdinalIgnoreCase);
    }

    private const string EvaluatorKind = "evaluator";

    // Each directory the game loads scripts from, with the kinds the schema's entry points name them by.
    private static readonly (string Directory, string[] Kinds)[] s_directories =
    [
        ("/data/scripts/gameobject/", ["object"]),
        ("/data/scripts/freestore/", ["freestore"]),
        ("/data/scripts/ai/", ["plan", "plandefinition"]),
        ("/data/scripts/interventions/", ["plan", "plandefinition"]),
        ("/data/scripts/miscellaneous/", ["scoring"]),
        ("/data/scripts/story/", ["story"]),
        ("/data/scripts/evaluators/", [EvaluatorKind])
    ];

    /// <summary>
    ///     A script a host attaches per instance and releases again - objects, the free store, plans,
    ///     interventions, scoring, story - so its state can be pooled and reused. Evaluators and the
    ///     libraries are loaded once and never handed to another instance.
    /// </summary>
    public static bool IsInstanceScriptUri(string uri)
    {
        return KindsOf(uri) is { } kinds && !kinds.Contains(EvaluatorKind);
    }

    /// <summary>
    ///     The kinds of script (<see cref="Schema.LuaEntryPoint.Kinds" />) the game runs a file as, by its
    ///     directory; null for a library, which runs in the script requiring it, and for any other file.
    /// </summary>
    public static IReadOnlyList<string>? KindsOf(string uri)
    {
        var normalized = GamePaths.Forward(Uri.UnescapeDataString(uri));
        return s_directories
            .FirstOrDefault(d => normalized.Contains(d.Directory, StringComparison.OrdinalIgnoreCase)).Kinds;
    }

    public static IReadOnlySet<string> GetSharedUris(IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        var shared = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var uri in documents.Keys)
            if (IsLibraryUri(uri))
                shared.Add(uri);

        foreach (var (_, doc) in documents)
        {
            if (doc.RequireArgs.IsDefaultOrEmpty) continue;
            foreach (var arg in doc.RequireArgs)
            {
                var resolved = LuaRequireResolver.Resolve(arg, documents);
                if (resolved is not null)
                    shared.Add(resolved);
            }
        }

        return shared;
    }

    public static LuaFileTier GetTier(string uri,
        IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        if (IsLibraryUri(uri)) return LuaFileTier.Library;
        var shared = GetSharedUris(documents);
        return shared.Contains(uri) ? LuaFileTier.Dependency : LuaFileTier.Standalone;
    }
}