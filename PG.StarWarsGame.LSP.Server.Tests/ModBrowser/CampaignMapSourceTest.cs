// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     A campaign's map (#497): a node of its own beneath the campaign, holding the planets and the
///     trade routes the campaign names. A planet lists the trade routes that end on it - a route is a
///     definition of its own - and the campaign on the path filters them to its own. Its starting
///     forces are a campaign's, so it lists them only beneath one.
/// </summary>
public sealed class CampaignMapSourceTest
{
    private const string Xml = "file:///c:/work/mod/data/xml/campaigns.xml";
    private const string CampaignList = "xml:Campaign";
    private const string Objects = "xml:GameObjectType";
    private const string Routes = "xml:TradeRoute";

    private static readonly SymbolStep s_campaign = new(CampaignList, "GC");
    private static readonly SymbolStep s_map = new(CampaignMapSource.MapPage, "GC");
    private static readonly SymbolStep s_hoth = new(Objects, "Hoth");

    /// <summary>
    ///     GC names three planets over two lines and two routes; Hoth starts with an infantry squad
    ///     written twice and a fighter, Coruscant with a unit nothing defines, and one line is half
    ///     written. Yavin starts with nothing. A third route, Hoth_Coruscant, no campaign names.
    /// </summary>
    private sealed class Tags : IVariantTagSource
    {
        public IReadOnlyList<VariantTag>? TryGetTags(string objectId)
        {
            return objectId switch
            {
                "GC" =>
                [
                    Tag("Locations", "Hoth,\n            Yavin, Coruscant"),
                    Tag("Trade_Routes", "Hoth_Yavin, Yavin_Coruscant"),
                    Tag("Starting_Forces", "Rebel, Hoth, Rebel_Infantry"),
                    Tag("Starting_Forces", "Rebel, Hoth, Rebel_Infantry"),
                    Tag("Starting_Forces", "Rebel, Hoth, X_Wing"),
                    Tag("Starting_Forces", "Empire, Coruscant, Stormtrooper"),
                    Tag("Starting_Forces", "Empire, Coruscant")
                ],
                "Hoth_Yavin" => [Tag("Point_A", "Hoth"), Tag("Point_B", "Yavin")],
                "Yavin_Coruscant" => [Tag("Point_A", "Yavin"), Tag("Point_B", "Coruscant")],
                "Hoth_Coruscant" => [Tag("Point_A", "Hoth"), Tag("Point_B", "Coruscant")],
                _ => null
            };
        }

        private static VariantTag Tag(string name, string value)
        {
            return new VariantTag(name, value, "", 0);
        }
    }

    private static GameIndex Index()
    {
        GameSymbol[] symbols =
        [
            Object("GC", 2, "Campaign"), Planet("Hoth", 10), Planet("Yavin", 20), Planet("Coruscant", 30),
            Object("Hoth_Yavin", 40, "TradeRoute"), Object("Yavin_Coruscant", 50, "TradeRoute"),
            Object("Hoth_Coruscant", 55, "TradeRoute"),
            Object("Rebel_Infantry", 60, "GameObjectType"), Object("X_Wing", 70, "GameObjectType")
        ];
        return GameIndex.Empty with
        {
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(Xml, new DocumentIndex(Xml, 1, [.. symbols], [], LayerRank: 1, LayerName: "Mod")),
            WorkspaceDefinitions = symbols.ToImmutableDictionary(s => s.Id, ImmutableArray.Create)
        };
    }

    private static GameSymbol Object(string id, int line, string type)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, type, new FileOrigin(Xml, line, 4), null);
    }

    private static GameSymbol Planet(string id, int line)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, "GameObjectType", new FileOrigin(Xml, line, 4), null,
            null, ["PLANET"]);
    }

    private static (ModBrowserOutlines Outlines, CampaignMapSource Map) Build()
    {
        var index = new FakeGameIndexService(Index());
        var schema = new SchemaProviderBuilder()
            .WithKind(new ObjectKindDefinition { Kind = ObjectKindNames.Planet, Behaviors = ["PLANET"] })
            .Build();
        var tags = new Tags();
        var map = new CampaignMapSource(index, schema, tags, new ListedAssets(index));
        var outlines = new ModBrowserOutlines(
        [
            new IndexOutlineSource(index, schema, tags, new FakeAssets(), new FileHelper(new MockFileSystem()), [],
                [map]),
            map
        ], DossierFilter.None);
        return (outlines, map);
    }

    private static IReadOnlyList<SymbolRow> Rows(ModBrowserOutlines outlines, SymbolStep entry, string page,
        params SymbolStep[] above)
    {
        return outlines.Page(new GetSymbolPageParams(entry.Page)
            { Parent = new SymbolParent(entry.Page, entry.Id, page), Path = above }).Rows;
    }

    private static (string Page, int? Count)[] Pages(GetSymbolNodeResult node)
    {
        return [.. node.Relations.Where(r => r.Role == SymbolRoles.Page).Select(r => (r.Relation, r.Count))];
    }

    private static (string Relation, string? Lists)[] Lists(GetSymbolNodeResult node)
    {
        return [.. node.Relations.Select(r => (r.Relation, r.Lists))];
    }

    /// <summary>The map is one node, shown in its relation's place, and what it is asked for with is its campaign.</summary>
    [Fact]
    public void ACampaign_HasItsMap_AsAPart()
    {
        var (outlines, map) = Build();

        var node = outlines.Node(CampaignList, "GC");
        var row = Assert.Single(Rows(outlines, s_campaign, CampaignMapSource.MapRelation));

        var part = Assert.Single(node.Relations, r => r.Relation == CampaignMapSource.MapRelation);
        Assert.Equal((SymbolRoles.Page, true, 1), (part.Role, part.Part, part.Count ?? -1));
        Assert.Equal(("GC", CampaignMapSource.MapPage), (row.Id, row.Page));
        Assert.Equal([new DossierBinding("CampaignMap", "GC"), new DossierBinding("Campaign", "GC", false)],
            map.Binds(CampaignMapSource.MapPage, "GC"));
        // Nothing opens into it yet: it is a node for what it holds.
        Assert.Equal("noPreview", outlines.Node(CampaignMapSource.MapPage, "GC", [s_campaign]).Open.Reason);
    }

    [Fact]
    public void TheMap_HoldsThePlanetsAndTheRoutes_InTheOrderTheCampaignNamesThem()
    {
        var (outlines, _) = Build();

        var node = outlines.Node(CampaignMapSource.MapPage, "GC", [s_campaign]);
        var planets = Rows(outlines, s_map, CampaignMapSource.PlanetsPage, s_campaign);
        var routes = Rows(outlines, s_map, CampaignMapSource.RoutesPage, s_campaign);

        Assert.Equal([(CampaignMapSource.PlanetsPage, 3), (CampaignMapSource.RoutesPage, 2)], Pages(node));
        Assert.Equal(["Hoth", "Yavin", "Coruscant"], planets.Select(r => r.Name));
        Assert.All(planets, r => Assert.Equal(Objects, r.Page));
        // A route with the two planets its own definition names as its ends.
        Assert.Equal([("Hoth_Yavin", "Hoth - Yavin"), ("Yavin_Coruscant", "Yavin - Coruscant")],
            routes.Select(r => (r.Name, r.Value)));
        Assert.All(routes, r => Assert.Equal(Routes, r.Page));
    }

    /// <summary>
    ///     The forces as the campaign names them for the planet, each unit once with how often it is
    ///     named, under the faction that starts with it. A line that is not faction, planet and unit
    ///     names nothing.
    /// </summary>
    [Fact]
    public void APlanetBeneathACampaign_ListsTheCampaignsRoutesThatEndOnIt_AndItsForcesThere()
    {
        var (outlines, _) = Build();
        SymbolStep[] above = [s_campaign, s_map];

        var node = outlines.Node(Objects, "Hoth", above);
        var routes = Rows(outlines, s_hoth, CampaignMapSource.RoutesPage, above);
        var forces = Rows(outlines, s_hoth, CampaignMapSource.ForcesPage, above);
        var missing = Rows(outlines, new SymbolStep(Objects, "Coruscant"), CampaignMapSource.ForcesPage, above);

        Assert.Equal([(CampaignMapSource.RoutesPage, 1), (CampaignMapSource.ForcesPage, 2)], Pages(node));
        Assert.Equal(["Hoth_Yavin"], routes.Select(r => r.Name));
        Assert.Equal([("Rebel_Infantry", "2", "Rebel"), ("X_Wing", "1", "Rebel")],
            forces.Select(r => (r.Name, r.Value, r.Group)));
        Assert.Equal([("Stormtrooper", "missing", "1", "Empire")],
            missing.Select(r => (r.Name, r.Origin, r.Value, r.Group)));
    }

    [Fact]
    public void APlanetThatStartsWithNothing_HasAnEmptyForcesPage()
    {
        var node = Build().Outlines.Node(Objects, "Yavin", [s_campaign, s_map]);

        var forces = Assert.Single(node.Relations, r => r.Relation == CampaignMapSource.ForcesPage);
        Assert.Equal((0, "none"), (forces.Count, forces.Reason));
    }

    /// <summary>
    ///     No campaign is on the path: the planet lists every route that ends on it, by name, and no
    ///     forces - a planet starts with forces only in a campaign.
    /// </summary>
    [Fact]
    public void APlanetAtTheRoot_ListsEveryRouteThatEndsOnIt_AndNoForces()
    {
        var (outlines, _) = Build();

        var node = outlines.Node(Objects, "Hoth");
        var routes = Rows(outlines, s_hoth, CampaignMapSource.RoutesPage);

        Assert.Equal([(CampaignMapSource.RoutesPage, 2)], Pages(node));
        Assert.Equal([("Hoth_Coruscant", "Hoth - Coruscant"), ("Hoth_Yavin", "Hoth - Yavin")],
            routes.Select(r => (r.Name, r.Value)));
        Assert.All(routes, r => Assert.Equal(Routes, r.Page));
    }

    /// <summary>The campaign on the path is a filter: of the routes that end on the planet, its own.</summary>
    [Fact]
    public void APlanetBeneathACampaign_ListsOnlyThatCampaignsRoutes()
    {
        var (outlines, _) = Build();

        var routes = Rows(outlines, s_hoth, CampaignMapSource.RoutesPage, s_campaign, s_map);

        Assert.Equal(["Hoth_Yavin"], routes.Select(r => r.Name));
    }

    /// <summary>A route lists its two ends, also reached from one of them: the tree is recursive.</summary>
    [Fact]
    public void ARoute_ListsItsTwoPlanets_OnEveryPath()
    {
        var (outlines, _) = Build();
        var route = new SymbolStep(Routes, "Hoth_Yavin");

        var ofTheMap = outlines.Node(route.Page, route.Id, [s_campaign, s_map]);
        var ends = Rows(outlines, route, CampaignMapSource.PlanetsPage, s_campaign, s_map);
        var ofAPlanet = outlines.Node(route.Page, route.Id, [s_campaign, s_map, s_hoth]);
        var endsOfAPlanet = Rows(outlines, route, CampaignMapSource.PlanetsPage, s_campaign, s_map, s_hoth);

        Assert.Equal([(CampaignMapSource.PlanetsPage, 2)], Pages(ofTheMap));
        Assert.Equal(["Hoth", "Yavin"], ends.Select(r => r.Name));
        Assert.Equal([(CampaignMapSource.PlanetsPage, 2)], Pages(ofAPlanet));
        Assert.Equal(["Hoth", "Yavin"], endsOfAPlanet.Select(r => r.Name));
    }

    /// <summary>
    ///     The Trade Routes list shows a route as its page beneath a planet does: with its two ends.
    /// </summary>
    [Fact]
    public void TheTradeRouteList_ListsEachRouteWithItsEnds()
    {
        var rows = Build().Outlines.Page(new GetSymbolPageParams(Routes)).Rows;

        Assert.Equal(
        [
            ("Hoth_Coruscant", "Hoth - Coruscant"), ("Hoth_Yavin", "Hoth - Yavin"),
            ("Yavin_Coruscant", "Yavin - Coruscant")
        ], rows.Select(r => (r.Name, r.Value)));
    }

    /// <summary>
    ///     Each page of a map names the list its rows are rows of - a route the Trade Routes list's, a
    ///     planet and a unit the Game Objects list's - so it shows the columns that list shows.
    /// </summary>
    [Fact]
    public void EveryPageOfAMap_NamesTheListItsRowsAreOf()
    {
        var (outlines, _) = Build();
        SymbolStep[] above = [s_campaign, s_map];

        Assert.Contains((CampaignMapSource.MapRelation, CampaignMapSource.MapPage),
            Lists(outlines.Node(CampaignList, "GC")));
        Assert.Equal([(CampaignMapSource.PlanetsPage, Objects), (CampaignMapSource.RoutesPage, Routes)],
            Lists(outlines.Node(CampaignMapSource.MapPage, "GC", [s_campaign])));
        Assert.Equal([(CampaignMapSource.RoutesPage, Routes), (CampaignMapSource.ForcesPage, Objects)],
            Lists(outlines.Node(Objects, "Hoth", above)).Where(r => r.Relation is
                CampaignMapSource.RoutesPage or CampaignMapSource.ForcesPage));
        Assert.Contains((CampaignMapSource.PlanetsPage, Objects), Lists(outlines.Node(Routes, "Hoth_Yavin", above)));
    }
}
