// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Server.ModBrowser;
using PG.StarWarsGame.LSP.Server.Tests.Story;
using PG.StarWarsGame.LSP.Story.Discovery;
using PG.StarWarsGame.LSP.Story.Model;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     The Story outline (#383): a page per campaign, an entry per faction the campaign declares a
///     story for, and under an entry its battles in the order the story reaches them. A projection
///     of what the story model service already answers; nothing new is indexed.
/// </summary>
public sealed class StoryOutlineSourceTest
{
    private const string Campaigns = "file:///c:/work/mod/data/xml/campaigns.xml";
    private const string GalacticPage = StoryOutlineSource.PagePrefix + "GC";
    private const string TutorialPage = StoryOutlineSource.PagePrefix + "Tutorial";

    /// <summary>
    ///     Two campaigns in document order: GC with a Rebel and an Empire story - out of name order -
    ///     and Tutorial with an Empire story. Every faction plays the battle fixture's story, with
    ///     its two battles ranked against both their name order and the order the model lists them
    ///     in: M5 is reached first, M2 second.
    /// </summary>
    private sealed class TwoCampaigns : IStoryModelService
    {
        private static readonly StoryModelKey[] s_keys =
            [new("GC", "Rebel"), new("GC", "Empire"), new("Tutorial", "Empire")];

        private static readonly StoryCampaignModel s_model = Reranked(StoryBattleFixture.BuildModel());

        private static StoryCampaignModel Reranked(StoryCampaignModel model)
        {
            return model with
            {
                Battles =
                [
                    .. model.Battles.Select(b => b with { Rank = b.Key == StoryBattleFixture.M5Key ? 0 : 1 })
                        .OrderBy(b => b.Key, StringComparer.Ordinal)
                ]
            };
        }

        public IReadOnlyList<string> GetCampaignNames()
        {
            return ["GC", "Tutorial"];
        }

        public IReadOnlyList<StoryModelKey> GetModelKeys()
        {
            return s_keys;
        }

        public StoryCampaignModel? GetCampaignModel(string campaignName, string faction)
        {
            return s_keys.Contains(new StoryModelKey(campaignName, faction)) ? s_model : null;
        }

        public IReadOnlyList<StoryCampaignModel> GetModelsContaining(string canonicalUri)
        {
            return [];
        }

        public StoryChainScanResult GetChainResult()
        {
            return StoryChainScanResult.Empty with
            {
                Campaigns =
                [
                    new StoryCampaignChain("GC",
                    [
                        new StoryFactionManifest("Rebel", "Story_Plots_Rebel.xml"),
                        new StoryFactionManifest("Empire", StoryBattleFixture.FactionManifest)
                    ]),
                    new StoryCampaignChain("Tutorial",
                        [new StoryFactionManifest("Empire", StoryBattleFixture.FactionManifest)])
                ]
            };
        }

        public IReadOnlyList<string> GetInvalidatedCampaigns()
        {
            return [];
        }
    }

    /// <summary>The mod defines GC; nothing in the project's files defines Tutorial, which is the game's.</summary>
    private static GameIndex Index()
    {
        var campaign = new GameSymbol("GC", GameSymbolKind.XmlObject, "Campaign", new FileOrigin(Campaigns, 4, null),
            null);
        var tutorial = new GameSymbol("Tutorial", GameSymbolKind.XmlObject, "Campaign",
            new UnknownOrigin("baseline"), null);
        return GameIndex.Empty with
        {
            Baseline = BaselineIndex.Empty with
            {
                Symbols = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("Tutorial", [tutorial])
            },
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(Campaigns, new DocumentIndex(Campaigns, 1, [campaign], [], LayerRank: 1, LayerName: "Mod")),
            WorkspaceDefinitions = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
                .Add("GC", [campaign])
        };
    }

    private static StoryOutlineSource Source()
    {
        return new StoryOutlineSource(new TwoCampaigns(), new FakeGameIndexService(Index()));
    }

    private static GetSymbolPageResult Page(string page, string? query = null, int offset = 0, int limit = 200,
        SymbolParent? parent = null)
    {
        return Source().Page(new GetSymbolPageParams(page)
            { Query = query, Offset = offset, Limit = limit, Parent = parent });
    }

    [Fact]
    public void TheSource_ServesTheStoryOutline()
    {
        Assert.Equal([SymbolOutlines.Story], Source().Outlines);
    }

    [Fact]
    public void TheOutline_HasAPagePerCampaign_InDocumentOrder_CountingItsFactions()
    {
        var pages = Source().Pages(SymbolOutlines.Story);

        Assert.Equal([new SymbolPageSummary(GalacticPage, 2), new SymbolPageSummary(TutorialPage, 1)], pages);
    }

    [Fact]
    public void TheSource_OwnsAStoryPage_AndNoOtherSourcesPage()
    {
        var source = Source();

        Assert.True(source.Owns(GalacticPage));
        Assert.False(source.Owns("xml:Campaign"));
    }

    /// <summary>
    ///     A campaign's factions are separate stories and never merged, so each is an entry: named by
    ///     the faction, and looked up by campaign and faction, which is what opens its graph.
    /// </summary>
    [Fact]
    public void APage_ListsOneEntryPerCampaignFaction_InDocumentOrder()
    {
        var page = Page(GalacticPage);

        Assert.Equal(2, page.Total);
        Assert.Equal(["Rebel", "Empire"], page.Rows.Select(r => r.Name));
        Assert.Equal(["GC/Rebel", "GC/Empire"], page.Rows.Select(r => r.Id));
        Assert.All(page.Rows, r => Assert.Equal(GalacticPage, r.Page));
    }

    [Fact]
    public void AnEntry_ComesFromTheLayerThatDefinesItsCampaign_ElseFromTheGame()
    {
        var defined = Assert.Single(Page(GalacticPage, "Rebel").Rows);
        var shipped = Assert.Single(Page(TutorialPage).Rows);

        Assert.Equal(("layer:1", "Mod"), (defined.Origin, defined.OriginName));
        Assert.Equal(("game", null), (shipped.Origin, shipped.OriginName));
    }

    [Fact]
    public void APage_IsSearchedAndCut_LikeEveryOtherPage()
    {
        var searched = Page(GalacticPage, "emp");
        var cut = Page(GalacticPage, offset: 1, limit: 1);

        Assert.Equal(1, searched.Total);
        Assert.Equal("Empire", Assert.Single(searched.Rows).Name);
        Assert.Equal(2, cut.Total);
        Assert.Equal("Empire", Assert.Single(cut.Rows).Name);
    }

    [Fact]
    public void ANode_IsTheFactionsEntry_WithItsBattlesCounted_AndNoEntryForAFactionWithoutAStory()
    {
        var source = Source();

        var node = source.Node(GalacticPage, "GC/Empire");
        var missing = source.Node(GalacticPage, "GC/Underworld");

        Assert.Equal("Empire", node.Entry?.Name);
        Assert.Equal([new SymbolRelation(StoryOutlineSource.BattlesRelation, 2, null)], node.Relations);
        Assert.Null(missing.Entry);
    }

    /// <summary>
    ///     A faction's story has no preview tiles; what it opens into is its graph, which is the
    ///     client's page to build (#385). Until an entry says otherwise, opening one only selects it.
    /// </summary>
    [Fact]
    public void ANode_SaysAFactionsStoryHasNoPreview()
    {
        var node = Source().Node(GalacticPage, "GC/Empire");

        Assert.Equal(new SymbolAction("open", "noPreview"), node.Open);
    }

    /// <summary>
    ///     The order the player meets the battles - the model's rank - and neither the order the
    ///     files sort in nor the order the model happens to hold them in.
    /// </summary>
    [Fact]
    public void AFactionsBattles_AreListedInPlayOrder()
    {
        var battles = Page(GalacticPage,
            parent: new SymbolParent(GalacticPage, "GC/Empire", StoryOutlineSource.BattlesRelation));

        Assert.Equal(2, battles.Total);
        Assert.Equal([StoryBattleFixture.M5Key, StoryBattleFixture.M2Key], battles.Rows.Select(r => r.Id));
    }
}