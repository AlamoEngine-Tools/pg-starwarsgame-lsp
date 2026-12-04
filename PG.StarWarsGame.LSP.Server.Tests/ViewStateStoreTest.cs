// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Tests.Story;

namespace PG.StarWarsGame.LSP.Server.Tests;

/// <summary>What the panels keep for a project between sessions, by UI path (#381).</summary>
public sealed class ViewStateStoreTest
{
    private const string OriginPin = "modBrowser/searchPlate/origin";

    private static string Rooted(string sub)
    {
        return Path.Combine(Path.GetPathRoot(Path.GetFullPath("."))!, sub);
    }

    private static ViewStateStore NewStore(MockFileSystem fs)
    {
        var config = WorkspaceConfiguration.Empty with
        {
            Layers =
            [
                new ProjectLayer(1, "Mod", [], [], [], [], null,
                    Path.Combine(Rooted("proj"), "mod.pgproj"))
            ]
        };
        return new ViewStateStore(
            new StoryCommandTestFixtures.StubReloadService(config),
            new FileHelper(fs),
            NullLogger<ViewStateStore>.Instance, ResxMessageCatalog.Server("en"));
    }

    private static string SidecarPath()
    {
        return Path.Combine(Rooted("proj"), ".aetswg", "settings", "view.state.json");
    }

    private static async Task<ViewStateDto> Pin(ViewStateStore store, string path, IReadOnlyList<string>? values)
    {
        return await new SetViewPinHandler(store).Handle(new SetViewPinParams(path, values), CancellationToken.None);
    }

    [Fact]
    public async Task NothingPinned_ByDefault()
    {
        var state = await new GetViewStateHandler(NewStore(new MockFileSystem()))
            .Handle(new GetViewStateParams(), CancellationToken.None);

        Assert.Empty(state.Pins);
    }

    [Fact]
    public async Task Pin_IsKeptAcrossStoreInstances()
    {
        var fs = new MockFileSystem();
        await Pin(NewStore(fs), OriginPin, ["layer:MyMod", "game"]);

        var state = await new GetViewStateHandler(NewStore(fs))
            .Handle(new GetViewStateParams(), CancellationToken.None);

        var pin = Assert.Single(state.Pins);
        Assert.Equal(OriginPin, pin.Path);
        Assert.Equal(["layer:MyMod", "game"], pin.Values);
    }

    [Fact]
    public async Task Pin_ReplacesTheOneAtItsPath_AndLeavesTheOthers()
    {
        var store = NewStore(new MockFileSystem());
        await Pin(store, OriginPin, ["game"]);
        await Pin(store, "modBrowser/searchPlate/behaves", ["Hero"]);

        var state = await Pin(store, OriginPin, ["layer:MyMod"]);

        Assert.Equal(2, state.Pins.Count);
        Assert.Equal(["layer:MyMod"], state.Pins.Single(p => p.Path == OriginPin).Values);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task NoValues_Unpins(bool asNull)
    {
        var store = NewStore(new MockFileSystem());
        await Pin(store, OriginPin, ["game"]);

        var state = await Pin(store, OriginPin, asNull ? null : []);

        Assert.Empty(state.Pins);
    }

    [Theory]
    [InlineData("")]
    [InlineData("  ")]
    public async Task BlankPath_IsRefused(string path)
    {
        var store = NewStore(new MockFileSystem());

        await Assert.ThrowsAsync<ArgumentException>(() => Pin(store, path, ["game"]));
        Assert.Empty(store.Get().Pins);
    }

    [Fact]
    public async Task File_CarriesItsEnvelope_AndTheUiPathAsItsKey()
    {
        var fs = new MockFileSystem();
        await Pin(NewStore(fs), OriginPin, ["layer:MyMod"]);

        var written = JsonNode.Parse(fs.File.ReadAllText(SidecarPath()))!.AsObject();
        Assert.Equal("aetswg.ViewState", (string?)written["_type"]);
        Assert.Equal(ViewStateDocument.Version.ToString(), (string?)written["_typeVersion"]);
        Assert.Equal("layer:MyMod", (string?)written["pins"]![OriginPin]![0]);
    }

    [Fact]
    public void NewerFile_IsNotReadAndLeftIntact()
    {
        const string newer =
            """{ "_type": "aetswg.ViewState", "_typeVersion": "aetswg-99.0.0", "pins": { "x": ["game"] } }""";
        var fs = new MockFileSystem();
        fs.AddFile(SidecarPath(), new MockFileData(newer));
        var store = NewStore(fs);

        Assert.Empty(store.Get().Pins);
        store.Set(new ViewState());

        Assert.Equal(newer, fs.File.ReadAllText(SidecarPath()));
    }

    [Fact]
    public void Document_StillHasThePinnedShape()
    {
        Assert.True(
            ViewStateDocument.Shape.Matches(typeof(ViewState), ViewStateDocument.Version),
            $"'{ViewStateDocument.TypeName}' changed shape. Bump its version, add a migration from the old one, "
            + "and re-pin the signature.");
    }
}