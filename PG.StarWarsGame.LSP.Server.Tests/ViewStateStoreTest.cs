// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Persistence;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Persistence;
using PG.StarWarsGame.LSP.Server.Tests.Story;

namespace PG.StarWarsGame.LSP.Server.Tests;

/// <summary>What the panels keep for a project between sessions, by UI path (#381, #505).</summary>
public sealed class ViewStateStoreTest
{
    private const string OriginPin = "modBrowser/searchPlate/origin";
    private const string AddLanguage = "localisation/dialog/add-language";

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
            NullLogger<ViewStateStore>.Instance, ResxMessageCatalog.Server("en"), new NullCrossProcessLock());
    }

    private static string SidecarPath(bool local = false)
    {
        return Path.Combine(Rooted("proj"), ".aetswg", local ? "local" : "settings", "view.state.json");
    }

    private static async Task<ViewStateDto> Pin(
        ViewStateStore store, string path, IReadOnlyList<string>? values, bool local = false)
    {
        return await new SetViewPinHandler(store).Handle(new SetViewPinParams(path, values, local),
            CancellationToken.None);
    }

    private static async Task<ViewStateDto> Set(ViewStateStore store, SetViewEntryParams entry)
    {
        return await new SetViewEntryHandler(store).Handle(entry, CancellationToken.None);
    }

    private static readonly DialogPlacement
        Placement = new() { XRatio = 0.25, YRatio = 0.5, Width = 640, Height = 480 };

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

    // ── the personal document (#505) ─────────────────────────────────────────

    // What one person set for a project stays out of the team's version control: the local
    // document sits beside the shared one, in a folder the generated .gitignore lists.
    [Fact]
    public async Task LocalPin_GoesToTheLocalDocumentOnly()
    {
        var fs = new MockFileSystem();
        var store = NewStore(fs);

        await Pin(store, OriginPin, ["game"], true);

        Assert.True(fs.File.Exists(SidecarPath(true)));
        Assert.False(fs.File.Exists(SidecarPath()));
        Assert.Single(store.Get(true).Pins);
        Assert.Empty(store.Get().Pins);
    }

    [Fact]
    public async Task DialogPlacement_IsKeptAtItsPath_AsATypedObject()
    {
        var fs = new MockFileSystem();
        await Set(NewStore(fs), new SetViewEntryParams(true, AddLanguage, Placement, null, null));

        var state = await new GetViewStateHandler(NewStore(fs))
            .Handle(new GetViewStateParams { Local = true }, CancellationToken.None);

        var entry = Assert.Single(state.Dialogs);
        Assert.Equal(AddLanguage, entry.Path);
        Assert.Equal(Placement, entry.Value);
        var written = JsonNode.Parse(fs.File.ReadAllText(SidecarPath(true)))!.AsObject();
        var stored = written["dialogs"]![AddLanguage]!.AsObject();
        Assert.Equal("aetswg.DialogPlacement", (string?)stored["_type"]);
        Assert.Equal("aetswg-1.0.0", (string?)stored["_typeVersion"]);
    }

    [Fact]
    public async Task WeaponBenchAndFaction_AreKeptBesideEachOther()
    {
        var store = NewStore(new MockFileSystem());
        var bench = new WeaponBench
        {
            Attacker = new Attacker { Damage = 50, DamageType = "Damage_Default", Hitpoint = true },
            Presets =
            [
                new AttackerPreset { Id = "p1", Name = "Ion", Damage = 10, DamageType = "Damage_Ion", Energy = true }
            ]
        };

        await Set(store, new SetViewEntryParams(true, "preview/weaponBench", null, bench, null));
        var state = await Set(store, new SetViewEntryParams(true, "preview/faction", null, null,
            new PreviewFaction { Faction = "Rebel" }));

        Assert.Equal(bench.Presets[0], Assert.Single(Assert.Single(state.WeaponBenches).Value.Presets));
        Assert.Equal("Rebel", Assert.Single(state.Factions).Value.Faction);
    }

    [Fact]
    public async Task EntryWithNoValue_RemovesWhatIsAtItsPath()
    {
        var store = NewStore(new MockFileSystem());
        await Set(store, new SetViewEntryParams(true, AddLanguage, Placement, null, null));

        var state = await Set(store, new SetViewEntryParams(true, AddLanguage, null, null, null));

        Assert.Empty(state.Dialogs);
    }

    // One path holds one element's state; two values in one call is the client's bug.
    [Fact]
    public async Task EntryWithTwoValues_IsRefused()
    {
        var store = NewStore(new MockFileSystem());

        await Assert.ThrowsAsync<ArgumentException>(() => Set(store,
            new SetViewEntryParams(true, AddLanguage, Placement, null, new PreviewFaction())));
        Assert.Empty(store.Get(true).Dialogs);
    }

    [Theory]
    [InlineData("")]
    [InlineData("  ")]
    public async Task EntryWithABlankPath_IsRefused(string path)
    {
        await Assert.ThrowsAsync<ArgumentException>(() => Set(NewStore(new MockFileSystem()),
            new SetViewEntryParams(true, path, Placement, null, null)));
    }

    // A file written before the entries existed is version 1.0.0 with pins only: no step reads it,
    // and it loads as it is (FR-4).
    [Fact]
    public void FileFromBeforeTheEntries_LoadsAsItIs()
    {
        var fs = new MockFileSystem();
        fs.AddFile(SidecarPath(), new MockFileData(
            """{ "_type": "aetswg.ViewState", "_typeVersion": "aetswg-1.0.0", "pins": { "x": ["game"] } }"""));

        var state = NewStore(fs).Get();

        Assert.Equal(["game"], state.Pins["x"]);
        Assert.Empty(state.Dialogs);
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
        // Refused, and said: a write the client is told succeeded is a value it stops keeping.
        Assert.Throws<InvalidOperationException>(() => store.Update(false, _ => new ViewState()));

        Assert.Equal(newer, fs.File.ReadAllText(SidecarPath()));
    }

    [Fact]
    public void Document_StillHasThePinnedShape()
    {
        Assert.True(
            ViewStateDocument.Shape.Matches(typeof(ViewState), ViewStateDocument.Version, ViewStateDocument.Inventory),
            $"'{ViewStateDocument.TypeName}' changed shape. Bump its version, add a step that writes it, and "
            + $"re-pin the signature: {DocumentSignature.Of(typeof(ViewState), ViewStateDocument.Inventory)}");
    }

    // FR-7: each data object carries a pin of its own, which a change to its shape fails alone.
    [Theory]
    [MemberData(nameof(DataObjects))]
    public void DataObject_StillHasItsPinnedShape(string typeName)
    {
        var registration = ViewDataObjects.All.Single(r => r.TypeName == typeName);
        var pin = ViewDataObjects.Shapes.Single(p => p.TypeName == typeName);

        Assert.True(pin.Matches(registration.ClrType!, registration.Current, ViewStateDocument.Inventory),
            $"'{typeName}' changed shape. Bump its version, add a step that writes it, and re-pin "
            + $"the signature: {DocumentSignature.Of(registration.ClrType!, ViewStateDocument.Inventory)}");
    }

    public static TheoryData<string> DataObjects()
    {
        return [.. ViewDataObjects.All.Select(r => r.TypeName)];
    }
}