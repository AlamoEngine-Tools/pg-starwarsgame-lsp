// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Testing;

namespace PG.StarWarsGame.LSP.Core.Tests.Workspace;

public sealed class ProjectLayerMapTest
{
    private static readonly FileHelper Helper = new(new MockFileSystem());

    public static TheoryData<string> Setups => new(ProjectSetup.Names);

    private static string Root(string sub)
    {
        return Path.Combine(Path.GetPathRoot(Path.GetFullPath("."))!, sub);
    }

    private static string Uri(params string[] segments)
    {
        return Helper.PathToFileUri(Path.Combine(segments));
    }

    private static ProjectLayer Layer(int rank, string name, params string[] xmlDirs)
    {
        return new ProjectLayer(rank, name, xmlDirs, [], [], [], null);
    }

    [Fact]
    public void GetLayer_GivesTheRankAndTheNameOfTheFilesLayer()
    {
        IProjectLayerMap map = new ProjectLayerMap(Helper);
        map.SetLayers([Layer(0, "Core Library", Root("dep")), Layer(1, "My Mod", Root("mod"))]);

        Assert.Equal((0, "Core Library"), map.GetLayer(Uri(Root("dep"), "a.xml")));
        Assert.Equal((1, "My Mod"), map.GetLayer(Uri(Root("mod"), "a.xml")));
    }

    // The index stamps a document with its layer's rank and name. Read in two calls, a reload between
    // them paired the rank of the old layers with a name of the new - or with none.
    [Fact]
    public async Task GetLayer_WhileTheLayersAreReplaced_PairsARankWithItsNameInThatLoad()
    {
        IProjectLayerMap map = new ProjectLayerMap(Helper);
        var shared = Root("shared");
        ProjectLayer[] first = [Layer(0, "alpha", shared)];
        ProjectLayer[] second = [Layer(0, "gamma", Root("other")), Layer(1, "beta", shared)];
        var uri = Uri(shared, "units.xml");
        map.SetLayers(first);

        using var done = new CancellationTokenSource();
        var replacing = Task.Run(() =>
        {
            for (var i = 0; i < 20_000; i++) map.SetLayers(i % 2 == 0 ? second : first);
            done.Cancel();
        }, TestContext.Current.CancellationToken);

        var seen = new HashSet<(int, string?)>();
        while (!done.IsCancellationRequested) seen.Add(map.GetLayer(uri));
        await replacing;

        Assert.Subset(new HashSet<(int, string?)> { (0, "alpha"), (1, "beta") }, seen);
    }

    [Fact]
    public void GetRank_NoLayersSet_ReturnsZero()
    {
        var map = new ProjectLayerMap(Helper);

        Assert.Equal(0, map.GetRank(Uri(Root("eawx"), "data", "xml", "foo.xml")));
    }

    // The editor sends a URI in its case on disk; the layers keep their roots lower-cased.
    [Theory]
    [MemberData(nameof(Setups))]
    public void GetRank_EveryLayersFiles_RankAsThatLayer_InTheCaseTheEditorSends(string name)
    {
        var setup = ProjectSetup.Named(name);
        var map = new ProjectLayerMap(Helper);
        map.SetLayers(setup.Layers);

        for (var rank = 0; rank < setup.Layers.Count; rank++)
        {
            Assert.Equal(rank, map.GetRank(setup.Uri(rank, "Xml/Units.xml")));
            Assert.Equal(rank, map.GetRank(setup.Uri(rank, "Scripts/Library/PGBase.lua")));
            Assert.Equal(rank, map.GetRank(setup.Uri(rank, "Text/MasterTextFile_English.csv")));
            Assert.Equal(rank, map.GetRank(setup.Uri(rank, "Art/Models/Unit.alo")));
        }

        Assert.Equal(setup.Projects, setup.Layers.Select(l => map.GetLayerName(l.Rank)));
    }

    [Fact]
    public void GetRank_FileUnderLayerDirectory_ReturnsThatLayersRank()
    {
        var coreDir = Path.Combine(Root("eawx"), "data", "xml");
        var revDir = Path.Combine(Root("eawx"), "rev", "data", "xml");
        var map = new ProjectLayerMap(Helper);
        map.SetLayers([Layer(0, "Core", coreDir), Layer(1, "Rev", revDir)]);

        Assert.Equal(0, map.GetRank(Uri(coreDir, "units.xml")));
        Assert.Equal(1, map.GetRank(Uri(revDir, "units.xml")));
    }

    [Fact]
    public void GetRank_NestedLayerDirectories_LongestPrefixWins()
    {
        // A higher layer nested inside a lower layer's tree must win by longest prefix.
        var outer = Path.Combine(Root("eawx"), "data");
        var inner = Path.Combine(Root("eawx"), "data", "addon", "xml");
        var map = new ProjectLayerMap(Helper);
        map.SetLayers([Layer(0, "Outer", outer), Layer(2, "Inner", inner)]);

        Assert.Equal(2, map.GetRank(Uri(inner, "thing.xml")));
        Assert.Equal(0, map.GetRank(Uri(outer, "xml", "thing.xml")));
    }

    [Fact]
    public void GetRank_FileOutsideAllLayers_DefaultsToHighestRank()
    {
        var coreDir = Path.Combine(Root("eawx"), "data", "xml");
        var revDir = Path.Combine(Root("eawx"), "rev", "data", "xml");
        var map = new ProjectLayerMap(Helper);
        map.SetLayers([Layer(0, "Core", coreDir), Layer(3, "Rev", revDir)]);

        // An ad-hoc file opened outside any project layer should still win, so it takes the top rank.
        Assert.Equal(3, map.GetRank(Uri(Root("somewhere"), "else", "loose.xml")));
    }

    /// <summary>
    ///     The same file arrives spelled by the file system, by the client and by the protocol's
    ///     DocumentUri, which lowercases a drive letter. A case-sensitive prefix match sent a
    ///     dependency's document to the top rank, where it read as the project's own.
    /// </summary>
    [Fact]
    public void GetRank_FoldsCaseLikeEveryOtherDocumentLookup()
    {
        var coreDir = Path.Combine(Root("eawx"), "data", "xml");
        var revDir = Path.Combine(Root("rev"), "data", "xml");
        var map = new ProjectLayerMap(Helper);
        map.SetLayers([Layer(0, "Core", coreDir), Layer(1, "Rev", revDir)]);

        var spelledByTheFileSystem = Uri(coreDir, "units.xml");
        var spelledByTheProtocol = spelledByTheFileSystem.Replace("file:///", "file:///").ToLowerInvariant();

        Assert.Equal(0, map.GetRank(spelledByTheFileSystem));
        Assert.Equal(0, map.GetRank(spelledByTheProtocol));
    }

    [Fact]
    public void GetLayerName_ReturnsNameForRank_NullForUnknown()
    {
        var map = new ProjectLayerMap(Helper);
        map.SetLayers([Layer(0, "Core", Path.Combine(Root("eawx"), "data", "xml"))]);

        Assert.Equal("Core", map.GetLayerName(0));
        Assert.Null(map.GetLayerName(5));
    }
}
