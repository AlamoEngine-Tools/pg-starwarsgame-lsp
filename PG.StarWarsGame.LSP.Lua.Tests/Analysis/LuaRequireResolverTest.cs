// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Lua.Analysis;

namespace PG.StarWarsGame.LSP.Lua.Tests.Analysis;

/// <summary>
///     A require resolves the way the game's <c>LUA_PATH</c> does: the name as written, pasted into
///     the game folder and each script directory in turn, the first file found winning.
/// </summary>
public sealed class LuaRequireResolverTest
{
    private static readonly IReadOnlyDictionary<string, DocumentIndex> WorkspaceDocs = MakeDocs(
        "file:///mod/data/scripts/library/pgstatemachine.lua",
        "file:///mod/data/scripts/library/eawx-std/modcontentloader.lua",
        "file:///mod/data/scripts/customfactionname.lua",
        "file:///mod/data/scripts/miscellaneous/fleetevents.lua",
        "file:///mod/data/scripts/library/spawn-sets/independent_forces.lua",
        "file:///mod/data/scripts/library/a.b.lua",
        "file:///mod/data/scripts/story/plot.lua"
    );

    private static Dictionary<string, DocumentIndex> MakeDocs(params string[] uris)
    {
        return MakeDocs(uris.Select((u, i) => (u, i)));
    }

    private static Dictionary<string, DocumentIndex> MakeDocs(IEnumerable<(string Uri, int Rank)> entries)
    {
        var dict = new Dictionary<string, DocumentIndex>(StringComparer.OrdinalIgnoreCase);
        foreach (var (uri, rank) in entries)
            dict[uri] = new DocumentIndex(uri, 1, [], [], LayerRank: rank);
        return dict;
    }

    [Theory]
    [InlineData("PGStateMachine", "file:///mod/data/scripts/library/pgstatemachine.lua")]
    [InlineData("pgstatemachine", "file:///mod/data/scripts/library/pgstatemachine.lua")]
    [InlineData("FleetEvents", "file:///mod/data/scripts/miscellaneous/fleetevents.lua")]
    [InlineData("eawx-std/ModContentLoader", "file:///mod/data/scripts/library/eawx-std/modcontentloader.lua")]
    [InlineData("eawx-std\\ModContentLoader", "file:///mod/data/scripts/library/eawx-std/modcontentloader.lua")]
    [InlineData("spawn-sets/INDEPENDENT_FORCES", "file:///mod/data/scripts/library/spawn-sets/independent_forces.lua")]
    [InlineData("Data/Scripts/Story/Plot", "file:///mod/data/scripts/story/plot.lua")]
    public void Resolve_ANameOnTheSearchPath_ReturnsItsDocument(string name, string expected)
    {
        Assert.Equal(expected, LuaRequireResolver.Resolve(name, WorkspaceDocs));
    }

    [Fact]
    public void Resolve_NoMatch_ReturnsNull()
    {
        Assert.Null(LuaRequireResolver.Resolve("NonExistentModule", WorkspaceDocs));
    }

    // Data/Scripts itself is no script directory: a file there is reached by no bare name.
    [Fact]
    public void Resolve_AScriptOutsideTheSearchDirectories_IsNotReached()
    {
        Assert.Null(LuaRequireResolver.Resolve("CustomFactionName", WorkspaceDocs));
    }

    // Lua 5.0's require turns no dot into a separator.
    [Fact]
    public void Resolve_DotsStayDots()
    {
        Assert.Equal("file:///mod/data/scripts/library/a.b.lua",
            LuaRequireResolver.Resolve("a.b", WorkspaceDocs));
    }

    // A relative name is joined onto the search directories, never onto the calling script: from
    // Library, ../Story/Plot is Data/Scripts/Story/Plot.lua whoever requires it.
    [Theory]
    [InlineData("../Story/Plot", "file:///mod/data/scripts/story/plot.lua")]
    [InlineData("./PGStateMachine", "file:///mod/data/scripts/library/pgstatemachine.lua")]
    public void Resolve_ARelativeName_JoinsTheSearchDirectories(string name, string expected)
    {
        Assert.Equal(expected, LuaRequireResolver.Resolve(name, WorkspaceDocs));
    }

    [Fact]
    public void Resolve_ASiblingOfTheCallerOutsideTheSearchPath_IsNotReached()
    {
        var docs = MakeDocs("file:///mod/data/scripts/custom/caller.lua",
            "file:///mod/data/scripts/custom/sibling.lua");

        Assert.Null(LuaRequireResolver.Resolve("./sibling", docs));
    }

    // ── which file wins ──────────────────────────────────────────────────────

    [Fact]
    public void Resolve_OnePathInSeveralLayers_TheHighestLayerWins()
    {
        const string lower = "file:///base/data/scripts/library/foo.lua";
        const string higher = "file:///addon/data/scripts/library/foo.lua";
        var docs = MakeDocs([(lower, 1), (higher, 2)]);

        Assert.Equal(higher, LuaRequireResolver.Resolve("foo", docs));
    }

    // The search path is walked template by template, every layer tried for each: an earlier
    // directory in a lower layer beats a later directory in a higher one.
    [Fact]
    public void Resolve_TheSearchOrderBeatsTheLayer()
    {
        const string library = "file:///base/data/scripts/library/foo.lua";
        const string story = "file:///addon/data/scripts/story/foo.lua";
        var docs = MakeDocs([(library, 1), (story, 5)]);

        Assert.Equal(library, LuaRequireResolver.Resolve("foo", docs));
    }

    // ── the name that loads a script ─────────────────────────────────────────

    [Theory]
    [InlineData("file:///mod/data/scripts/library/pgstatemachine.lua", "pgstatemachine")]
    [InlineData("file:///mod/data/scripts/miscellaneous/fleetevents.lua", "fleetevents")]
    [InlineData("file:///mod/data/scripts/library/eawx-std/modcontentloader.lua", "eawx-std/modcontentloader")]
    [InlineData("file:///mod/data/scripts/customfactionname.lua", "data/scripts/customfactionname")]
    public void NameFor_IsTheShortestNameThatLoadsTheScript(string uri, string expected)
    {
        Assert.Equal(expected, LuaRequireResolver.NameFor(uri, WorkspaceDocs));
    }

    // A name an earlier directory answers loads that file instead.
    [Fact]
    public void NameFor_AScriptAnEarlierDirectoryShadows_IsNamedByItsFullPath()
    {
        const string story = "file:///mod/data/scripts/story/pgstatemachine.lua";
        var docs = MakeDocs("file:///mod/data/scripts/library/pgstatemachine.lua", story);

        Assert.Equal("data/scripts/story/pgstatemachine", LuaRequireResolver.NameFor(story, docs));
    }
}