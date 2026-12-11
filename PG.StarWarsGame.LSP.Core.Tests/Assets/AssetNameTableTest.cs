// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;

namespace PG.StarWarsGame.LSP.Core.Tests.Assets;

/// <summary>
///     The resolver's name table (#498): the names a project lists, and the rules a reference as XML writes it
///     is matched by - bare, partial or whole, through the texture lookup's candidates where the kind takes
///     them, and the icons the mega textures pack. The XML checks, hover and completion all ask it, so they
///     cannot disagree about a name.
/// </summary>
public sealed class AssetNameTableTest
{
    private static readonly IReadOnlyList<string> Textures = GameTextureName.Extensions;
    private static readonly IReadOnlyList<string> Models = [".alo"];

    private sealed class Icons(params string[] names) : IIconNameIndex
    {
        public bool Contains(string reference)
        {
            return names.Contains(Path.GetFileNameWithoutExtension(reference), StringComparer.OrdinalIgnoreCase);
        }
    }

    /// <summary>
    ///     The game ships a model and a texture; the root project (rank 1) its own texture and the
    ///     <c>.dds</c> of a name the game ships as <c>.tga</c>; a dependency (rank 0) one more.
    /// </summary>
    private static AssetNameTable Table(IIconNameIndex? icons = null)
    {
        return new AssetNameTable(MergedAssetFileIndex.MergeLayered(
            ["data/art/models/ev_tie.alo", "data/art/textures/hull.tga", "data/art/textures/shipped.dds"],
            [
                ("data/art/textures/own.tga", 1), ("data/art/textures/hull.dds", 1),
                ("data/art/textures/below.tga", 0)
            ]), icons);
    }

    [Theory]
    [InlineData("data/art/models/ev_tie.alo")]
    [InlineData("ev_tie.alo")]
    [InlineData("Models\\EV_TIE.ALO")]
    [InlineData("./Data/Art/Models/Ev_Tie.alo")]
    public void Find_MatchesAName_WholePartialOrBare(string reference)
    {
        // A whole path comes back as written; a partial or bare one as the listing spells it.
        Assert.Equal("data/art/models/ev_tie.alo", Table().Find(reference, Models, AssetLookup.AsWritten),
            StringComparer.OrdinalIgnoreCase);
    }

    [Fact]
    public void Find_AnchorsAPartialNameAtASegment_AndKeepsToTheKindsExtensions()
    {
        Assert.Null(Table().Find("_tie.alo", Models, AssetLookup.AsWritten));
        Assert.Null(Table().Find("ev_tie.alo", Textures, AssetLookup.AsWritten));
    }

    // #420: the name as written, then its first-dot stem as a .dds.
    [Fact]
    public void Find_ThroughTheTextureLookup_TriesTheDdsOfTheStem()
    {
        Assert.Equal("data/art/textures/shipped.dds", Table().Find("shipped.tga", Textures, AssetLookup.Texture));
        Assert.Null(Table().Find("shipped.tga", Textures, AssetLookup.AsWritten));
    }

    // The model loader: the name as written, then its stem as a .alo.
    [Theory]
    [InlineData("EV_TIE")]
    [InlineData("ev_tie.obj")]
    [InlineData("ev_tie.b.alo")]
    public void Find_ThroughTheModelLookup_TriesTheAloOfTheStem(string named)
    {
        Assert.Equal("data/art/models/ev_tie.alo", Table().Find(named, Models, AssetLookup.Model));
        Assert.Null(Table().Find(named, Models, AssetLookup.AsWritten));
    }

    [Fact]
    public void UnreachedDds_IsTheDdsOfAHigherLayer_TheNameAsWrittenWinsOver()
    {
        var table = Table();
        var found = table.Find("hull.tga", Textures, AssetLookup.Texture)!;

        Assert.Equal("data/art/textures/hull.tga", found);
        Assert.Equal("data/art/textures/hull.dds", table.UnreachedDds("hull.tga", found, Textures));
    }

    [Fact]
    public void UnsearchedTga_IsTheTgaOfAMissingDdsName()
    {
        Assert.Equal("own.tga", Table().UnsearchedTga("own.dds", Textures));
        Assert.Null(Table().UnsearchedTga("nothing.dds", Textures));
    }

    [Fact]
    public void IsIcon_AsksTheMegaTextures()
    {
        Assert.True(Table(new Icons("i_button_a_wing")).IsIcon("i_button_a_wing.tga"));
        Assert.False(Table().IsIcon("i_button_a_wing.tga"));
    }

    // Hover lists every file a name may mean, each as shipped or not.
    [Fact]
    public void FindAll_ListsEveryMatch_AndIsShippedSaysWhichTheGameShips()
    {
        var table = Table();

        var matches = table.FindAll("hull.dds", AssetLookup.Texture);

        Assert.Equal(["data/art/textures/hull.dds"], matches);
        Assert.True(table.IsShipped("data/art/textures/hull.tga"));
        Assert.False(table.IsShipped("data/art/textures/hull.dds"));
    }

    // The Mod Browser names where each file comes from: its project's rank, none for the game's.
    [Fact]
    public void LayerOf_IsTheRankOfTheProjectAListedNameComesFrom()
    {
        var table = Table();

        Assert.Equal(1, table.LayerOf("data/art/textures/own.tga"));
        Assert.Equal(0, table.LayerOf("data/art/textures/below.tga"));
        Assert.Null(table.LayerOf("data/art/textures/shipped.dds"));
    }

    [Fact]
    public void Enumerate_ListsEveryNameOfAnExtension()
    {
        Assert.Equal(
            ["data/art/textures/below.tga", "data/art/textures/hull.tga", "data/art/textures/own.tga"],
            Table().Enumerate(".tga").Order(StringComparer.Ordinal));
    }

    // Measured: the game pastes a script's name into each script directory in turn, .lua before .lc;
    // the first that opens is the one loaded. Every file the name would load, in that order.
    [Fact]
    public void ScriptsNamed_FollowsTheGamesSearchPath_FirstIsTheOneLoaded()
    {
        var table = new AssetNameTable(new MergedAssetFileIndex([
            "data/scripts/gameobject/pgbase.lc", "data/scripts/library/pgbase.lua", "data/scripts/story/other.lua"
        ]));

        Assert.Equal(["Data/Scripts/Library/PGBase.lua", "Data/Scripts/GameObject/PGBase.lc"],
            table.ScriptsNamed("PGBase"));
        Assert.Empty(table.ScriptsNamed("Missing"));
    }

    // Measured: LUA_PATH opens with ./?.lua;./?.lc, so the game folder is searched before every
    // script directory.
    [Fact]
    public void ScriptsNamed_SearchesTheGameFolderFirst()
    {
        var table = new AssetNameTable(new MergedAssetFileIndex(["pgbase.lua", "data/scripts/library/pgbase.lua"]));

        Assert.Equal(["PGBase.lua", "Data/Scripts/Library/PGBase.lua"], table.ScriptsNamed("PGBase"));
    }

    // The name is pasted in as written, so a path joins each directory and the game folder alike.
    [Theory]
    [InlineData("SpaceMode/Foo", "data/scripts/ai/spacemode/foo.lua", "Data/Scripts/AI/SpaceMode/Foo.lua")]
    [InlineData("Data/Scripts/Library/PGBase", "data/scripts/library/pgbase.lua", "Data/Scripts/Library/PGBase.lua")]
    [InlineData("SpaceMode\\Foo", "data/scripts/ai/spacemode/foo.lua", "Data/Scripts/AI/SpaceMode/Foo.lua")]
    public void ScriptsNamed_APathJoinsEachDirectory(string name, string listed, string expected)
    {
        var table = new AssetNameTable(new MergedAssetFileIndex([listed]));

        Assert.Equal([expected], table.ScriptsNamed(name));
    }

    // Lua 5.0's require turns no dot into a separator: a.b is the file a.b.lua.
    [Fact]
    public void ScriptsNamed_DotsStayDots()
    {
        var table = new AssetNameTable(new MergedAssetFileIndex(
            ["data/scripts/library/a/b.lua", "data/scripts/library/a.b.lua"]));

        Assert.Equal(["Data/Scripts/Library/a.b.lua"], table.ScriptsNamed("a.b"));
    }

    // Measured: a loose file opens through Windows, which resolves . and .., but the archive lookup
    // collapses neither, so such a name never reaches a packed script.
    [Theory]
    [InlineData("../Story/Plot")]
    [InlineData("./Plot")]
    public void ScriptsNamed_DotSegments_ReachOnlyALooseFile(string name)
    {
        var listed = name.StartsWith("..", StringComparison.Ordinal)
            ? "data/scripts/story/plot.lua"
            : "data/scripts/library/plot.lua";
        var packed = new AssetNameTable(MergedAssetFileIndex.Merge([listed], []));
        var loose = new AssetNameTable(MergedAssetFileIndex.Merge([], [listed]));

        Assert.Empty(packed.ScriptsNamed(name));
        Assert.NotEmpty(loose.ScriptsNamed(name));
    }

    // Several templates can collapse onto one file; it is still one file.
    [Fact]
    public void ScriptsNamed_ListsAFileOnce()
    {
        var table = new AssetNameTable(MergedAssetFileIndex.Merge([], ["data/scripts/story/plot.lua"]));

        Assert.Equal(["Data/Scripts/Story/Plot.lua"], table.ScriptsNamed("../Story/Plot"));
    }

    // A path that climbs out of the game folder names no file the game can open.
    [Fact]
    public void ScriptsNamed_APathAboveTheGameFolder_FindsNothing()
    {
        var table = new AssetNameTable(MergedAssetFileIndex.Merge([], ["plot.lua"]));

        Assert.Empty(table.ScriptsNamed("../Plot"));
    }
}