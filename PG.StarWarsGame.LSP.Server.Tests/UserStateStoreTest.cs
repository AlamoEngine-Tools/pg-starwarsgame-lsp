// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.Server.Tests;

/// <summary>What follows the person across every project, by UI path (#505).</summary>
public sealed class UserStateStoreTest
{
    private static readonly string Home = Path.Combine(Path.GetPathRoot(Path.GetFullPath("."))!, "home");

    private static readonly string FilePath = Path.Combine(Home, ".aetswg", "settings", "user.state.json");

    private static UserStateStore NewStore(MockFileSystem fs)
    {
        return new UserStateStore(Home, new FileHelper(fs), new NullCrossProcessLock(),
            NullLogger<UserStateStore>.Instance, ResxMessageCatalog.Server("en"));
    }

    private static async Task<UserStateDto> Set(UserStateStore store, SetUserEntryParams entry)
    {
        return await new SetUserEntryHandler(store).Handle(entry, CancellationToken.None);
    }

    [Fact]
    public async Task DockWidth_IsKeptInTheUsersHome()
    {
        var fs = new MockFileSystem();
        await Set(NewStore(fs), new SetUserEntryParams("storyGraph/dock", new DockSize { Width = 420 }, null, null));

        var state = await new GetUserStateHandler(NewStore(fs)).Handle(new GetUserStateParams(),
            CancellationToken.None);

        var dock = Assert.Single(state.Docks);
        Assert.Equal("storyGraph/dock", dock.Path);
        Assert.Equal(420, dock.Value.Width);
        var written = JsonNode.Parse(fs.File.ReadAllText(FilePath))!.AsObject();
        Assert.Equal("aetswg.UserState", (string?)written["_type"]);
        Assert.Equal("aetswg.DockSize", (string?)written["docks"]!["storyGraph/dock"]!["_type"]);
    }

    // One server runs per project, and every one of them writes this file. A write from one never
    // drops what another wrote since this one read the file.
    [Fact]
    public async Task TwoServers_EachKeepWhatTheOtherWrote()
    {
        var fs = new MockFileSystem();
        var first = NewStore(fs);
        var second = NewStore(fs);
        first.Get();
        second.Get();

        await Set(first, new SetUserEntryParams("storyGraph/dock", new DockSize { Width = 400 }, null, null));
        await Set(second, new SetUserEntryParams("preview/dock", new DockSize { Width = 300 }, null, null));

        Assert.Equal(2, NewStore(fs).Get().Docks.Count);
        // ...and a read sees the other server's write without a restart.
        Assert.Equal(2, first.Get().Docks.Count);
    }

    [Fact]
    public async Task Room_RoundTripsWithItsLightsAndCameraPresets()
    {
        var fs = new MockFileSystem();
        var room = new PreviewRoom
        {
            Grid = true,
            Background = "starfield",
            Lights = new PreviewLightRig
            {
                Sun = new PreviewDirectionalLight
                    { Azimuth = 10, Elevation = 45, Colour = [1, 0.5, 0.25], Intensity = 0.5 }
            },
            CameraPresets = [new PreviewCameraPreset { Id = "c1", Name = "Front", Distance = 2, Bone = null }],
            CollapsedPanels = ["lights"]
        };

        await Set(NewStore(fs), new SetUserEntryParams("preview/room", null, room, null));

        var stored = Assert.Single(NewStore(fs).Get().Rooms).Value;
        Assert.Equal([1, 0.5, 0.25], stored.Lights.Sun.Colour);
        Assert.Equal("Front", Assert.Single(stored.CameraPresets).Name);
        Assert.Equal(["lights"], stored.CollapsedPanels);
        Assert.Equal("starfield", stored.Background);
    }

    [Fact]
    public async Task EntryWithTwoValues_IsRefused()
    {
        await Assert.ThrowsAsync<ArgumentException>(() => Set(NewStore(new MockFileSystem()),
            new SetUserEntryParams("x", new DockSize(), null, new EncyclopediaScreen())));
    }

    // The story graph's dotted grid is a choice about the viewer, not about the mod (#223): it follows
    // the person from one project to the next.
    [Fact]
    public async Task CanvasView_IsKeptAtItsPath()
    {
        var fs = new MockFileSystem();
        await Set(NewStore(fs),
            new SetUserEntryParams("storyGraph/canvas", null, null, null, new CanvasView { Grid = false }));

        var state = await new GetUserStateHandler(NewStore(fs)).Handle(new GetUserStateParams(),
            CancellationToken.None);

        var canvas = Assert.Single(state.Canvases);
        Assert.Equal("storyGraph/canvas", canvas.Path);
        Assert.False(canvas.Value.Grid);
        var written = JsonNode.Parse(fs.File.ReadAllText(FilePath))!.AsObject();
        Assert.Equal("aetswg.CanvasView", (string?)written["canvases"]!["storyGraph/canvas"]!["_type"]);
    }

    [Fact]
    public void CanvasView_ShowsTheGridByDefault()
    {
        Assert.True(new CanvasView().Grid);
    }

    [Fact]
    public async Task CanvasViewBesideAnotherValue_IsRefused()
    {
        await Assert.ThrowsAsync<ArgumentException>(() => Set(NewStore(new MockFileSystem()),
            new SetUserEntryParams("x", new DockSize(), null, null, new CanvasView())));
    }

    // How a story is played forward and what its canvas leaves out while it runs: the simulator's speed,
    // auto-resume and lenses. Per person, as the grid is.
    [Fact]
    public async Task SimulationView_IsKeptAtItsPath()
    {
        var fs = new MockFileSystem();
        var view = new SimulationView
        {
            Pace = "step", TicksPerSecond = 4, AutoResume = false, ActiveOnly = false, HideFlow = true, HideLua = true
        };
        await Set(NewStore(fs),
            new SetUserEntryParams("storyGraph/simulation", null, null, null, null, view));

        var state = await new GetUserStateHandler(NewStore(fs)).Handle(new GetUserStateParams(),
            CancellationToken.None);

        var simulation = Assert.Single(state.Simulations);
        Assert.Equal("storyGraph/simulation", simulation.Path);
        Assert.Equal(view, simulation.Value);
        var written = JsonNode.Parse(fs.File.ReadAllText(FilePath))!.AsObject();
        Assert.Equal("aetswg.SimulationView",
            (string?)written["simulations"]!["storyGraph/simulation"]!["_type"]);
    }

    [Fact]
    public void SimulationView_PlaysAtOneTickPerSecondAndShowsThePathTakenByDefault()
    {
        Assert.Equal(
            new SimulationView
            {
                Pace = "custom", TicksPerSecond = 1, AutoResume = true, ActiveOnly = true, HideFlow = false,
                HideLua = false
            },
            new SimulationView());
    }

    [Fact]
    public async Task SimulationViewBesideAnotherValue_IsRefused()
    {
        await Assert.ThrowsAsync<ArgumentException>(() => Set(NewStore(new MockFileSystem()),
            new SetUserEntryParams("x", null, null, null, new CanvasView(), new SimulationView())));
    }

    [Fact]
    public async Task EntryWithNoValue_RemovesWhatIsAtItsPath()
    {
        var store = NewStore(new MockFileSystem());
        await Set(store, new SetUserEntryParams("encyclopedia/screen", null, null,
            new EncyclopediaScreen { Width = 1920, Height = 1080 }));

        var state = await Set(store, new SetUserEntryParams("encyclopedia/screen", null, null, null));

        Assert.Empty(state.Screens);
    }

    [Fact]
    public void NewerFile_IsNotReadAndLeftIntact()
    {
        const string newer = """{ "_type": "aetswg.UserState", "_typeVersion": "aetswg-99.0.0" }""";
        var fs = new MockFileSystem();
        fs.AddFile(FilePath, new MockFileData(newer));
        var store = NewStore(fs);

        // Refused, and said: a write the client is told succeeded is a value it stops keeping.
        Assert.Throws<InvalidOperationException>(() => store.Update(_ => new UserState()));

        Assert.Equal(newer, fs.File.ReadAllText(FilePath));
    }

    [Fact]
    public void Document_StillHasThePinnedShape()
    {
        Assert.True(
            UserStateDocument.Shape.Matches(typeof(UserState), UserStateDocument.Version, UserStateDocument.Inventory),
            $"'{UserStateDocument.TypeName}' changed shape. Bump its version, add a step that writes it, and "
            + $"re-pin the signature: {Core.Persistence.DocumentSignature.Of(typeof(UserState), UserStateDocument.Inventory)}");
    }
}