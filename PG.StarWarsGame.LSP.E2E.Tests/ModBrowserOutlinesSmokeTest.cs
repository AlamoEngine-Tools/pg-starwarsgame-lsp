// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.ModBrowser;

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
    ///     A model's clips are a page of its dossier (#497), and a clip reached from its model does
    ///     not lead back to it: the role and the path both cross the wire, and the rules run on the
    ///     real index. The first model with a clip is the one tested.
    /// </summary>
    [Fact]
    public async Task AClipReachedFromItsModel_DoesNotLeadBackToItAsync()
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
                "$XunitDynamicSkip$No model with a clip among the first 200; nothing to reach one from.");

        Assert.Equal(SymbolRoles.Page, model.Relations.Single(r => r.Relation == "animations").Role);
        var clips = await fixture.Client.SendRequest(
            new GetSymbolPageParams("models") { Parent = new SymbolParent("models", entry.Id, "animations") },
            cts.Token);
        var clip = clips.Rows[0];
        var atRoot = await fixture.Client.SendRequest(new GetSymbolNodeParams("animations", clip.Id), cts.Token);
        var beneath = await fixture.Client.SendRequest(
            new GetSymbolNodeParams("animations", clip.Id) { Path = [new SymbolStep("models", entry.Id)] },
            cts.Token);

        Assert.Contains(atRoot.Relations, r => r is { Relation: "model", Role: SymbolRoles.Page });
        Assert.DoesNotContain(beneath.Relations, r => r.Relation == "model");
    }
}