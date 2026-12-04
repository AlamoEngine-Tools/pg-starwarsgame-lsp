// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Assets.Icons;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Assets;
using PG.StarWarsGame.LSP.Server.Icons;
using PG.StarWarsGame.LSP.Server.Indexing;
using PG.StarWarsGame.LSP.Testing;

namespace PG.StarWarsGame.LSP.Server.Tests.Assets;

/// <summary>
///     The resolver is the single source of truth for an asset name (#498): every name the project's
///     asset listing holds, the resolver locates. A name listed but not located is the lookup that
///     disagrees - as <c>i_button_a_wing.tga</c> did, listed from the game's mega texture index and
///     located nowhere, so its page in the Mod Browser opened without a picture.
/// </summary>
public sealed class AssetResolutionAgreementTest
{
    /// <summary>The A-wing's button: an entry of the game's mega texture index, in no file of its own.</summary>
    private const string PackedIcon = "i_button_a_wing.tga";

    /// <summary>The A-wing's button as the game's baked icon pack holds it.</summary>
    private static readonly byte[] PackedIconPng = [137, 80, 78, 71, 13, 10, 26, 10, 7];

    private static string Root(string sub)
    {
        return Path.Combine(Path.GetPathRoot(Path.GetFullPath("."))!, sub);
    }

    /// <summary>
    ///     A project with one texture of its own, over a game whose files are known from the baseline's
    ///     listing alone: no install is configured, as for a modder who has not set one. With
    ///     <paramref name="ownMegaTexture" />, the project also ships its own command bar mega texture.
    /// </summary>
    private static (IAssetFileIndex Listed, IGameAssetResolver Resolver) ProjectWithoutAnInstall(
        bool ownMegaTexture = false)
    {
        var root = Root("agreement");
        var textures = Path.Combine(root, "data", "art", "textures");
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [Path.Combine(textures, "Own_hull.tga")] = new([1, 2, 3])
        });
        if (ownMegaTexture)
        {
            fs.AddFile(Path.Combine(textures, "mt_commandbar.mtd"), new MockFileData([0]));
            fs.AddFile(Path.Combine(textures, "mt_commandbar.tga"), new MockFileData([0]));
        }

        var project = new WorkspaceConfiguration([], [], [], [root], null)
        {
            Layers = [new ProjectLayer(0, "layer0", [], [], [], [root], null, Path.Combine(root, "mod.pgproj"))]
        };
        var baseline = BaselineIndex.Empty with
        {
            AssetFiles = ImmutableHashSet.Create(StringComparer.OrdinalIgnoreCase,
                "data/art/textures/shipped_hull.dds", "data/art/models/shipped_frigate.alo", PackedIcon)
        };

        var files = new FileHelper(fs);
        var index = new FakeGameIndexService(GameIndex.Empty with { Baseline = baseline });
        new AssetCatalogBuilder(files, index, new FakeLspConfigurationProvider(), NoMegEntries.Instance,
            ownMegaTexture ? new OwnIconNames(OwnIcon.ToUpperInvariant()) : NoMegaTextureNames.Instance,
            new MegArchiveLoadOrder(files), NullLogger<AssetCatalogBuilder>.Instance).Apply(project);

        // Without a mega texture of its own a project's icons are the game's baked pack; its own REPLACES
        // the game's, as a metafile overrides and never merges.
        var icons = new FixedWorkspaceIcons(new IconCatalog(
            ownMegaTexture ? new Dictionary<string, byte[]> { [OwnIcon.ToUpperInvariant()] = PackedIconPng } : null,
            new Dictionary<string, byte[]>(),
            new Dictionary<string, byte[]> { ["I_BUTTON_A_WING.TGA"] = PackedIconPng }));
        var resolver = new GameAssetResolver(files, new StubConfiguration(new LspConfiguration()),
            new StubProjects(project), EmptyArchives.Instance, NoMegEntries.Instance, index,
            new IconCatalogNameIndex(icons, NullLogger<IconCatalogNameIndex>.Instance), icons,
            NullLogger<GameAssetResolver>.Instance);
        return (index.Current.AssetFiles, resolver);
    }

    /// <summary>A button the project's own mega texture packs.</summary>
    private const string OwnIcon = "i_button_own_wing.tga";

    /// <summary>The icon names of the project's own mega texture, whatever its path.</summary>
    private sealed class OwnIconNames(params string[] names) : IMegaTextureNames
    {
        public IReadOnlyList<string> NamesIn(string mtdPath)
        {
            return names;
        }
    }

    /// <summary>Every name the listing holds of the asset kinds, as the listing spells it.</summary>
    private static IEnumerable<string> ListedNames(IAssetFileIndex listed)
    {
        return GameTextureName.Extensions.Concat([".alo", ".ala", ".wav", ".mp3", ".lua"])
            .SelectMany(listed.GetByExtension)
            .Distinct(StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>
    ///     Where the resolver puts a listed name: a path as written; a bare name, as a mega texture index
    ///     records its icons, as the icon it is.
    /// </summary>
    private static GameAssetLocation? Located(IGameAssetResolver resolver, string name)
    {
        return name.Contains('/') ? resolver.Locate(name) : resolver.LocateIcon(name);
    }

    [Fact]
    public void EveryNameTheProjectLists_TheResolverLocates()
    {
        var (listed, resolver) = ProjectWithoutAnInstall();

        var names = ListedNames(listed).ToList();
        Assert.Contains("data/art/textures/own_hull.tga", names, StringComparer.OrdinalIgnoreCase);
        Assert.Empty(names.Where(name => Located(resolver, name) is null));
    }

    // A project that ships its own mega texture reads its icons from it alone: the game's are not there, so
    // they are not listed either, and the project's own are.
    [Fact]
    public void EveryNameAProjectWithItsOwnMegaTextureLists_TheResolverLocates()
    {
        var (listed, resolver) = ProjectWithoutAnInstall(true);

        var names = ListedNames(listed).ToList();
        Assert.Contains(OwnIcon, names, StringComparer.OrdinalIgnoreCase);
        Assert.DoesNotContain(PackedIcon, names, StringComparer.OrdinalIgnoreCase);
        Assert.Empty(names.Where(name => Located(resolver, name) is null));
    }

    // Located is not enough: a tier that has bytes gives them. Only the shipped listing, with no install to
    // read from, has a name and nothing behind it.
    [Fact]
    public void EveryNameTheProjectLists_ReadsWhereItsTierHasBytes()
    {
        var (listed, resolver) = ProjectWithoutAnInstall();

        var unread = ListedNames(listed)
            .Select(name => Located(resolver, name)!)
            .Where(location => location.Tier != GameAssetTier.Shipped && resolver.Read(location) is null)
            .Select(location => location.RequestedPath);

        Assert.Empty(unread);
        Assert.Equal(PackedIconPng, resolver.Read(resolver.LocateIcon(PackedIcon)!));
    }

    [Fact]
    public void AShippedFile_WithNoInstall_ResolvesAsShipped_WithNoBytes()
    {
        var (_, resolver) = ProjectWithoutAnInstall();

        var location = resolver.Locate("Data/Art/Models/Shipped_frigate.alo");

        Assert.Equal(GameAssetTier.Shipped, location?.Tier);
        Assert.Null(resolver.Read(location!));
    }
}