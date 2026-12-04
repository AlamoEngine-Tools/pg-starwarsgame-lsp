// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Testing;

/// <summary>
///     A resolver that knows names and no bytes: a listing and, optionally, the icons the mega textures pack.
///     What a test of the XML checks, hover or completion needs - they ask the resolver's
///     <see cref="IGameAssetResolver.Names" />, never a file.
/// </summary>
public sealed class ListedAssets : IGameAssetResolver
{
    private readonly IIconNameIndex? _icons;
    private readonly Func<IAssetFileIndex> _listing;

    /// <summary>The names of one listing.</summary>
    public ListedAssets(IAssetFileIndex listing, IIconNameIndex? icons = null)
    {
        _listing = () => listing;
        _icons = icons;
    }

    /// <summary>The names of <paramref name="index" />'s listing.</summary>
    public ListedAssets(GameIndex index, IIconNameIndex? icons = null) : this(index.AssetFiles, icons)
    {
    }

    /// <summary>The names of whatever listing <paramref name="index" /> holds when asked, as the server's resolver reads it.</summary>
    public ListedAssets(IGameIndexService index, IIconNameIndex? icons = null)
    {
        _listing = () => index.Current.AssetFiles;
        _icons = icons;
    }

    public AssetNameTable Names => new(_listing(), _icons);

    /// <summary>The paths each archive holds, by its path: none unless a test says.</summary>
    public Func<string, IEnumerable<string>> Entries { get; init; } = _ => [];

    public IEnumerable<string> EntriesOf(string archivePath)
    {
        return Entries(archivePath);
    }

    public GameAssetTiers Tiers => new(0, false, false, 0);

    public GameAssetLocation? Locate(string gameRelativePath)
    {
        return null;
    }

    public byte[]? Read(string gameRelativePath)
    {
        return null;
    }
}