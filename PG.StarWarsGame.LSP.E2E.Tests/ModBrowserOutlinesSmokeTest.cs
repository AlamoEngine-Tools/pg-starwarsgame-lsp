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
}