// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Concurrent;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Assets.Models;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Caching;

namespace PG.StarWarsGame.LSP.Server.Assets;

/// <summary>
///     Reads the bone names out of an <c>.ala</c>, so the XML diagnostics can hold an animation override's
///     clips against the model they animate.
/// </summary>
/// <remarks>
///     The half of <see cref="IAnimationTrackIndex" /> that needs the asset layer, like
///     <see cref="ModelTextureIndex" />. Cached by path, because it runs inside validation and an
///     override names dozens of clips; only the names a clip carries are cached, and which clips exist is
///     looked up fresh each time.
/// </remarks>
public sealed class AnimationTrackIndex(IGameAssetResolver assets, ILogger<AnimationTrackIndex> logger)
    : IAnimationTrackIndex, IAssetFileCache, ICacheStatisticsSource
{
    private readonly ConcurrentDictionary<string, IReadOnlyList<string>?> _cache =
        new(StringComparer.OrdinalIgnoreCase);

    /// <summary>Clips parsed; one changed on disk is forgotten.</summary>
    public CacheStatistics Snapshot()
    {
        return new CacheStatistics("animation-tracks", _cache.Count);
    }

    /// <inheritdoc />
    public void Forget(IReadOnlyCollection<string> changedPaths)
    {
        IAssetFileCache.ForgetIn(_cache, changedPaths);
    }

    /// <inheritdoc />
    public IReadOnlyList<string>? TrackNamesOf(string gameRelativePath)
    {
        return string.IsNullOrWhiteSpace(gameRelativePath) ? null : _cache.GetOrAdd(gameRelativePath.Trim(), Read);
    }

    private IReadOnlyList<string>? Read(string path)
    {
        var bytes = assets.Read(path);
        if (bytes is null || bytes.Length == 0)
            return null;

        try
        {
            return [.. AlaAnimationReader.Read(bytes).Bones.Select(b => b.Name)];
        }
        catch (Exception e)
        {
            // A clip that cannot be read is not a clip that does not fit; saying so would be a lie.
            logger.LogDebug(e, "Could not read the bones of '{Clip}'", path);
            return null;
        }
    }
}