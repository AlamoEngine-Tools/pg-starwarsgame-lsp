// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.ModBrowser;
using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     The Mod Browser's requests against a real startup (#383). The outlines come from sources the
///     container wires in an order that is the sidebar's, and only a real server proves the three
///     handlers resolve with them and answer one another's keys.
/// </summary>
[Trait("Category", "E2E")]
public sealed class ModBrowserOutlinesSmokeTest(E2eModServerFixture fixture) : IClassFixture<E2eModServerFixture>
{
    private async Task ReadyAsync()
    {
        if (LspTestEnvironment.E2eWorkspacePath is null || LspTestEnvironment.SchemaLocalPath is null)
            throw new Exception("$XunitDynamicSkip$e2e-workspace/ not found; cannot run the Mod Browser test.");

        var completed = await Task.WhenAny(fixture.ScanCompleted,
            Task.Delay(TimeSpan.FromSeconds(60), TestContext.Current.CancellationToken));
        if (completed != fixture.ScanCompleted)
            throw new Exception("$XunitDynamicSkip$Workspace scan did not complete within 60 s.");
    }

    /// <summary>An outline's page key opens the page, and a row's id opens the entry.</summary>
    [Fact]
    public async Task TheGameDataOutline_ListsPages_ThatOpen_WithEntriesThatOpenAsync()
    {
        await ReadyAsync();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));

        var outline = await fixture.Client.SendRequest(new GetSymbolOutlineParams(SymbolOutlines.GameData), cts.Token);
        Assert.NotEmpty(outline.Pages);
        var first = outline.Pages[0];
        var page = await fixture.Client.SendRequest(new GetSymbolPageParams(first.Page) { Limit = 1 }, cts.Token);
        var row = Assert.Single(page.Rows);
        var node = await fixture.Client.SendRequest(new GetSymbolNodeParams(first.Page, row.Id), cts.Token);

        Assert.Equal(first.Count, page.Total);
        Assert.Equal(row.Id, node.Entry?.Id);
    }

    [Fact]
    public async Task TheOutlineAnswer_NamesEveryOutline_InTheOrderASidebarListsThemAsync()
    {
        await ReadyAsync();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));

        var outline = await fixture.Client.SendRequest(new GetSymbolOutlineParams(SymbolOutlines.GameData), cts.Token);

        Assert.Equal(
        [
            SymbolOutlines.GameData, SymbolOutlines.Assets, SymbolOutlines.Scripts, SymbolOutlines.Schema,
            SymbolOutlines.Localisation, SymbolOutlines.Story
        ], outline.Outlines);
    }

    /// <summary>
    ///     A fighter only the game defines behaves like a squadron's unit, and its preview is the Unit
    ///     page (#347). Its kind rests on the list a shipped squadron writes, so only the real baseline
    ///     proves the lists were recorded and read. The first five such fighters are tested.
    /// </summary>
    [Fact]
    public async Task AFighterTheGameDefines_IsASquadronUnit_WithTheUnitPageAsync()
    {
        await ReadyAsync();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        const string gameObjects = "xml:GameObjectType";

        var fighters = await fixture.Client.SendRequest(
            new GetSymbolPageParams(gameObjects) { Kinds = ["SquadronUnit"], Origins = ["game"], Limit = 5 },
            cts.Token);

        Assert.NotEmpty(fighters.Rows);
        foreach (var fighter in fighters.Rows)
        {
            var preview = await fixture.Client.SendRequest(new GetSymbolPreviewParams(gameObjects, fighter.Id),
                cts.Token);
            Assert.Equal(("unit", fighter.Id), (preview.Page, fighter.Id));
        }
    }

    /// <summary>
    ///     A person's layout of a page is what the page is drawn with until it is reset (#347): kept in
    ///     the user state under the server's home, read back by the next preview, and taken away again.
    ///     Only a real server proves the layout crosses the wire both ways and the store is wired in.
    /// </summary>
    [Fact]
    public async Task ASavedLayout_DrawsThePage_UntilItIsResetAsync()
    {
        await ReadyAsync();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        const string gameObjects = "xml:GameObjectType";
        var row = (await fixture.Client.SendRequest(new GetSymbolPageParams(gameObjects) { Limit = 1 }, cts.Token))
            .Rows.Single();
        var before = await fixture.Client.SendRequest(new GetSymbolPreviewParams(gameObjects, row.Id), cts.Token);
        var page = before.Page!;
        var layout = new TileLayout { Columns = 1, Tiles = [new LayoutTile { Id = "identity", Height = 2 }] };

        try
        {
            await fixture.Client.SendRequest(new SetTileLayoutParams(page, layout), cts.Token);
            var saved = await fixture.Client.SendRequest(new GetSymbolPreviewParams(gameObjects, row.Id), cts.Token);

            Assert.Equal(1, saved.Columns);
            Assert.Equal(["identity"], saved.Tiles.Select(t => t.Id));
            Assert.Equal(before.Layout!.Tiles.Count - 1, saved.NewTiles.Count);
            Assert.True(File.Exists(Path.Combine(fixture.UserHomeDirectory, ".aetswg", "settings", "user.state.json")));
        }
        finally
        {
            await fixture.Client.SendRequest(new SetTileLayoutParams(page, null), cts.Token);
        }

        var reset = await fixture.Client.SendRequest(new GetSymbolPreviewParams(gameObjects, row.Id), cts.Token);
        Assert.Equal(before.Tiles.Select(t => t.Id), reset.Tiles.Select(t => t.Id));
        Assert.Empty(reset.NewTiles);
    }

    /// <summary>
    ///     An entry asked for with the path it was reached on (#497) answers as it does at the root
    ///     while no page is registered for it, and everything it lists is a reference. Only a real
    ///     server proves the outlines resolve with the dossier filter and that a request carrying a
    ///     path is accepted.
    /// </summary>
    [Fact]
    public async Task AnEntryAskedForWithItsPath_AnswersAsAtTheRoot_AndListsReferencesAsync()
    {
        await ReadyAsync();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));

        var outline = await fixture.Client.SendRequest(new GetSymbolOutlineParams(SymbolOutlines.GameData), cts.Token);
        var first = outline.Pages[0];
        var page = await fixture.Client.SendRequest(new GetSymbolPageParams(first.Page) { Limit = 2 }, cts.Token);
        Assert.Equal(2, page.Rows.Count);
        var atRoot = await fixture.Client.SendRequest(new GetSymbolNodeParams(first.Page, page.Rows[0].Id), cts.Token);
        var onPath = await fixture.Client.SendRequest(
            new GetSymbolNodeParams(first.Page, page.Rows[0].Id)
                { Path = [new SymbolStep(first.Page, page.Rows[1].Id)] }, cts.Token);

        Assert.NotEmpty(atRoot.Relations);
        Assert.All(atRoot.Relations, r => Assert.Equal(SymbolRoles.Reference, r.Role));
        Assert.Equal(atRoot.Relations, onPath.Relations);
    }

    /// <summary>
    ///     A model's animations are a page of its dossier (#497), and the tree is recursive: an
    ///     animation reached from its model lists that model, as it does at the root. The role and the
    ///     path both cross the wire, and the rules run on the real index. The first model with an
    ///     animation is the one tested.
    /// </summary>
    [Fact]
    public async Task AnAnimationReachedFromItsModel_ListsItsModelAsync()
    {
        await ReadyAsync();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(60));

        var models = await fixture.Client.SendRequest(new GetSymbolPageParams("models") { Limit = 200 }, cts.Token);
        GetSymbolNodeResult? model = null;
        foreach (var row in models.Rows)
        {
            var node = await fixture.Client.SendRequest(new GetSymbolNodeParams("models", row.Id), cts.Token);
            if (node.Relations.Any(r => r is { Relation: "animations", Count: > 0 })) model = node;
            if (model is not null) break;
        }

        if (model?.Entry is not { } entry)
            throw new Exception(
                "$XunitDynamicSkip$No model with an animation among the first 200; nothing to reach one from.");

        Assert.Equal(SymbolRoles.Page, model.Relations.Single(r => r.Relation == "animations").Role);
        var animations = await fixture.Client.SendRequest(
            new GetSymbolPageParams("models") { Parent = new SymbolParent("models", entry.Id, "animations") },
            cts.Token);
        var animation = animations.Rows[0];
        SymbolStep[] beneathItsModel = [new("models", entry.Id)];
        var atRoot = await fixture.Client.SendRequest(new GetSymbolNodeParams("animations", animation.Id), cts.Token);
        var beneath = await fixture.Client.SendRequest(
            new GetSymbolNodeParams("animations", animation.Id) { Path = beneathItsModel }, cts.Token);
        var itsModel = await fixture.Client.SendRequest(new GetSymbolPageParams("animations")
        {
            Parent = new SymbolParent("animations", animation.Id, "model"), Path = beneathItsModel
        }, cts.Token);

        Assert.Contains(atRoot.Relations, r => r is { Relation: "model", Role: SymbolRoles.Page });
        Assert.Contains(beneath.Relations, r => r is { Relation: "model", Role: SymbolRoles.Page });
        Assert.Contains(itsModel.Rows, r => r.Id == entry.Id);
    }
}