// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;

namespace PG.StarWarsGame.LSP.Testing;

/// <summary>Answers every path with the bytes it was given, from the workspace, and counts the reads.</summary>
public sealed class CountingAssetResolver(byte[]? bytes) : IGameAssetResolver
{
    public int Reads { get; private set; }

    public GameAssetTiers Tiers => new(1, false, false, 0);

    public GameAssetLocation? Locate(string gameRelativePath)
    {
        return bytes is null
            ? null
            : new GameAssetLocation(gameRelativePath, gameRelativePath, GameAssetTier.Workspace);
    }

    public byte[]? Read(string gameRelativePath)
    {
        Reads++;
        return bytes;
    }
}