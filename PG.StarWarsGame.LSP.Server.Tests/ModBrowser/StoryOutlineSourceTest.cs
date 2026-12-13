// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.ModBrowser;
using PG.StarWarsGame.LSP.Server.ModBrowser.Pages;
using PG.StarWarsGame.LSP.Server.Persistence;
using PG.StarWarsGame.LSP.Server.Tests.Story;
using PG.StarWarsGame.LSP.Story.Discovery;
using PG.StarWarsGame.LSP.Story.Model;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     The campaign's and the faction's dossiers (#497). The way in to a story is the Campaign list
///     of Game Data; a story is what a campaign declares for a faction, so a campaign lists its
///     stories, filtered to the faction on the path, with their battles and scripts below them. A
///     projection of what the story model service already answers; nothing new is indexed.
/// </summary>
public sealed class StoryOutlineSourceTest
{
    private const string Campaigns = "file:///c:/work/mod/data/xml/campaigns.xml";
    private const string BattleScript = "file:///c:/work/mod/data/scripts/story/story_m2_land.lua";
    private const string EmpireManifest = "file:///c:/work/mod/data/xml/story_plots_empire.xml";
    private const string CoreManifest = "file:///c:/work/core/data/xml/Story_Plots_Empire.xml";
    private const string BattleManifest = "file:///c:/work/mod/data/xml/Story_Plots_M2_Land.xml";
    private const string CampaignList = "xml:Campaign";
    private const string FactionList = "xml:Faction";
    private const string StoryPage = StoryOutlineSource.PagePrefix + "GC";
    private const string GalacticSet = "Galactic_Conquests";
    private const string GalacticScript = "Story_Campaign";

    private static readonly SymbolStep s_campaign = new(CampaignList, "GC");
    private static readonly SymbolStep s_empire = new(FactionList, "Empire");

    /// <summary>
    ///     Two campaigns in document order: GC with a Rebel and an Empire story - out of name order -
    ///     and Tutorial with an Empire story. Every faction plays the battle fixture's story, with
    ///     its two battles ranked against both their name order and the order the model lists them
    ///     in: M5 is reached first, M2 second. The Empire's manifest attaches a script no file is.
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
                    // GC is played as the Empire, whose player keeps an AI type; the Rebels are an
                    // AI's. Tutorial says nothing about who plays what.
                    new StoryCampaignChain("GC",
                    [
                        new StoryFactionManifest("Rebel", "Story_Plots_Rebel.xml"),
                        new StoryFactionManifest("Empire", StoryBattleFixture.FactionManifest)
                    ])
                    {
                        PlayerFaction = "Empire",
                        AiControl = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
                        {
                            ["Rebel"] = "BasicRebel", ["Empire"] = "SandboxHuman"
                        }
                    },
                    new StoryCampaignChain("Tutorial",
                        [new StoryFactionManifest("Empire", StoryBattleFixture.FactionManifest)])
                ],
                Manifests =
                [
                    new StoryManifestContents(StoryBattleFixture.FactionManifest, [], [], [GalacticScript])
                ],
                // Every script the chain reaches, a story's own and a battle's alike.
                LuaScripts = [GalacticScript, StoryBattleFixture.M2Script]
            };
        }

        public IReadOnlyList<string> GetInvalidatedCampaigns()
        {
            return [];
        }
    }

    private sealed class NoTags : IVariantTagSource
    {
        public IReadOnlyList<VariantTag>? TryGetTags(string objectId)
        {
            return null;
        }
    }

    /// <summary>
    ///     The mod defines GC, as a member of the campaign set <see cref="GalacticSet" />; nothing in
    ///     the project's files defines Tutorial, which is the game's and in no set. A group of another
    ///     type records a member at GC's line too, as an SFXEvent's overlap group can. The two
    ///     factions are the game's, and the mod holds the script the second battle attaches.
    /// </summary>
    private static GameIndex Index(int campaignRank = 1)
    {
        var origin = new FileOrigin(Campaigns, 4, null);
        var campaign = new GameSymbol("GC", GameSymbolKind.XmlObject, "Campaign", origin, null);
        return GameIndex.Empty with
        {
            Baseline = BaselineIndex.Empty with
            {
                Symbols = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
                    .Add("Tutorial", [Shipped("Tutorial", "Campaign")])
                    .Add("Rebel", [Shipped("Rebel", "Faction")])
                    .Add("Empire", [Shipped("Empire", "Faction")])
            },
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(Campaigns, new DocumentIndex(Campaigns, 1, [campaign], [],
                    GroupMemberships:
                    [
                        new DocumentGroupMembership(new GroupMembership(GalacticSet, "Campaign", origin), 6, 18,
                            GalacticSet.Length)
                    ], LayerRank: campaignRank, LayerName: "Mod"))
                // The Empire's plot manifest, in the mod and in a project beneath it - on disk in
                // another case than the campaign writes it - and the second battle's.
                .Add(EmpireManifest, new DocumentIndex(EmpireManifest, 1, [], [], LayerRank: 1, LayerName: "Mod"))
                .Add(CoreManifest, new DocumentIndex(CoreManifest, 1, [], [], LayerRank: 0, LayerName: "Core"))
                .Add(BattleManifest, new DocumentIndex(BattleManifest, 1, [], [], LayerRank: 1, LayerName: "Mod"))
                // A script's document, as the Lua indexer leaves one that requires nothing.
                .Add(BattleScript, new DocumentIndex(BattleScript, 1, [], [], [], LayerRank: 1, LayerName: "Mod")),
            WorkspaceDefinitions = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
                .Add("GC", [campaign]),
            WorkspaceGroupMemberships =
            ImmutableDictionary.Create<string, ImmutableArray<GroupMembership>>(StringComparer.OrdinalIgnoreCase)
                .Add(GalacticSet, [new GroupMembership(GalacticSet, "Campaign", origin)])
                .Add("Overlap", [new GroupMembership("Overlap", "SFXEvent", origin)])
        };
    }

    private static GameSymbol Shipped(string id, string type)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, type, new UnknownOrigin("baseline"), null);
    }

    /// <summary>The outlines as the server wires them for this: the index's entries, then the stories.</summary>
    private static (ModBrowserOutlines Outlines, StoryOutlineSource Story) Build(int campaignRank = 1)
    {
        var index = new FakeGameIndexService(Index(campaignRank));
        var schema = new SchemaProviderBuilder().Build();
        var story = new StoryOutlineSource(new TwoCampaigns(), index, schema, new ListedAssets(index));
        var outlines = new ModBrowserOutlines(
        [
            new IndexOutlineSource(index, schema, new NoTags(), new FakeAssets(), new FileHelper(new MockFileSystem()),
                [story], [story]),
            story
        ], DossierFilter.None);
        return (outlines, story);
    }

    private static IReadOnlyList<SymbolRow> Rows(ModBrowserOutlines outlines, SymbolStep entry, string relation,
        params SymbolStep[] above)
    {
        return outlines.Page(new GetSymbolPageParams(entry.Page)
            { Parent = new SymbolParent(entry.Page, entry.Id, relation), Path = above }).Rows;
    }

    private static string[] Keys(GetSymbolNodeResult node)
    {
        return [.. node.Relations.Where(r => r.Role == SymbolRoles.Page).Select(r => r.Relation)];
    }

    private static (string Relation, string? Lists)[] Lists(GetSymbolNodeResult node)
    {
        return [.. node.Relations.Select(r => (r.Relation, r.Lists))];
    }

    [Fact]
    public void TheSource_ServesTheStoryOutline()
    {
        Assert.Equal([SymbolOutlines.Story], Build().Story.Outlines);
    }

    /// <summary>
    ///     Each relation of a campaign, a faction, a story and a battle names the list its rows are
    ///     rows of: a faction's campaigns are the Campaign list's, a story's script the Lua Scripts
    ///     list's, and a story, a battle or a plot file the list of its own kind.
    /// </summary>
    [Fact]
    public void EveryRelationOfAStory_NamesTheListItsRowsAreOf()
    {
        var outlines = Build().Outlines;

        Assert.Equal(
        [
            (StoryOutlineSource.FactionsPage, StoryOutlineSource.StoriesList), ("referencedBy", null),
            ("overrides", null)
        ], Lists(outlines.Node(CampaignList, "GC")));
        Assert.Equal([(StoryOutlineSource.CampaignsPage, CampaignList), ("referencedBy", null), ("overrides", null)],
            Lists(outlines.Node(FactionList, "Empire")));
        Assert.Equal(
        [
            (StoryOutlineSource.PlotFilesPage, StoryOutlineSource.PlotFilesPage),
            (StoryOutlineSource.BattlesRelation, StoryOutlineSource.BattlesRelation),
            (StoryOutlineSource.FlagsPage, StoryOutlineSource.FlagsPage),
            (StoryOutlineSource.NotificationsPage, StoryOutlineSource.NotificationsPage),
            (StoryOutlineSource.AiTriggersPage, StoryOutlineSource.AiTriggersPage),
            (StoryOutlineSource.ScriptReference, "luaScripts")
        ], Lists(outlines.Node(StoryPage, "GC/Empire", [s_campaign])));
    }

    /// <summary>The Story outline has no lists of its own: it is the way in to the campaigns.</summary>
    [Fact]
    public void TheStoryOutline_IsTheCampaignList()
    {
        Assert.Equal([new SymbolPageSummary(CampaignList, 2)], Build().Outlines.Pages(SymbolOutlines.Story));
    }

    /// <summary>The set a campaign's definition is a member of; none for a campaign in no set.</summary>
    [Fact]
    public void ACampaignsRow_CarriesItsCampaignSet()
    {
        var campaigns = Build().Outlines.Page(new GetSymbolPageParams(CampaignList));

        Assert.Equal([("GC", GalacticSet), ("Tutorial", null)], campaigns.Rows.Select(r => (r.Name, r.Group)));
        // And the faction it is played as, where it names one: what a set picks its member by.
        Assert.Equal(["Empire", null], campaigns.Rows.Select(r => r.Value));
    }

    /// <summary>
    ///     Where a rename of the set is asked (#386): its value as this campaign writes it. A campaign of a
    ///     dependency is not the project's to write, and the game's is written nowhere the project reads.
    /// </summary>
    [Fact]
    public void ACampaignsRow_CarriesWhereItWritesItsSet_WhenTheProjectMayRewriteIt()
    {
        var own = Build().Outlines.Page(new GetSymbolPageParams(CampaignList)).Rows;
        var dependencys = Build(0).Outlines.Page(new GetSymbolPageParams(CampaignList)).Rows;

        Assert.Equal([new SymbolSpot(Campaigns, 6, 18), null], own.Select(r => r.SetAt));
        Assert.Equal((GalacticSet, null), (dependencys[0].Group, dependencys[0].SetAt));
    }

    /// <summary>The Set column sorts as every text column does: a campaign in no set first, ascending.</summary>
    [Fact]
    public void ACampaignList_SortsByItsSet()
    {
        var campaigns = Build().Outlines.Page(new GetSymbolPageParams(CampaignList) { Sort = "group" });

        Assert.Equal(["Tutorial", "GC"], campaigns.Rows.Select(r => r.Name));
    }

    /// <summary>
    ///     A campaign lists its stories in its own place - no node between - each as the faction it
    ///     is the story of, the player's first: the shape the campaign view had.
    /// </summary>
    [Fact]
    public void ACampaign_ListsItsStoriesInPlace_EachAsItsFaction_ThePlayersFirst()
    {
        var (outlines, _) = Build();

        var node = outlines.Node(CampaignList, "GC");
        var stories = Rows(outlines, s_campaign, StoryOutlineSource.FactionsPage);

        Assert.Equal([StoryOutlineSource.FactionsPage], Keys(node));
        Assert.Equal((2, true), (node.Relations[0].Count, node.Relations[0].Inline));
        Assert.Equal([("GC/Empire", "Empire"), ("GC/Rebel", "Rebel")], stories.Select(r => (r.Id, r.ListedAs)));
        Assert.All(stories, r => Assert.Equal(StoryPage, r.Page));
    }

    /// <summary>The campaign on the path is a filter: a faction beneath it lists that campaign alone.</summary>
    [Fact]
    public void AFactionBeneathACampaign_ListsThatCampaignAlone()
    {
        var (outlines, _) = Build();

        var node = outlines.Node(FactionList, "Empire", [s_campaign]);
        var campaigns = Rows(outlines, s_empire, StoryOutlineSource.CampaignsPage, s_campaign);

        Assert.Equal([StoryOutlineSource.CampaignsPage], Keys(node));
        Assert.Equal(["GC"], campaigns.Select(r => r.Name));
    }

    /// <summary>
    ///     Who plays a story's faction in the campaign it is listed beneath: the player's faction,
    ///     with the AI type its player keeps; an AI's, with its type; nothing where the campaign says
    ///     nothing.
    /// </summary>
    [Fact]
    public void AStoryBeneathItsCampaign_SaysWhoPlaysItsFaction()
    {
        var (outlines, _) = Build();

        var galactic = Rows(outlines, s_campaign, StoryOutlineSource.FactionsPage);
        var tutorial = Rows(outlines, new SymbolStep(CampaignList, "Tutorial"), StoryOutlineSource.FactionsPage);

        Assert.Equal([("Empire", "player:SandboxHuman"), ("Rebel", "ai:BasicRebel")],
            galactic.Select(r => (r.ListedAs, r.Value)));
        Assert.Equal([("Empire", null)], tutorial.Select(r => (r.ListedAs, r.Value)));
    }

    /// <summary>
    ///     What a story holds is listed in its own place too: its plot files, its battles and its
    ///     script, as the campaign view listed them. What its events name stays folded in lists.
    /// </summary>
    [Fact]
    public void AStoryBeneathItsCampaign_ListsItsPlotFilesBattlesAndScriptInPlace()
    {
        var node = Build().Outlines.Node(StoryPage, "GC/Empire", [s_campaign]);

        Assert.Equal(
        [
            StoryOutlineSource.PlotFilesPage, StoryOutlineSource.BattlesRelation, StoryOutlineSource.ScriptReference
        ], node.Relations.Where(r => r.Inline).Select(r => r.Relation));
        Assert.Equal(
        [
            StoryOutlineSource.FlagsPage, StoryOutlineSource.NotificationsPage, StoryOutlineSource.AiTriggersPage
        ], node.Relations.Where(r => !r.Inline).Select(r => r.Relation));
    }

    /// <summary>
    ///     The faction on the path is a filter: the campaign lists its stories in its own place as it
    ///     does at the root, that faction's alone. There is no page of its own for that one story.
    /// </summary>
    [Fact]
    public void ACampaignBeneathAFaction_ListsThatFactionsStoryInPlace_AndNoOther()
    {
        var (outlines, _) = Build();

        var node = outlines.Node(CampaignList, "GC", [s_empire]);
        var story = Assert.Single(Rows(outlines, s_campaign, StoryOutlineSource.FactionsPage, s_empire));

        Assert.Equal([StoryOutlineSource.FactionsPage], Keys(node));
        Assert.Equal((1, true), (node.Relations[0].Count, node.Relations[0].Inline));
        Assert.Equal(("GC/Empire", "Empire", StoryPage), (story.Id, story.ListedAs, story.Page));
    }

    [Fact]
    public void AFactionAtTheRoot_ListsTheCampaignsThatDeclareAStoryForIt_AndHasNoStory()
    {
        var (outlines, _) = Build();

        var node = outlines.Node(FactionList, "Empire");
        var campaigns = Rows(outlines, s_empire, StoryOutlineSource.CampaignsPage);

        Assert.Equal([StoryOutlineSource.CampaignsPage], Keys(node));
        Assert.Equal(["GC", "Tutorial"], campaigns.Select(r => r.Name));
        Assert.All(campaigns, r => Assert.Equal(CampaignList, r.Page));
        Assert.Equal(GalacticSet, campaigns[0].Group);
        Assert.Equal("Empire", campaigns[0].Value);
    }

    /// <summary>The path asks for a story the campaign does not declare: the page is there, and empty.</summary>
    [Fact]
    public void ACampaignThatDeclaresNoStoryForTheFaction_HasNoStoriesThere()
    {
        var node = Build().Outlines.Node(CampaignList, "Tutorial", [new SymbolStep(FactionList, "Rebel")]);

        var story = Assert.Single(node.Relations, r => r.Relation == StoryOutlineSource.FactionsPage);
        Assert.Equal((0, "none"), (story.Count, story.Reason));
    }

    /// <summary>
    ///     A story opens as its graph (#385), by campaign and faction. Its plot files, its battles and
    ///     what its events name are pages of its own; the script its plots attach is a reference - a
    ///     script is an entry of the Scripts outline, with a dossier of its own.
    /// </summary>
    [Fact]
    public void AStory_OpensAsItsGraph_WithItsPages_AndItsScriptAsAReference()
    {
        var node = Build().Outlines.Node(StoryPage, "GC/Empire", [s_campaign]);

        Assert.Equal("Empire - GC", node.Entry?.Name);
        Assert.Equal(new SymbolAction("open", null), node.Open);
        Assert.Equal(new SymbolStoryTarget("GC", "Empire"), node.Story);
        Assert.Equal(
        [
            (StoryOutlineSource.PlotFilesPage, SymbolRoles.Page, 0),
            (StoryOutlineSource.BattlesRelation, SymbolRoles.Page, 2),
            (StoryOutlineSource.FlagsPage, SymbolRoles.Page, 0),
            (StoryOutlineSource.NotificationsPage, SymbolRoles.Page, 0),
            (StoryOutlineSource.AiTriggersPage, SymbolRoles.Page, 0),
            (StoryOutlineSource.ScriptReference, SymbolRoles.Reference, 1)
        ], node.Relations.Select(r => (r.Relation, r.Role, r.Count ?? -1)));
    }

    /// <summary>
    ///     The order the player meets the battles - the model's rank - and neither the order the
    ///     files sort in nor the order the model happens to hold them in. A battle is looked up by
    ///     campaign, faction and its own key: two factions of one campaign may fight the same battle.
    /// </summary>
    [Fact]
    public void AStorysBattles_AreListedInPlayOrder()
    {
        var battles = Rows(Build().Outlines, new SymbolStep(StoryPage, "GC/Empire"),
            StoryOutlineSource.BattlesRelation);

        Assert.Equal(["GC/Empire/" + StoryBattleFixture.M5Key, "GC/Empire/" + StoryBattleFixture.M2Key],
            battles.Select(r => r.Id));
        Assert.All(battles, r => Assert.Equal(StoryPage, r.Page));
        // Each numbered in that order, of how many there are.
        Assert.Equal(["1/2", "2/2"], battles.Select(r => r.Value));
    }

    /// <summary>
    ///     A battle opens as a story of its own: its faction's, cut down to the battle by the scope
    ///     key, under the name the battle is listed as. Its script is the entry the Scripts outline
    ///     lists; a battle that attaches none has an empty reference.
    /// </summary>
    [Fact]
    public void ABattle_OpensAsTheStoryCutDownToIt_AndListsItsScript()
    {
        var (outlines, _) = Build();
        var label = StoryBattleFixture.BuildModel().Battles.Single(b => b.Key == StoryBattleFixture.M2Key).Label;
        var battle = new SymbolStep(StoryPage, "GC/Empire/" + StoryBattleFixture.M2Key);

        var node = outlines.Node(battle.Page, battle.Id);
        var script = Assert.Single(Rows(outlines, battle, StoryOutlineSource.ScriptReference));
        var without = outlines.Node(StoryPage, "GC/Empire/" + StoryBattleFixture.M5Key);

        Assert.Equal(label, node.Entry?.Name);
        Assert.Equal(new SymbolStoryTarget("GC", "Empire") { Scope = StoryBattleFixture.M2Key, ScopeLabel = label },
            node.Story);
        Assert.Equal(
        [
            (StoryOutlineSource.PlotFilesPage, SymbolRoles.Page, 1),
            (StoryOutlineSource.ScriptReference, SymbolRoles.Reference, 1)
        ], node.Relations.Select(r => (r.Relation, r.Role, r.Count ?? -1)));
        Assert.Equal((BattleScript, "luaScripts"), (script.Id, script.Page));
        var none = without.Relations.Single(r => r.Relation == StoryOutlineSource.ScriptReference);
        Assert.Equal((0, "none"), (none.Count, none.Reason));
    }

    /// <summary>A script a story's plots attach that no file of the project is: named, as missing.</summary>
    [Fact]
    public void AScriptNoFileIs_IsListedAsMissing()
    {
        var script = Assert.Single(Rows(Build().Outlines, new SymbolStep(StoryPage, "GC/Empire"),
            StoryOutlineSource.ScriptReference));

        Assert.Equal((GalacticScript, "missing"), (script.Name, script.Origin));
    }

    /// <summary>
    ///     A story is written in its plot manifest, a battle in its own: the file each goes to, the
    ///     highest project's copy of it. A story names the manifest, as its campaign writes it,
    ///     beside its row; one no project holds leaves nothing to go to.
    /// </summary>
    [Fact]
    public void AStoryAndABattle_GoToTheirPlotManifest_AndAStoryNamesIt()
    {
        var (outlines, _) = Build();

        var story = outlines.Node(StoryPage, "GC/Empire");
        var battle = outlines.Node(StoryPage, "GC/Empire/" + StoryBattleFixture.M2Key);
        var unheld = outlines.Node(StoryPage, "GC/Rebel");

        Assert.Equal(new SymbolLocation(EmpireManifest, 0), story.Location);
        Assert.Contains(new SymbolAction("definition", null), story.Actions);
        Assert.Equal(StoryBattleFixture.FactionManifest, story.Entry?.Detail);
        Assert.Equal(new SymbolLocation(BattleManifest, 0), battle.Location);
        Assert.Null(unheld.Location);
        Assert.Contains(new SymbolAction("definition", "notFound"), unheld.Actions);
        Assert.Equal("Story_Plots_Rebel.xml", unheld.Entry?.Detail);
        // And beneath its campaign, where it is listed as its faction.
        Assert.Equal(StoryBattleFixture.FactionManifest,
            Rows(outlines, s_campaign, StoryOutlineSource.FactionsPage)[0].Detail);
    }

    /// <summary>
    ///     A story and a battle open as a preview page, as every other entry does (#385): who it is
    ///     and what it holds, in tiles. The graph is no page of the browser: it is offered as an
    ///     action, which opens the graph proper.
    /// </summary>
    [Fact]
    public void AStoryAndABattle_OpenAsAPreviewPage_AndOfferTheirGraphAsAnAction()
    {
        var (outlines, _) = Build();
        const string battle = "GC/Empire/" + StoryBattleFixture.M2Key;

        var story = outlines.Node(StoryPage, "GC/Empire");
        var page = outlines.Preview(StoryPage, "GC/Empire");
        var battlePage = outlines.Preview(StoryPage, battle);

        Assert.Null(story.Open.Reason);
        Assert.Equal(["definition", "storyGraph"], story.Actions.Select(a => a.Action));
        Assert.Contains(new SymbolAction("storyGraph", null), outlines.Node(StoryPage, battle).Actions);
        Assert.Equal("story", page?.Adapter);
        Assert.Equal(
        [
            ("identity", null), ("entries", StoryOutlineSource.BattlesRelation),
            ("entries", StoryOutlineSource.PlotFilesPage)
        ], page!.Tiles.Select(t => (t.Kind, t.Relation)));
        Assert.Equal(("GC/Empire", new SymbolLocation(EmpireManifest, 0)),
            (page.Tiles[0].Entry?.Id, page.Tiles[0].Location));
        Assert.Equal((2, 2), (page.Tiles[1].Count, page.Tiles[1].Entries.Count));
        Assert.Equal([("identity", null), ("entries", StoryOutlineSource.PlotFilesPage)],
            battlePage!.Tiles.Select(t => (t.Kind, t.Relation)));
        // Every tile has its own cells on the page's grid.
        Assert.All(page.Tiles, t => Assert.True(t is { Width: > 0, Height: > 0 } && t.X + t.Width <= page.Columns));
        // An entry of the index is previewed by the index's own adapters, not here.
        Assert.Null(outlines.Preview(CampaignList, "GC"));
    }

    /// <summary>
    ///     A story's and a battle's page are page definitions like every other (#347): each has a layout a
    ///     person can change, and is drawn by the one saved for it.
    /// </summary>
    [Fact]
    public void AStorysPage_IsDrawnByItsLayout()
    {
        var (outlines, _) = Build();
        var saved = new TileLayout
            { Columns = 2, Tiles = [new LayoutTile { Id = "battles", X = 1, Width = 1, Height = 3 }] };

        var page = outlines.Preview(StoryPage, "GC/Empire")!;
        var own = outlines.Preview(StoryPage, "GC/Empire", id => id == "story" ? saved : null)!;
        var battle = outlines.Preview(StoryPage, "GC/Empire/" + StoryBattleFixture.M2Key,
            id => id == "story" ? saved : null)!;

        Assert.Equal(("story", false), (page.Page, page.Saved));
        Assert.Equal(["identity", "battles", "plotFiles"], page.Layout!.Tiles.Select(t => t.Id));
        Assert.Equal(("story", true, 2), (own.Page, own.Saved, own.Columns));
        Assert.Equal(("battles", 1, 0), (own.Tiles.Single().Id, own.Tiles.Single().X, own.Tiles.Single().Y));
        Assert.Equal(["identity", "plotFiles"], own.NewTiles);
        // A battle's page is its own.
        Assert.Equal(("battle", false), (battle.Page, battle.Saved));
        Assert.All(["story", "battle"], id => Assert.NotNull(PreviewPages.ById(id)));
    }

    /// <summary>
    ///     A script a story's or a battle's plots attach is listed by the name its manifest writes,
    ///     which is what the campaign view showed: the file on disk is spelled another way.
    /// </summary>
    [Fact]
    public void AnAttachedScript_IsListedAsItsManifestWritesIt()
    {
        var script = Assert.Single(Rows(Build().Outlines,
            new SymbolStep(StoryPage, "GC/Empire/" + StoryBattleFixture.M2Key), StoryOutlineSource.ScriptReference));

        Assert.Equal((StoryBattleFixture.M2Script, "story_m2_land.lua"), (script.ListedAs, script.Name));
    }

    /// <summary>
    ///     A story binds its campaign and its faction with it, and a battle its story besides, so
    ///     every page beneath either is filtered to them.
    /// </summary>
    [Fact]
    public void AStory_BindsItsCampaignAndItsFaction_AndABattleItsStoryToo()
    {
        var story = Build().Story;
        const string battle = "GC/Empire/" + StoryBattleFixture.M5Key;

        Assert.Equal(
        [
            new DossierBinding("Story", "GC/Empire"), new DossierBinding("Campaign", "GC", false),
            new DossierBinding("Faction", "Empire", false)
        ], story.Binds(StoryPage, "GC/Empire"));
        Assert.Equal(
        [
            new DossierBinding("Battle", battle), new DossierBinding("Story", "GC/Empire", false),
            new DossierBinding("Campaign", "GC", false), new DossierBinding("Faction", "Empire", false)
        ], story.Binds(StoryPage, battle));
        Assert.Empty(story.Binds(StoryPage, "GC/Underworld"));
    }

    [Fact]
    public void AStoryOrABattleThereIsNot_IsNoEntry()
    {
        var (outlines, story) = Build();

        Assert.Null(outlines.Node(StoryPage, "GC/Underworld").Entry);
        Assert.Null(outlines.Node(StoryPage, "GC/Empire/story_plots_m9_space.xml").Entry);
        Assert.True(story.Owns(StoryPage));
        Assert.False(story.Owns(CampaignList));
    }

    [Fact]
    public void AStory_ComesFromTheLayerThatDefinesItsCampaign_ElseFromTheGame()
    {
        var (outlines, _) = Build();

        var defined = outlines.Node(StoryPage, "GC/Empire").Entry!;
        var shipped = outlines.Node(StoryOutlineSource.PagePrefix + "Tutorial", "Tutorial/Empire").Entry!;

        Assert.Equal(("layer:1", "Mod"), (defined.Origin, defined.OriginName));
        Assert.Equal(("game", null), (shipped.Origin, shipped.OriginName));
    }

    /// <summary>
    ///     The way back from a script: what loads it names every battle whose plots attach it, each
    ///     under the story it is a battle of - three stories play this battle - and every story whose
    ///     own plots do. A script no plot attaches is loaded by none of them.
    /// </summary>
    [Fact]
    public void AScriptsLoaders_NameTheBattlesAndTheStoriesThatAttachIt()
    {
        var (outlines, story) = Build();

        var node = outlines.Node("luaScripts", BattleScript);
        var loaders = Rows(outlines, new SymbolStep("luaScripts", BattleScript), "loadedBy");

        Assert.Equal(
        [
            "GC/Rebel/" + StoryBattleFixture.M2Key, "GC/Empire/" + StoryBattleFixture.M2Key,
            "Tutorial/Empire/" + StoryBattleFixture.M2Key
        ], loaders.Select(r => r.Id));
        Assert.Equal(3, node.Relations.Single(r => r.Relation == "loadedBy").Count);
        Assert.Equal(["GC/Empire", "Tutorial/Empire"], story.LoadersOf(GalacticScript + ".lua").Select(r => r.Id));
        Assert.Empty(story.LoadersOf("pgbase.lua"));
    }
}
