// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.ModBrowser;
using PG.StarWarsGame.LSP.Server.Story;

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     The Story outline against the vanilla foc/ workspace (#383): the campaigns, factions and
///     battles are the ones a real chain scan and a real story model produce, and the battles are
///     in the order the plots feed puts them in - the two answer from one model.
/// </summary>
[Trait("Category", "E2E")]
public sealed class ModBrowserStoryOutlineSmokeTest(LspServerFixture fixture) : IClassFixture<LspServerFixture>
{
    // The FoC registry ships one story campaign; EaW comments its main campaigns out.
    private const string Campaign = "Full_Story_Campaign_Underworld";
    private const string Faction = "Underworld";
    private const string Page = StoryOutlineSource.PagePrefix + Campaign;
    private const string Entry = Campaign + "/" + Faction;

    private static CancellationTokenSource Timeout()
    {
        return new CancellationTokenSource(TimeSpan.FromSeconds(60));
    }

    private async Task ReadyAsync()
    {
        if (LspTestEnvironment.WorkspacePath is null || LspTestEnvironment.SchemaLocalPath is null)
            throw new Exception(
                "$XunitDynamicSkip$Set LSP_WORKSPACE_PATH and LSP_SCHEMA_LOCAL_PATH to run this test.");

        var completed = await Task.WhenAny(fixture.ScanCompleted,
            Task.Delay(TimeSpan.FromSeconds(60), TestContext.Current.CancellationToken));
        if (completed != fixture.ScanCompleted)
            throw new Exception("$XunitDynamicSkip$Workspace scan did not complete within 60 s.");
    }

    [Fact]
    public async Task TheOutline_HasThePageOfTheStoryCampaign_AndItListsItsFactionAsync()
    {
        await ReadyAsync();
        using var cts = Timeout();

        var outline = await fixture.Client.SendRequest(new GetSymbolOutlineParams(SymbolOutlines.Story), cts.Token);
        var page = await fixture.Client.SendRequest(new GetSymbolPageParams(Page), cts.Token);

        var summary = Assert.Single(outline.Pages, p => p.Page == Page);
        Assert.Equal(summary.Count, page.Total);
        var row = Assert.Single(page.Rows, r => r.Id == Entry);
        Assert.Equal(Faction, row.Name);
    }

    [Fact]
    public async Task AFactionsBattles_AreTheOnesThePlotsFeedLists_InItsOrderAsync()
    {
        await ReadyAsync();
        using var cts = Timeout();
        var plots = await fixture.Client.SendRequest(new GetStoryPlotsParams(), cts.Token);
        var expected = plots.Campaigns.Single(c => c.Name == Campaign).Factions.Single(f => f.Faction == Faction)
            .Battles!.OrderBy(b => b.Rank).Select(b => b.Key).ToList();

        var node = await fixture.Client.SendRequest(new GetSymbolNodeParams(Page, Entry), cts.Token);
        var battles = await fixture.Client.SendRequest(new GetSymbolPageParams(Page)
        {
            Parent = new SymbolParent(Page, Entry, StoryOutlineSource.BattlesRelation), Limit = 1000
        }, cts.Token);

        Assert.NotEmpty(expected);
        Assert.Equal(Entry, node.Entry?.Id);
        Assert.Equal(expected.Count, Assert.Single(node.Relations).Count);
        Assert.Equal(expected, battles.Rows.Select(r => r.Id));
    }
}