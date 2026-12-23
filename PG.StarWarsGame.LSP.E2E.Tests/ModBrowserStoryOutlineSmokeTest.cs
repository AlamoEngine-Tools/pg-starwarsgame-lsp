// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;
using PG.StarWarsGame.LSP.Server.ModBrowser;
using PG.StarWarsGame.LSP.Server.Story;
using PG.StarWarsGame.LSP.Server.Variants;

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     The campaign's and the faction's dossiers against the vanilla foc/ workspace (#497): the
///     campaigns, factions, stories and battles are the ones a real chain scan and a real story
///     model produce. A story is reached through its campaign and through its faction, and its
///     battles are in the order the plots feed puts them in - the two answer from one model.
/// </summary>
[Trait("Category", "E2E")]
public sealed class ModBrowserStoryOutlineSmokeTest(LspServerFixture fixture) : IClassFixture<LspServerFixture>
{
    // The FoC registry ships one story campaign; EaW comments its main campaigns out.
    private const string Campaign = "Full_Story_Campaign_Underworld";
    private const string Faction = "Underworld";
    private const string CampaignList = "xml:Campaign";
    private const string FactionList = "xml:Faction";
    private const string StoryPage = StoryOutlineSource.PagePrefix + Campaign;
    private const string Story = Campaign + "/" + Faction;

    private static readonly SymbolStep s_campaign = new(CampaignList, Campaign);
    private static readonly SymbolStep s_faction = new(FactionList, Faction);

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

    private Task<GetSymbolPageResult> RowsAsync(SymbolStep entry, string relation, CancellationToken ct,
        params SymbolStep[] above)
    {
        return fixture.Client.SendRequest(new GetSymbolPageParams(entry.Page)
        {
            Parent = new SymbolParent(entry.Page, entry.Id, relation), Path = above, Limit = 1000
        }, ct);
    }

    private static string[] Pages(GetSymbolNodeResult node)
    {
        return [.. node.Relations.Where(r => r.Role == SymbolRoles.Page).Select(r => r.Relation)];
    }

    /// <summary>The Story outline lists the Campaign list of Game Data, and nothing of its own.</summary>
    [Fact]
    public async Task TheStoryOutline_IsTheCampaignListAsync()
    {
        await ReadyAsync();
        using var cts = Timeout();

        var story = await fixture.Client.SendRequest(new GetSymbolOutlineParams(SymbolOutlines.Story), cts.Token);
        var gameData =
            await fixture.Client.SendRequest(new GetSymbolOutlineParams(SymbolOutlines.GameData), cts.Token);

        var page = Assert.Single(story.Pages);
        Assert.Equal(gameData.Pages.Single(p => p.Page == CampaignList), page);
    }

    [Fact]
    public async Task EveryCampaign_IsListedUnderTheCampaignSetThePlotsFeedNamesAsync()
    {
        await ReadyAsync();
        using var cts = Timeout();
        var plots = await fixture.Client.SendRequest(new GetStoryPlotsParams(), cts.Token);
        var sets = plots.Campaigns.ToDictionary(c => c.Name, c => c.Set, StringComparer.OrdinalIgnoreCase);

        var campaigns = await fixture.Client.SendRequest(new GetSymbolPageParams(CampaignList) { Limit = 1000 },
            cts.Token);

        Assert.NotEmpty(campaigns.Rows);
        Assert.All(campaigns.Rows.Where(r => sets.ContainsKey(r.Id)), r => Assert.Equal(sets[r.Id], r.Group));
        // Not a list of ungrouped rows agreeing with a feed of ungrouped campaigns.
        Assert.Contains(campaigns.Rows, r => r.Group is not null);
        Assert.Equal(Faction, campaigns.Rows.Single(r => r.Id == Campaign).Value);
    }

    /// <summary>
    ///     Who plays a campaign's factions, for every campaign of the workspace against its own XML: the
    ///     player's faction, a human's, or an AI's with its type, and the player's first. The roles are
    ///     worked out here from the two tags that say so.
    /// </summary>
    [Fact]
    public async Task EveryCampaign_ListsItsStoriesWithTheRolesItsXmlGivesAsync()
    {
        await ReadyAsync();
        using var cts = Timeout();
        var plots = await fixture.Client.SendRequest(new GetStoryPlotsParams(), cts.Token);
        Assert.NotEmpty(plots.Campaigns);

        var roles = new List<string?>();
        foreach (var campaign in plots.Campaigns)
        {
            var definition = await fixture.Client.SendRequest(
                new GetEffectiveObjectParams { ObjectId = campaign.Name, TypeName = "Campaign" }, cts.Token);
            var played = Tags(definition.Xml, "Starting_Active_Player").LastOrDefault();
            // Every occurrence is a list of faction and type pairs, and the last pair of a faction wins.
            var control = Tags(definition.Xml, "AI_Player_Control")
                .SelectMany(v => v.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
                .Chunk(2).Where(pair => pair.Length == 2)
                .GroupBy(pair => pair[0], pair => pair[1], StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.Last(), StringComparer.OrdinalIgnoreCase);
            var stories = await RowsAsync(new SymbolStep(CampaignList, campaign.Name),
                StoryOutlineSource.FactionsPage, cts.Token);

            var expected = campaign.Factions
                .Select(f => (f.Faction, Role: RoleOf(f.Faction, control.GetValueOrDefault(f.Faction), played)))
                .ToList();
            Assert.Equal(
                expected.Select(e => $"{campaign.Name}: {e.Faction} {e.Role}").Order(StringComparer.Ordinal),
                stories.Rows.Select(r => $"{campaign.Name}: {r.ListedAs} {r.Value}").Order(StringComparer.Ordinal));
            if (expected.Any(e => e.Role?.StartsWith("player", StringComparison.Ordinal) == true))
                Assert.StartsWith("player", stories.Rows[0].Value, StringComparison.Ordinal);
            roles.AddRange(expected.Select(e => e.Role));
        }

        Assert.Contains(roles, r => r is not null);
        return;

        static IEnumerable<string> Tags(string xml, string name)
        {
            return Regex.Matches(xml, $"<{name}>([^<]*)</{name}>", RegexOptions.IgnoreCase)
                .Select(m => m.Groups[1].Value.Trim())
                .Where(v => v.Length > 0);
        }

        static string? RoleOf(string faction, string? type, string? played)
        {
            var human = string.Equals(type, "Human", StringComparison.OrdinalIgnoreCase);
            if (string.Equals(faction, played, StringComparison.OrdinalIgnoreCase))
                return type is null || human ? "player" : "player:" + type;
            return type is null ? null : human ? "human" : "ai:" + type;
        }
    }

    /// <summary>
    ///     UC-1 in the campaign view's shape: a campaign lists its stories in its own place, each as
    ///     its faction with who plays it, and a story lists its plot files, battles and script in its.
    /// </summary>
    [Fact]
    public async Task ACampaign_ListsItsStoriesInPlace_EachAsItsFaction_WithItsContentInPlaceAsync()
    {
        await ReadyAsync();
        using var cts = Timeout();

        var campaign = await fixture.Client.SendRequest(new GetSymbolNodeParams(CampaignList, Campaign), cts.Token);
        var stories = await RowsAsync(s_campaign, StoryOutlineSource.FactionsPage, cts.Token);
        var story = await fixture.Client.SendRequest(
            new GetSymbolNodeParams(StoryPage, Story) { Path = [s_campaign] }, cts.Token);

        Assert.Equal([CampaignMapSource.MapRelation, StoryOutlineSource.FactionsPage], Pages(campaign));
        Assert.True(campaign.Relations.Single(r => r.Relation == StoryOutlineSource.FactionsPage).Inline);
        var row = Assert.Single(stories.Rows);
        Assert.Equal((Story, StoryPage, Faction), (row.Id, row.Page, row.ListedAs));
        // The campaign is played as the Underworld, whose player keeps an AI type.
        Assert.Equal("player:ScriptableHuman", row.Value);
        // The story names the plot manifest it is written in, and goes to that file.
        Assert.EndsWith(".xml", row.Detail, StringComparison.OrdinalIgnoreCase);
        Assert.EndsWith("/" + row.Detail, story.Location?.Uri, StringComparison.OrdinalIgnoreCase);
        // It goes to that file, and offers its graph as an action: the graph is no page of the browser.
        Assert.Equal(
            [new SymbolAction("definition", null), new SymbolAction(StoryOutlineSource.GraphAction, null)],
            story.Actions);
        // Opened, it is a preview page as every entry's is: who it is, its battles and its plot files.
        var page = await fixture.Client.SendRequest(new GetSymbolPreviewParams(StoryPage, Story), cts.Token);
        Assert.Equal("story", page.Adapter);
        Assert.Equal(
            [null, StoryOutlineSource.BattlesRelation, StoryOutlineSource.PlotFilesPage],
            page.Tiles.Select(t => t.Relation));
        Assert.True(page.Tiles[1].Count > 0);
        Assert.Equal(
        [
            StoryOutlineSource.PlotFilesPage, StoryOutlineSource.BattlesRelation, StoryOutlineSource.ScriptReference
        ], story.Relations.Where(r => r.Inline).Select(r => r.Relation));
        // A campaign's plot manifest is no script of its, and its set no object it names.
        Assert.DoesNotContain(campaign.Relations, r => r.Relation == StoryOutlineSource.ScriptReference);
        var named = await RowsAsync(s_campaign, StoryOutlineSource.ObjectsReference, cts.Token);
        Assert.NotEmpty(named.Rows);
        Assert.DoesNotContain(named.Rows, r => r is { Origin: "missing", Type: "Campaign" });
    }

    /// <summary>UC-2: faction, its campaigns, the campaign - which lists that faction's story in its place, and no other.</summary>
    [Fact]
    public async Task ThroughItsFaction_ACampaignListsThatFactionsStoryInPlaceAsync()
    {
        await ReadyAsync();
        using var cts = Timeout();

        var faction = await fixture.Client.SendRequest(new GetSymbolNodeParams(FactionList, Faction), cts.Token);
        var campaigns = await RowsAsync(s_faction, StoryOutlineSource.CampaignsPage, cts.Token);
        var campaign = await fixture.Client.SendRequest(
            new GetSymbolNodeParams(CampaignList, Campaign) { Path = [s_faction] }, cts.Token);
        var stories = await RowsAsync(s_campaign, StoryOutlineSource.FactionsPage, cts.Token, s_faction);

        Assert.Equal([StoryOutlineSource.CampaignsPage], Pages(faction));
        Assert.Contains(campaigns.Rows, r => r is { Id: Campaign, Page: CampaignList });
        Assert.Equal([CampaignMapSource.MapRelation, StoryOutlineSource.FactionsPage], Pages(campaign));
        Assert.True(campaign.Relations.Single(r => r.Relation == StoryOutlineSource.FactionsPage).Inline);
        var story = Assert.Single(stories.Rows);
        Assert.Equal((Story, Faction), (story.Id, story.ListedAs));
    }

    [Fact]
    public async Task AStorysBattles_AreTheOnesThePlotsFeedLists_InItsOrderAsync()
    {
        await ReadyAsync();
        using var cts = Timeout();
        var plots = await fixture.Client.SendRequest(new GetStoryPlotsParams(), cts.Token);
        var expected = plots.Campaigns.Single(c => c.Name == Campaign).Factions.Single(f => f.Faction == Faction)
            .Battles!.OrderBy(b => b.Rank).ToList();
        SymbolStep[] above = [s_campaign];

        var node = await fixture.Client.SendRequest(new GetSymbolNodeParams(StoryPage, Story) { Path = above },
            cts.Token);
        var battles = await RowsAsync(new SymbolStep(StoryPage, Story), StoryOutlineSource.BattlesRelation,
            cts.Token, above);

        Assert.NotEmpty(expected);
        Assert.Equal(Story, node.Entry?.Id);
        // The story opens as its graph, whole.
        Assert.Null(node.Open.Reason);
        Assert.Equal(new SymbolStoryTarget(Campaign, Faction), node.Story);
        Assert.Equal(expected.Count,
            node.Relations.Single(r => r.Relation == StoryOutlineSource.BattlesRelation).Count);
        Assert.Equal(expected.Select(b => Story + "/" + b.Key), battles.Rows.Select(r => r.Id));
        Assert.Equal(expected.Select((_, at) => $"{at + 1}/{expected.Count}"), battles.Rows.Select(r => r.Value));

        // And a battle as the story cut down to it, by the key the story graph is asked with; the
        // script its plots attach is the one the plots feed names for it.
        var first = new SymbolStep(StoryPage, battles.Rows[0].Id);
        var battle = await fixture.Client.SendRequest(new GetSymbolNodeParams(first.Page, first.Id), cts.Token);
        var scripts = await RowsAsync(first, StoryOutlineSource.ScriptReference, cts.Token);
        Assert.Equal(
            new SymbolStoryTarget(Campaign, Faction) { Scope = expected[0].Key, ScopeLabel = expected[0].Label },
            battle.Story);
        Assert.Equal(SymbolRoles.Reference,
            battle.Relations.Single(r => r.Relation == StoryOutlineSource.ScriptReference).Role);
        Assert.Equal(expected[0].LuaScripts!.Count, scripts.Total);

        // And back: the script's loaders name this battle.
        var script = Assert.Single(scripts.Rows, r => r.Page == "luaScripts");
        var loaders = await RowsAsync(new SymbolStep("luaScripts", script.Id), "loadedBy", cts.Token);
        Assert.Contains(loaders.Rows, r => r.Id == first.Id && r.Page == StoryPage);
    }

    /// <summary>
    ///     The campaign's map on the game's own data: the 32 names its Locations hold and its 16
    ///     trade routes, a route with the two ends its definition names, and Hoth with the one route
    ///     of the campaign that ends on it and what the campaign starts it with - 14 lines naming 10
    ///     units, the infantry squad twice. Without a campaign, Hoth lists every route that ends on it.
    /// </summary>
    [Fact]
    public async Task ACampaignsMap_HoldsItsPlanetsAndRoutes_AndAPlanetItsRoutesAndForcesAsync()
    {
        await ReadyAsync();
        using var cts = Timeout();
        var map = new SymbolStep(CampaignMapSource.MapPage, Campaign);

        var campaign = await fixture.Client.SendRequest(new GetSymbolNodeParams(CampaignList, Campaign), cts.Token);
        var mapNode = await fixture.Client.SendRequest(
            new GetSymbolNodeParams(map.Page, map.Id) { Path = [s_campaign] }, cts.Token);
        var planets = await RowsAsync(map, CampaignMapSource.PlanetsPage, cts.Token, s_campaign);
        var routes = await RowsAsync(map, CampaignMapSource.RoutesPage, cts.Token, s_campaign);

        Assert.True(campaign.Relations.Single(r => r.Relation == CampaignMapSource.MapRelation).Part);
        // The map is asked for by its campaign's name and is no campaign: it holds its own two
        // pages, and none of a campaign's - no factions, no story.
        Assert.Equal([CampaignMapSource.PlanetsPage, CampaignMapSource.RoutesPage], Pages(mapNode));
        Assert.Equal(32, planets.Total);
        Assert.Equal(16, routes.Total);
        Assert.Contains(routes.Rows, r => r is { Name: "Mustafar_Hoth", Value: "Mustafar - Hoth" });

        var hoth = planets.Rows.Single(r => r.Name == "Hoth");
        var planet = new SymbolStep(hoth.Page!, hoth.Id);
        SymbolStep[] above = [s_campaign, map];
        var node = await fixture.Client.SendRequest(new GetSymbolNodeParams(planet.Page, planet.Id) { Path = above },
            cts.Token);
        var itsRoutes = await RowsAsync(planet, CampaignMapSource.RoutesPage, cts.Token, above);
        var forces = await RowsAsync(planet, CampaignMapSource.ForcesPage, cts.Token, above);
        var atTheRoot = await fixture.Client.SendRequest(new GetSymbolNodeParams(planet.Page, planet.Id), cts.Token);
        var everyRoute = await RowsAsync(planet, CampaignMapSource.RoutesPage, cts.Token);

        Assert.Equal([CampaignMapSource.RoutesPage, CampaignMapSource.ForcesPage], Pages(node));
        Assert.Equal(["Mustafar_Hoth"], itsRoutes.Rows.Select(r => r.Name));
        Assert.Equal(10, forces.Total);
        Assert.Contains(forces.Rows, r => r is { Name: "Rebel_Infantry_Squad", Value: "2", Group: "Rebel" });
        // Reached without a campaign, the same planet lists every route that ends on it, and no forces.
        Assert.Equal([CampaignMapSource.RoutesPage], Pages(atTheRoot));
        Assert.Contains(everyRoute.Rows, r => r is { Name: "Mustafar_Hoth", Value: "Mustafar - Hoth" });
        Assert.All(everyRoute.Rows, r => Assert.Contains("Hoth", r.Value ?? "", StringComparison.OrdinalIgnoreCase));
        Assert.Equal(everyRoute.Total,
            atTheRoot.Relations.Single(r => r.Relation == CampaignMapSource.RoutesPage).Count);
    }

    /// <summary>
    ///     A kind's rows look alike at the top and beneath an entry (#497): the Trade Routes list shows
    ///     a route with its two ends, as a planet's routes do, and each page names the list its rows
    ///     are rows of - so the client shows that list's columns.
    /// </summary>
    [Fact]
    public async Task ATradeRoute_IsListedWithItsEnds_AtTheTopAsBeneathAPlanetAsync()
    {
        await ReadyAsync();
        using var cts = Timeout();
        var map = new SymbolStep(CampaignMapSource.MapPage, Campaign);

        var top = await fixture.Client.SendRequest(
            new GetSymbolPageParams("xml:TradeRoute") { Query = "Mustafar_Hoth" },
            cts.Token);
        var hoth = (await RowsAsync(map, CampaignMapSource.PlanetsPage, cts.Token, s_campaign)).Rows
            .Single(r => r.Name == "Hoth");
        var beneath = await fixture.Client.SendRequest(
            new GetSymbolNodeParams(hoth.Page!, hoth.Id) { Path = [s_campaign, map] }, cts.Token);

        Assert.Contains(top.Rows, r => r is { Name: "Mustafar_Hoth", Value: "Mustafar - Hoth" });
        Assert.Equal(
        [
            (CampaignMapSource.RoutesPage, "xml:TradeRoute"), (CampaignMapSource.ForcesPage, "xml:GameObjectType")
        ], beneath.Relations.Where(r => r.Role == SymbolRoles.Page).Select(r => (r.Relation, r.Lists)));
    }

    /// <summary>A story's events and what they name are entries of their story: Game Data lists none of them.</summary>
    [Fact]
    public async Task NoListOfGameData_HoldsWhatBelongsToAStoryAsync()
    {
        await ReadyAsync();
        using var cts = Timeout();

        var gameData =
            await fixture.Client.SendRequest(new GetSymbolOutlineParams(SymbolOutlines.GameData), cts.Token);

        Assert.Contains(gameData.Pages, p => p.Page == CampaignList);
        // Not the five by name: no type of a story at all, whatever the index calls one.
        Assert.DoesNotContain(gameData.Pages.Select(p => p.Page),
            page => page.StartsWith("xml:Story", StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>
    ///     A story's plot files and a battle's are the ones the plots feed lists for them, in its
    ///     order, each active or suspended as its manifest registers it.
    /// </summary>
    [Fact]
    public async Task AStorysPlotFiles_AndABattles_AreTheOnesThePlotsFeedListsAsync()
    {
        await ReadyAsync();
        using var cts = Timeout();
        var plots = await fixture.Client.SendRequest(new GetStoryPlotsParams(), cts.Token);
        var feed = plots.Campaigns.Single(c => c.Name == Campaign).Factions.Single(f => f.Faction == Faction);
        var battle = feed.Battles!.OrderBy(b => b.Rank).First();
        var story = new SymbolStep(StoryPage, Story);

        var node = await fixture.Client.SendRequest(new GetSymbolNodeParams(story.Page, story.Id), cts.Token);
        var own = await RowsAsync(story, StoryOutlineSource.PlotFilesPage, cts.Token);
        var ofTheBattle = await RowsAsync(new SymbolStep(StoryPage, Story + "/" + battle.Key),
            StoryOutlineSource.PlotFilesPage, cts.Token, story);

        Assert.Equal(
        [
            StoryOutlineSource.PlotFilesPage, StoryOutlineSource.BattlesRelation, StoryOutlineSource.FlagsPage,
            StoryOutlineSource.NotificationsPage, StoryOutlineSource.AiTriggersPage
        ], Pages(node));
        Assert.NotEmpty(feed.Threads);
        Assert.Equal(feed.Threads.Select(State), own.Rows.Select(r => (r.Name, r.Value)));
        Assert.NotEmpty(battle.Threads);
        Assert.Equal(battle.Threads.Select(State), ofTheBattle.Rows.Select(r => (r.Name, r.Value)));
        // One the workspace holds is an entry of the story, under the name its manifest writes.
        Assert.All(own.Rows.Zip(feed.Threads).Where(pair => pair.Second.Uri is not null), pair =>
            Assert.Equal((Story + "/plot:" + pair.Second.File, StoryPage), (pair.First.Id, pair.First.Page)));
        return;

        static (string, string?) State(StoryPlotThreadDto thread)
        {
            return (thread.File, thread.Suspended ? "suspended" : "active");
        }
    }

    /// <summary>
    ///     The events of the story's first plot file, on the game's own data: an event that waits for
    ///     another is waited for by none it does not name, and the event it waits for lists it back.
    ///     The story's names are the measured ones - 11 flags, each set by an event of the story, 342
    ///     notifications and no AI trigger.
    /// </summary>
    [Fact]
    public async Task APlotFilesEvents_SayWhatTheyWaitFor_AndTheStoryListsItsNamesAsync()
    {
        await ReadyAsync();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(120));
        var story = new SymbolStep(StoryPage, Story);
        var own = await RowsAsync(story, StoryOutlineSource.PlotFilesPage, cts.Token);
        var plot = new SymbolStep(StoryPage, own.Rows.First(r => r.Page is not null).Id);

        var node = await fixture.Client.SendRequest(new GetSymbolNodeParams(plot.Page, plot.Id) { Path = [story] },
            cts.Token);
        var events = await RowsAsync(plot, StoryOutlineSource.EventsPage, cts.Token, story);

        Assert.Equal([StoryOutlineSource.EventsPage], Pages(node));
        Assert.NotNull(node.Location);
        Assert.Equal(events.Total, node.Relations.Single(r => r.Relation == StoryOutlineSource.EventsPage).Count);
        Assert.True(events.Total > 100, $"The galactic plot file holds {events.Total} events.");
        Assert.All(events.Rows, r => Assert.Equal(StoryPage, r.Page));

        // The first event that waits for one: what it waits for is an event of the same file, and
        // that one lists it among what waits for it.
        SymbolRow? waiting = null;
        GetSymbolPageResult? waited = null;
        foreach (var row in events.Rows)
        {
            waited = await RowsAsync(new SymbolStep(StoryPage, row.Id), StoryOutlineSource.WaitsForReference,
                cts.Token);
            if (waited.Total == 0) continue;
            waiting = row;
            break;
        }

        Assert.NotNull(waiting);
        var prerequisite = waited!.Rows[0];
        Assert.Equal(StoryPage, prerequisite.Page);
        var back = await RowsAsync(new SymbolStep(StoryPage, prerequisite.Id), StoryOutlineSource.WaitedByReference,
            cts.Token);
        Assert.Contains(back.Rows, r => r.Id == waiting.Id);
        var opened = await fixture.Client.SendRequest(new GetSymbolNodeParams(StoryPage, waiting.Id), cts.Token);
        Assert.Equal(node.Location!.Uri, opened.Location?.Uri);
        Assert.All(opened.Relations, r => Assert.Equal(SymbolRoles.Reference, r.Role));

        var flags = await RowsAsync(story, StoryOutlineSource.FlagsPage, cts.Token);
        var notifications = await RowsAsync(story, StoryOutlineSource.NotificationsPage, cts.Token);
        var triggers = await RowsAsync(story, StoryOutlineSource.AiTriggersPage, cts.Token);
        Assert.Equal((11, 342, 0), (flags.Total, notifications.Total, triggers.Total));
        foreach (var flag in flags.Rows)
        {
            var setters = await RowsAsync(new SymbolStep(StoryPage, flag.Id), StoryOutlineSource.SetByReference,
                cts.Token);
            Assert.True(setters.Total > 0, $"No event of the story sets the flag {flag.Name}.");
        }
    }
}