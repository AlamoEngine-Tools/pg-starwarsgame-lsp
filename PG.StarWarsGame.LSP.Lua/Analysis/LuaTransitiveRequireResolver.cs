// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Lua.Analysis;

internal static class LuaTransitiveRequireResolver
{
    public static IReadOnlySet<string> GetTransitiveDependencies(
        IReadOnlySet<string> directRequiredUris,
        IReadOnlyDictionary<string, DocumentIndex> allDocuments,
        IFileHelper fileHelper)
    {
        var visited = new HashSet<string>(directRequiredUris, StringComparer.OrdinalIgnoreCase);
        var queue = new Queue<string>(directRequiredUris);

        while (queue.Count > 0)
        {
            var uri = queue.Dequeue();
            if (!allDocuments.TryGetValue(uri, out var doc)) continue;
            if (doc.RequireArgs.IsDefaultOrEmpty) continue;

            foreach (var arg in doc.RequireArgs)
            {
                var resolved = LuaRequireResolver.Resolve(arg, allDocuments);
                if (resolved is null) continue;
                if (visited.Add(resolved))
                    queue.Enqueue(resolved);
            }
        }

        return visited;
    }

    /// <summary>
    ///     The file a <c>require</c> loads and every file it requires in turn, each with the number of
    ///     <c>require</c> steps to it: the file itself 0, what it requires 1, and on.
    /// </summary>
    public static IReadOnlyDictionary<string, int> GetDistances(
        string requiredUri, IReadOnlyDictionary<string, DocumentIndex> allDocuments)
    {
        var distances = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase) { [requiredUri] = 0 };
        var queue = new Queue<string>([requiredUri]);

        while (queue.Count > 0)
        {
            var uri = queue.Dequeue();
            if (!allDocuments.TryGetValue(uri, out var doc) || doc.RequireArgs.IsDefaultOrEmpty) continue;

            foreach (var arg in doc.RequireArgs)
            {
                var resolved = LuaRequireResolver.Resolve(arg, allDocuments);
                if (resolved is null || distances.ContainsKey(resolved)) continue;
                distances[resolved] = distances[uri] + 1;
                queue.Enqueue(resolved);
            }
        }

        return distances;
    }
}