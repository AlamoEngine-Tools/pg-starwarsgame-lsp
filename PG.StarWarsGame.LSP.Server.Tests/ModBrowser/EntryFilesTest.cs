// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     The file an entry is, as the resolver places it (#498): only a tier that is a file on disk gives one to
///     reveal. The game's listing with no install, an archive and a mega texture hold the name and no file.
/// </summary>
public sealed class EntryFilesTest
{
    private static readonly string Loose = Path.GetFullPath(Path.Combine("mod", "Data", "Art", "Textures", "Hull.tga"));

    private sealed class TieredAssets : IGameAssetResolver
    {
        public GameAssetTiers Tiers => new(1, false, false, 0);

        public GameAssetLocation? Locate(string gameRelativePath)
        {
            return gameRelativePath switch
            {
                "data/art/textures/hull.tga" => new GameAssetLocation(gameRelativePath, Loose, GameAssetTier.Workspace),
                "data/art/textures/packed.dds" => new GameAssetLocation(gameRelativePath, "textures.meg",
                    GameAssetTier.Archive),
                "data/art/textures/shipped.dds" => new GameAssetLocation(gameRelativePath, gameRelativePath,
                    GameAssetTier.Shipped),
                _ => null
            };
        }

        public GameAssetLocation? LocateIcon(string name)
        {
            return GameTextureName.FileName(name).Equals("i_button_wing.tga", StringComparison.OrdinalIgnoreCase)
                ? new GameAssetLocation(name, "i_button_wing.tga", GameAssetTier.MegaTexture)
                : null;
        }

        public byte[]? Read(string gameRelativePath)
        {
            return null;
        }
    }

    [Fact]
    public void OnlyAFileOnDisk_IsAFileToReveal()
    {
        var fileOf = EntryFiles.For(new TieredAssets(), new FileHelper(new MockFileSystem()));

        Assert.Equal(Loose, fileOf("data/art/textures/hull.tga"));
        Assert.Null(fileOf("data/art/textures/packed.dds"));
        Assert.Null(fileOf("data/art/textures/shipped.dds"));
        Assert.Null(fileOf("i_button_wing.tga"));
        Assert.Null(fileOf("data/art/textures/missing.tga"));
    }

    // An icon is an entry of a mega texture by its bare name; a path that ends in an icon's name is a file.
    [Fact]
    public void ABareIconName_IsPackedInAMegaTexture()
    {
        var inMegaTexture = EntryFiles.InMegaTexture(new TieredAssets());

        Assert.True(inMegaTexture("i_button_wing.tga"));
        Assert.False(inMegaTexture("data/art/textures/i_button_wing.tga"));
        Assert.False(inMegaTexture("i_button_other.tga"));
    }
}