// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.ModBrowser;
using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     A person's layout of a preview page (#347), kept for them across every project under the page
///     it belongs to, and taken away again by a reset.
/// </summary>
public sealed class SetTileLayoutHandlerTest
{
    private sealed class Store : IUserStateStore
    {
        public UserState State { get; private set; } = new();

        public UserState Get()
        {
            return State;
        }

        public UserState Update(Func<UserState, UserState> update)
        {
            return State = update(State);
        }
    }

    private static readonly TileLayout s_layout = new()
    {
        Columns = 2,
        Tiles =
        [
            new LayoutTile { Id = "identity", Width = 2, Height = 1 },
            new LayoutTile { Id = "problems", Y = 1, Width = 2, Height = 2 }
        ]
    };

    private static Task<SetTileLayoutResult> Set(Store store, string page, TileLayout? layout)
    {
        return new SetTileLayoutHandler(store).Handle(new SetTileLayoutParams(page, layout),
            TestContext.Current.CancellationToken);
    }

    [Fact]
    public async Task ALayout_IsKeptUnderItsPage_AndAnsweredMerged()
    {
        var store = new Store();

        var result = await Set(store, "unit", s_layout);

        Assert.Equal(s_layout, store.State.Layouts[TileLayoutKeys.Of("unit")]);
        Assert.Equal(s_layout, result.Layout);
        Assert.Contains("hardpoints", result.NewTiles);
    }

    [Fact]
    public async Task AReset_TakesTheSavedLayoutAway_AndAnswersTheDefault()
    {
        var store = new Store();
        await Set(store, "unit", s_layout);

        var result = await Set(store, "unit", null);

        Assert.Empty(store.State.Layouts);
        Assert.Empty(result.NewTiles);
        Assert.Equal(10, result.Layout.Tiles.Count);
    }

    [Fact]
    public async Task ALayoutOfNoPage_OrABrokenOne_IsRefused_AndNothingIsKept()
    {
        var store = new Store();

        await Assert.ThrowsAsync<ArgumentException>(() => Set(store, "noSuchPage", s_layout));
        await Assert.ThrowsAsync<ArgumentException>(() => Set(store, "unit", s_layout with { Columns = 1 }));
        Assert.Empty(store.State.Layouts);
    }

    // Every other XML type is a page of its own, so each keeps its own layout.
    [Fact]
    public async Task AnotherXmlTypesPage_KeepsALayoutOfItsOwn()
    {
        var store = new Store();
        var layout = new TileLayout { Columns = 1, Tiles = [new LayoutTile { Id = "identity", Height = 2 }] };

        await Set(store, "xml:SFXEvent", layout);

        Assert.Equal([TileLayoutKeys.Of("xml:SFXEvent")], store.State.Layouts.Keys);
    }
}