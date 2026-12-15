// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Concurrent;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Server.Assets;

/// <summary>A cache of what asset files hold, read through the asset resolver and kept by the name XML writes.</summary>
public interface IAssetFileCache
{
    /// <summary>
    ///     Forgets what it read of the files that changed on disk, so the next check reads them again. Matched
    ///     by file name, since a cache keeps names as XML writes them; a changed archive packs any file, so it
    ///     forgets everything.
    /// </summary>
    void Forget(IReadOnlyCollection<string> changedPaths);

    /// <summary>What <see cref="Forget" /> does to a cache keyed by the name XML writes.</summary>
    protected static void ForgetIn<TValue>(ConcurrentDictionary<string, TValue> cache,
        IReadOnlyCollection<string> changedPaths)
    {
        if (changedPaths.Any(p => p.EndsWith(".meg", StringComparison.OrdinalIgnoreCase)))
        {
            cache.Clear();
            return;
        }

        // A file name reduced the way the model catalog keys one; it serves a clip as well as a model.
        var names = changedPaths.Select(ModelBoneKey.From).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var key in cache.Keys)
            if (names.Contains(ModelBoneKey.From(key)))
                cache.TryRemove(key, out _);
    }
}