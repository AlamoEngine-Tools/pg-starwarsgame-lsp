// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.ModBrowser;
using PG.StarWarsGame.LSP.Server.Tests.Story;
using PG.StarWarsGame.LSP.Story.Discovery;
using PG.StarWarsGame.LSP.Story.Graph;
using PG.StarWarsGame.LSP.Story.Model;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     What a story holds besides its battles (#497): its plot files, each active or suspended, the
///     events of a plot file, and the flags, notifications and AI triggers its events name. An event,
///     a flag and the rest are entries of their story - reached through it, where their names
///     resolve - and what they list is references, each row the root of a dossier of its own.
/// </summary>
public sealed class StoryPlotsOutlineTest
{
    private const string Campaigns = "file:///c:/work/mod/data/xml/campaigns.xml";
    private const string Script = "file:///c:/work/mod/data/scripts/story/story_side.lua";
    private const string Side = "file:///ws/data/xml/story_side.xml";
    private const string SideEntry = "Story_Side.xml";
    private const string Shipped = "Story_Shipped.xml";
    private const string Gone = "Story_Gone.xml";
    private const string StoryPage = StoryOutlineSource.PagePrefix + "GC";
    private const string SidePage = StoryOutlineSource.PagePrefix + "Side";
    private const string Story = "GC/Empire";
    private const string SideStory = "Side/Pirates";

    // One event that waits for a name no event has, listens for a notification the story's script
    // emits and sets an AI trigger; one that names a planet nothing defines and a faction the game does.
    private const string SideText =
        "<Story>" +
        "<Event Name=\"Lonely\"><Event_Type>STORY_AI_NOTIFICATION</Event_Type>" +
        "<Event_Param1>Fleet_Ready</Event_Param1><Prereq>Nowhere</Prereq>" +
        "<Reward_Type>TRIGGER_AI</Reward_Type><Reward_Param1>Attack_Now</Reward_Param1></Event>" +
        "<Event Name=\"Arrive\"><Event_Type>STORY_ENTER</Event_Type><Event_Param1>Hoth</Event_Param1>" +
        "<Event_Param2>Empire</Event_Param2></Event>" +
        "</Story>";

    private static readonly SymbolStep s_story = new(StoryPage, Story);

    private static ISchemaProvider Schema { get; } = new SchemaProviderBuilder().WithEnums(
        new EnumDefinition
        {
            Name = "StoryEventType",
            Values =
            [
                Value("STORY_TRIGGER"), Value("STORY_ELAPSED"), Value("STORY_GENERIC"), Value("STORY_VICTORY"),
                Value("STORY_FLAG", Param(0, "StoryFlag")),
                Value("STORY_AI_NOTIFICATION", Param(0, "StoryNotification")),
                Value("STORY_ENTER", Param(0, "Planet"), Param(1, "Faction"))
            ]
        },
        new EnumDefinition
        {
            Name = "StoryRewardType",
            Values =
            [
                Value("LINK_TACTICAL", Param(0, "StoryPlotFile")), Value("SET_FLAG", Param(0, "StoryFlag")),
                Value("TRIGGER_AI", Param(0, "StoryAiTrigger"))
            ]
        }).Build();

    private static EnumValueDefinition Value(string name, params ParamDefinition[] parameters)
    {
        return new EnumValueDefinition { Name = name, Params = parameters.Length > 0 ? parameters : null };
    }

    private static ParamDefinition Param(int position, string referenceTypeName)
    {
        return new ParamDefinition
        {
            Position = position, ValueType = XmlValueType.NameReference, ReferenceTypeName = referenceTypeName
        };
    }

    /// <summary>
    ///     Two stories: the battle fixture's as GC's for the Empire - its manifest lists the galaxy's
    ///     plot as active and two more as suspended, one only the game holds and one nothing does -
    ///     and a one-file story for the Pirates of Side, whose script emits a notification.
    /// </summary>
    private sealed class TwoStories : IStoryModelService
    {
        private static readonly StoryCampaignModel s_galactic = StoryBattleFixture.BuildModel();
        private static readonly StoryCampaignModel s_side = SideModel();

        private static StoryCampaignModel SideModel()
        {
            var enter = new LuaStoryPhase([new LuaStoryEmission("Fleet_Ready", 0)], [], [], []);
            LuaStoryMachine[] machines =
            [
                new(Script, "story_side",
                    [new LuaStoryState("Start", "State_Start", enter, LuaStoryPhase.Empty, LuaStoryPhase.Empty)])
            ];
            StoryThread[] threads = [StoryThreadParser.Parse(SideText, Side)];
            return new StoryCampaignModel("Side", "Pirates", threads, new HashSet<string>(),
                new StoryGraphBuilder(Schema).Build(threads, null, machines))
            {
                LuaMachines = machines,
                ThreadUriByFile = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
                    { [SideEntry] = Side }
            };
        }

        public IReadOnlyList<string> GetCampaignNames()
        {
            return ["GC", "Side"];
        }

        public IReadOnlyList<StoryModelKey> GetModelKeys()
        {
            return [new StoryModelKey("GC", "Empire"), new StoryModelKey("Side", "Pirates")];
        }

        public StoryCampaignModel? GetCampaignModel(string campaignName, string faction)
        {
            return (campaignName, faction) switch
            {
                ("GC", "Empire") => s_galactic,
                ("Side", "Pirates") => s_side,
                _ => null
            };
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
                        [new StoryFactionManifest("Empire", StoryBattleFixture.FactionManifest)]),
                    new StoryCampaignChain("Side", [new StoryFactionManifest("Pirates", "Story_Plots_Pirates.xml")])
                ],
                Manifests =
                [
                    new StoryManifestContents(StoryBattleFixture.FactionManifest,
                        [StoryBattleFixture.GalaxyManifestEntry], [Shipped, Gone], []),
                    new StoryManifestContents(StoryBattleFixture.M2, [StoryBattleFixture.M2ManifestEntry], [], []),
                    new StoryManifestContents(StoryBattleFixture.M5, [], [StoryBattleFixture.M5ManifestEntry], []),
                    new StoryManifestContents("Story_Plots_Pirates.xml", [SideEntry], [], [])
                ]
            };
        }

        public IReadOnlyList<string> GetInvalidatedCampaigns()
        {
            return [];
        }
    }

    /// <summary>
    ///     The mod defines GC and holds the galaxy's plot; a project beneath it holds the first
    ///     battle's. The second battle's plot is a document no project lists. The game ships one plot
    ///     file by name only, and the Empire as a faction.
    /// </summary>
    private static GameIndex Index()
    {
        var campaign = new GameSymbol("GC", GameSymbolKind.XmlObject, "Campaign", new FileOrigin(Campaigns, 4, null),
            null);
        return GameIndex.Empty with
        {
            Baseline = BaselineIndex.Empty with
            {
                Symbols = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
                    .Add("Empire",
                    [
                        new GameSymbol("Empire", GameSymbolKind.XmlObject, "Faction", new UnknownOrigin("baseline"),
                            null)
                    ]),
                FileTypeMap = ImmutableDictionary<string, ImmutableArray<string>>.Empty
                    .Add("story_shipped.xml", ["StoryParser"])
            },
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(Campaigns, new DocumentIndex(Campaigns, 1, [campaign], [], LayerRank: 1, LayerName: "Mod"))
                .Add(StoryBattleFixture.Galaxy,
                    new DocumentIndex(StoryBattleFixture.Galaxy, 1, [], [], LayerRank: 1, LayerName: "Mod"))
                .Add(StoryBattleFixture.Battle,
                    new DocumentIndex(StoryBattleFixture.Battle, 1, [], [], LayerRank: 0, LayerName: "Core"))
                .Add(Side, new DocumentIndex(Side, 1, [], [], LayerRank: 1, LayerName: "Mod"))
                .Add(Script, new DocumentIndex(Script, 1, [], [], [], LayerRank: 1, LayerName: "Mod")),
            WorkspaceDefinitions = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
                .Add("GC", [campaign])
        };
    }

    private static (ModBrowserOutlines Outlines, StoryOutlineSource Story) Build()
    {
        var index = new FakeGameIndexService(Index());
        var story = new StoryOutlineSource(new TwoStories(), index, Schema, new ListedAssets(index));
        var outlines = new ModBrowserOutlines(
        [
            new IndexOutlineSource(index, Schema, new NoTags(), new FakeAssets(), new FileHelper(new MockFileSystem()),
                [story], [story]),
            story
        ], DossierFilter.None);
        return (outlines, story);
    }

    private sealed class NoTags : IVariantTagSource
    {
        public IReadOnlyList<VariantTag>? TryGetTags(string objectId)
        {
            return null;
        }
    }

    private static IReadOnlyList<SymbolRow> Rows(ModBrowserOutlines outlines, SymbolStep entry, string relation,
        params SymbolStep[] above)
    {
        return outlines.Page(new GetSymbolPageParams(entry.Page)
            { Parent = new SymbolParent(entry.Page, entry.Id, relation), Path = above }).Rows;
    }

    private static IEnumerable<(string Relation, string Role, int Count)> Relations(GetSymbolNodeResult node)
    {
        return node.Relations.Select(r => (r.Relation, r.Role, r.Count ?? -1));
    }

    private static SymbolStep Plot(string story, string file)
    {
        return new SymbolStep(StoryOutlineSource.PagePrefix + story[..story.IndexOf('/')], story + "/plot:" + file);
    }

    private static SymbolStep Event(string story, string uri, string name)
    {
        return new SymbolStep(StoryOutlineSource.PagePrefix + story[..story.IndexOf('/')],
            story + "/event:" + StoryBattleFixture.Id(uri, name));
    }

    private static SymbolStep Named(string story, string kind, string name)
    {
        return new SymbolStep(StoryOutlineSource.PagePrefix + story[..story.IndexOf('/')],
            story + "/" + kind + ":" + name);
    }

    /// <summary>What a story holds, pages first in the order the tree shows them, then its references.</summary>
    [Fact]
    public void AStory_HoldsItsPlotFilesItsBattlesAndWhatItsEventsName()
    {
        var node = Build().Outlines.Node(StoryPage, Story);

        Assert.Equal(
        [
            (StoryOutlineSource.PlotFilesPage, SymbolRoles.Page, 3),
            (StoryOutlineSource.BattlesRelation, SymbolRoles.Page, 2),
            (StoryOutlineSource.FlagsPage, SymbolRoles.Page, 2),
            (StoryOutlineSource.NotificationsPage, SymbolRoles.Page, 0),
            (StoryOutlineSource.AiTriggersPage, SymbolRoles.Page, 0),
            (StoryOutlineSource.ScriptReference, SymbolRoles.Reference, 0)
        ], Relations(node));
        // A page the story answers with nothing is listed, with why.
        Assert.Equal("none", node.Relations.Single(r => r.Relation == StoryOutlineSource.NotificationsPage).Reason);
    }

    /// <summary>
    ///     A story's plot files as its faction's manifest lists them: the active ones, then the
    ///     suspended. One the project holds is an entry, from the project that holds it; one only the
    ///     game holds is named as packed, and one nothing holds as missing - neither opens.
    /// </summary>
    [Fact]
    public void AStorysPlotFiles_AreActiveOrSuspended_AndOneNothingHoldsIsMissing()
    {
        var plots = Rows(Build().Outlines, s_story, StoryOutlineSource.PlotFilesPage);

        Assert.Equal(
        [
            (StoryBattleFixture.GalaxyManifestEntry, "active", "layer:1", StoryPage),
            (Shipped, "suspended", "game", null), (Gone, "suspended", "missing", null)
        ], plots.Select(r => (r.Name, r.Value, r.Origin, r.Page)));
        Assert.Equal((Story + "/plot:" + StoryBattleFixture.GalaxyManifestEntry, "Mod"),
            (plots[0].Id, plots[0].OriginName));
        Assert.Equal([false, true, false], plots.Select(r => r.Packed));
    }

    /// <summary>A battle holds the plot files its own manifest lists, and none of the story's.</summary>
    [Fact]
    public void ABattle_HoldsItsOwnPlotFiles()
    {
        var (outlines, _) = Build();
        var first = new SymbolStep(StoryPage, Story + "/" + StoryBattleFixture.M2Key);
        var second = new SymbolStep(StoryPage, Story + "/" + StoryBattleFixture.M5Key);

        var node = outlines.Node(first.Page, first.Id);

        Assert.Equal(
        [
            (StoryOutlineSource.PlotFilesPage, SymbolRoles.Page, 1),
            (StoryOutlineSource.ScriptReference, SymbolRoles.Reference, 1)
        ], Relations(node));
        // Both in the battle's own place, as the campaign view listed them.
        Assert.All(node.Relations, r => Assert.True(r.Inline));
        Assert.Equal([(StoryBattleFixture.M2ManifestEntry, "active", "layer:0")],
            Rows(outlines, first, StoryOutlineSource.PlotFilesPage).Select(r => (r.Name, r.Value, r.Origin)));
        // A plot file of a document no project lists is the workspace's.
        Assert.Equal([(StoryBattleFixture.M5ManifestEntry, "suspended", "project")],
            Rows(outlines, second, StoryOutlineSource.PlotFilesPage).Select(r => (r.Name, r.Value, r.Origin)));
    }

    /// <summary>A plot file is its file: it goes to it, and holds its events in the order it writes them.</summary>
    [Fact]
    public void APlotFile_GoesToItsFile_AndHoldsItsEventsInDocumentOrder()
    {
        var (outlines, _) = Build();
        var plot = Plot(Story, StoryBattleFixture.GalaxyManifestEntry);

        var node = outlines.Node(plot.Page, plot.Id, [s_story]);
        var events = Rows(outlines, plot, StoryOutlineSource.EventsPage, s_story);

        Assert.Equal(StoryBattleFixture.GalaxyManifestEntry, node.Entry?.Name);
        Assert.Equal(new SymbolLocation(StoryBattleFixture.Galaxy, 0), node.Location);
        Assert.Equal([new SymbolAction("definition", null)], node.Actions);
        Assert.Equal("noPreview", node.Open.Reason);
        Assert.Equal([(StoryOutlineSource.EventsPage, SymbolRoles.Page, 6)], Relations(node));
        Assert.Equal(["Begin", "E", "Again", "E2", "Win", "Reader"], events.Select(r => r.Name));
        // Each by what it listens for and what it does.
        Assert.Equal(("STORY_TRIGGER", "LINK_TACTICAL"), (events[1].Type, events[1].Value));
        Assert.Equal((Event(Story, StoryBattleFixture.Galaxy, "E").Id, StoryPage, "layer:1"),
            (events[1].Id, events[1].Page, events[1].Origin));
    }

    /// <summary>
    ///     An event goes to where it is written. What it waits for and what waits for it are events
    ///     of its own plot file, and a name no event of it has is listed as missing.
    /// </summary>
    [Fact]
    public void AnEvent_ListsWhatItWaitsFor_AndWhatWaitsForIt()
    {
        var (outlines, _) = Build();
        var begin = Event(Story, StoryBattleFixture.Galaxy, "Begin");
        var linked = Event(Story, StoryBattleFixture.Galaxy, "E");
        var lonely = Event(SideStory, Side, "Lonely");

        var node = outlines.Node(linked.Page, linked.Id);

        Assert.Equal("E", node.Entry?.Name);
        Assert.Equal(StoryBattleFixture.Galaxy, node.Location?.Uri);
        Assert.Equal([new SymbolAction("definition", null)], node.Actions);
        Assert.Equal(
        [
            (StoryOutlineSource.WaitsForReference, SymbolRoles.Reference, 1),
            (StoryOutlineSource.WaitedByReference, SymbolRoles.Reference, 1),
            (StoryOutlineSource.FlagsPage, SymbolRoles.Reference, 0),
            (StoryOutlineSource.NotificationsPage, SymbolRoles.Reference, 0),
            (StoryOutlineSource.AiTriggersPage, SymbolRoles.Reference, 0),
            (StoryOutlineSource.ObjectsReference, SymbolRoles.Reference, 0)
        ], Relations(node));
        Assert.Equal([begin.Id], Rows(outlines, linked, StoryOutlineSource.WaitsForReference).Select(r => r.Id));
        Assert.Equal(["E", "E2"], Rows(outlines, begin, StoryOutlineSource.WaitedByReference).Select(r => r.Name));
        Assert.Equal([("Nowhere", "missing", null)],
            Rows(outlines, lonely, StoryOutlineSource.WaitsForReference).Select(r => (r.Name, r.Origin, r.Page)));
    }

    /// <summary>
    ///     The flags, notifications and AI triggers an event names are entries of its story, each
    ///     with how the event uses it; the objects it names are the entries Game Data lists.
    /// </summary>
    [Fact]
    public void AnEvent_ListsTheNamesOfItsStory_AndTheObjectsItNames()
    {
        var (outlines, _) = Build();
        var lonely = Event(SideStory, Side, "Lonely");

        var set = Rows(outlines, Event(Story, StoryBattleFixture.Battle, "Reinforcements"),
            StoryOutlineSource.FlagsPage);
        var read = Rows(outlines, Event(Story, StoryBattleFixture.Galaxy, "Reader"), StoryOutlineSource.FlagsPage);
        var objects = Rows(outlines, Event(SideStory, Side, "Arrive"), StoryOutlineSource.ObjectsReference);

        Assert.Equal([(Named(Story, "flag", "F").Id, "F", "sets", StoryPage)],
            set.Select(r => (r.Id, r.Name, r.Value, r.Page)));
        Assert.Equal([("F", "reads")], read.Select(r => (r.Name, r.Value)));
        Assert.Equal([Named(SideStory, "notification", "Fleet_Ready").Id],
            Rows(outlines, lonely, StoryOutlineSource.NotificationsPage).Select(r => r.Id));
        Assert.Equal([(Named(SideStory, "aiTrigger", "Attack_Now").Id, "sets")],
            Rows(outlines, lonely, StoryOutlineSource.AiTriggersPage).Select(r => (r.Id, r.Value)));
        Assert.Equal([("Hoth", "missing", null), ("Empire", "game", "xml:Faction")],
            objects.Select(r => (r.Name, r.Origin, r.Page)));
    }

    /// <summary>A story's flags, each once, in the order its plot files first write them.</summary>
    [Fact]
    public void AStorysFlags_AreEachListedOnce()
    {
        var (outlines, _) = Build();

        var flags = Rows(outlines, s_story, StoryOutlineSource.FlagsPage);

        Assert.Equal([Named(Story, "flag", "F").Id, Named(Story, "flag", "W").Id], flags.Select(r => r.Id));
        Assert.All(flags, r => Assert.Equal((StoryPage, "layer:1"), (r.Page, r.Origin)));
        Assert.Equal(["Fleet_Ready"],
            Rows(outlines, new SymbolStep(SidePage, SideStory), StoryOutlineSource.NotificationsPage)
                .Select(r => r.Name));
    }

    /// <summary>A flag goes to the event that first sets it, and lists the events that set it and those that read it.</summary>
    [Fact]
    public void AFlag_ListsTheEventsThatSetIt_AndThoseThatReadIt()
    {
        var (outlines, _) = Build();
        var flag = Named(Story, "flag", "f");

        var node = outlines.Node(flag.Page, flag.Id);

        Assert.Equal("F", node.Entry?.Name);
        Assert.Equal(StoryBattleFixture.Battle, node.Location?.Uri);
        Assert.Equal("noPreview", node.Open.Reason);
        Assert.Equal(
        [
            (StoryOutlineSource.SetByReference, SymbolRoles.Reference, 1),
            (StoryOutlineSource.ReadByReference, SymbolRoles.Reference, 1)
        ], Relations(node));
        Assert.Equal([Event(Story, StoryBattleFixture.Battle, "Reinforcements").Id],
            Rows(outlines, flag, StoryOutlineSource.SetByReference).Select(r => r.Id));
        Assert.Equal(["Reader"], Rows(outlines, flag, StoryOutlineSource.ReadByReference).Select(r => r.Name));
    }

    /// <summary>A notification lists the scripts of its story that raise it and the events that listen for it.</summary>
    [Fact]
    public void ANotification_ListsTheScriptsThatRaiseIt_AndItsListeners()
    {
        var (outlines, _) = Build();
        var notification = Named(SideStory, "notification", "Fleet_Ready");

        var node = outlines.Node(notification.Page, notification.Id);

        Assert.Equal(
        [
            (StoryOutlineSource.RaisedByReference, SymbolRoles.Reference, 1),
            (StoryOutlineSource.ListenedByReference, SymbolRoles.Reference, 1)
        ], Relations(node));
        Assert.Equal([(Script, "luaScripts")],
            Rows(outlines, notification, StoryOutlineSource.RaisedByReference).Select(r => (r.Id, r.Page)));
        Assert.Equal(["Lonely"],
            Rows(outlines, notification, StoryOutlineSource.ListenedByReference).Select(r => r.Name));
    }

    [Fact]
    public void AnAiTrigger_ListsTheEventsThatSetIt()
    {
        var (outlines, _) = Build();
        var trigger = Named(SideStory, "aiTrigger", "Attack_Now");

        Assert.Equal([(StoryOutlineSource.SetByReference, SymbolRoles.Reference, 1)],
            Relations(outlines.Node(trigger.Page, trigger.Id)));
        Assert.Equal(["Lonely"], Rows(outlines, trigger, StoryOutlineSource.SetByReference).Select(r => r.Name));
    }

    /// <summary>
    ///     Each is of its own kind and stands for its story, so a page of a story never shows beneath
    ///     one of them, and every page beneath it is filtered to the story, its campaign and faction.
    /// </summary>
    [Fact]
    public void APlotFileAnEventAndAName_BindTheirStoryWithoutBeingIt()
    {
        var story = Build().Story;
        DossierBinding[] stands =
        [
            new("Story", Story, false), new("Campaign", "GC", false), new("Faction", "Empire", false)
        ];
        var plot = Plot(Story, StoryBattleFixture.GalaxyManifestEntry);
        var storyEvent = Event(Story, StoryBattleFixture.Galaxy, "E");
        var flag = Named(Story, "flag", "F");

        Assert.Equal([new DossierBinding("PlotFile", plot.Id), .. stands], story.Binds(plot.Page, plot.Id));
        Assert.Equal([new DossierBinding("StoryEvent", storyEvent.Id), .. stands],
            story.Binds(storyEvent.Page, storyEvent.Id));
        Assert.Equal([new DossierBinding("StoryFlag", flag.Id), .. stands], story.Binds(flag.Page, flag.Id));
    }

    [Fact]
    public void WhatAStoryDoesNotHold_IsNoEntry()
    {
        var (outlines, story) = Build();
        var plot = Plot(Story, "Story_Nothing.xml");
        var storyEvent = Event(Story, StoryBattleFixture.Galaxy, "Nothing");
        var flag = Named(Story, "flag", "Nothing");
        // One only the game holds, and one nothing holds, are named in the list and open nothing.
        var shipped = Plot(Story, Shipped);

        Assert.All<SymbolStep>([plot, storyEvent, flag, shipped], entry =>
        {
            Assert.Null(outlines.Node(entry.Page, entry.Id).Entry);
            Assert.Empty(story.Binds(entry.Page, entry.Id));
        });
    }

    /// <summary>
    ///     Each list of a story names the list its rows are rows of, so the same kind shows the same
    ///     columns wherever it is listed: an event among a plot file's events and among what another
    ///     waits for alike. What an event names of the game's objects is of several kinds.
    /// </summary>
    [Fact]
    public void EveryListOfAStory_NamesTheListItsRowsAreOf()
    {
        var (outlines, _) = Build();
        var plot = Plot(Story, StoryBattleFixture.GalaxyManifestEntry);
        var linked = Event(Story, StoryBattleFixture.Galaxy, "E");
        var flag = Named(Story, "flag", "f");
        var notification = Named(SideStory, "notification", "Fleet_Ready");

        Assert.Equal([(StoryOutlineSource.EventsPage, StoryOutlineSource.EventsPage)],
            Lists(outlines.Node(plot.Page, plot.Id, [s_story])));
        Assert.Equal(
        [
            (StoryOutlineSource.WaitsForReference, StoryOutlineSource.EventsPage),
            (StoryOutlineSource.WaitedByReference, StoryOutlineSource.EventsPage),
            (StoryOutlineSource.FlagsPage, StoryOutlineSource.FlagsPage),
            (StoryOutlineSource.NotificationsPage, StoryOutlineSource.NotificationsPage),
            (StoryOutlineSource.AiTriggersPage, StoryOutlineSource.AiTriggersPage),
            (StoryOutlineSource.ObjectsReference, null)
        ], Lists(outlines.Node(linked.Page, linked.Id)));
        Assert.Equal(
        [
            (StoryOutlineSource.SetByReference, StoryOutlineSource.EventsPage),
            (StoryOutlineSource.ReadByReference, StoryOutlineSource.EventsPage)
        ], Lists(outlines.Node(flag.Page, flag.Id)));
        Assert.Equal(
        [
            (StoryOutlineSource.RaisedByReference, "luaScripts"),
            (StoryOutlineSource.ListenedByReference, StoryOutlineSource.EventsPage)
        ], Lists(outlines.Node(notification.Page, notification.Id)));
    }

    private static IEnumerable<(string Relation, string? Lists)> Lists(GetSymbolNodeResult node)
    {
        return node.Relations.Select(r => (r.Relation, r.Lists));
    }
}
