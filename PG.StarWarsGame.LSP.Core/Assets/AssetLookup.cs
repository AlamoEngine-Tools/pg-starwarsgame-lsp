// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Assets;

/// <summary>How the game turns an asset name into the files it tries, in order.</summary>
public enum AssetLookup
{
    /// <summary>The name as written, and nothing else.</summary>
    AsWritten,

    /// <summary>The game's texture lookup (<see cref="GameTextureName.Candidates" />).</summary>
    Texture,

    /// <summary>The game's model lookup (<see cref="GameModelName.Candidates" />).</summary>
    Model
}

/// <summary>The names an <see cref="AssetLookup" /> tries.</summary>
public static class AssetLookups
{
    /// <summary>The names the game tries for <paramref name="named" />, in order; the first is the name as written.</summary>
    public static IReadOnlyList<string> Candidates(this AssetLookup lookup, string named)
    {
        return lookup switch
        {
            AssetLookup.Texture => GameTextureName.Candidates(named),
            AssetLookup.Model => GameModelName.Candidates(named),
            _ => [named]
        };
    }
}
