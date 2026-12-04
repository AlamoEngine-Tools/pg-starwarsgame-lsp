// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Globalization;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Assets;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     A campaign's map (#497): a node of its own beneath the campaign, holding the planets and the
///     trade routes the campaign names. A planet lists the trade routes that end on it, and the
///     campaign on the path filters them to its own; it lists its starting forces only beneath a
///     campaign, which defines them per faction. A route lists its two ends, and is listed with them
///     wherever it is - the Trade Routes list of Game Data too.
/// </summary>
/// <remarks>
///     Read from the campaign's and the routes' own tags, every occurrence of each, as the project's
///     files write them. A campaign whose definition no file of the project holds names nothing here.
/// </remarks>
public sealed class CampaignMapSource(
    IGameIndexService index,
    ISchemaProvider schema,
    IVariantTagSource tags,
    IGameAssetResolver assets)
    : ISymbolOutlineSource, IRowFacts
{
    /// <summary>The page a campaign's map is the entry of, by the campaign's name.</summary>
    public const string MapPage = "campaignMap";

    /// <summary>A campaign's map, a part of the campaign.</summary>
    public const string MapRelation = "map";

    /// <summary>A map's planets, and a trade route's two.</summary>
    public const string PlanetsPage = "planets";

    /// <summary>A map's trade routes, and those of them that end on a planet.</summary>
    public const string RoutesPage = "tradeRoutes";

    /// <summary>What a campaign starts a planet with.</summary>
    public const string ForcesPage = "startingForces";

    private const string CampaignKind = "Campaign";
    private const string MapKind = "CampaignMap";
    private const string RouteKind = "TradeRoute";
    private const string RouteList = "xml:" + RouteKind;
    private const string PlanetKind = ObjectKindNames.Planet;
    private const string GameObjectType = GameTypeNames.GameObjectType;
    private const string ObjectList = "xml:" + GameObjectType;

    private static readonly char[] s_separators = [',', ' ', '\t', '\n', '\r'];
    private static readonly string[] s_endTags = ["Point_A", "Point_B"];

    public IReadOnlyList<string> Outlines => [];

    public IReadOnlyList<DossierPage> DossierPages => field ??=
    [
        new MapOf(this), new MapPlanets(this), new MapRoutes(this), new PlanetRoutes(this), new PlanetForces(this),
        new RoutePlanets(this)
    ];

    public IReadOnlyList<SymbolPageSummary> Pages(string outline)
    {
        return [];
    }

    public bool Owns(string page)
    {
        return page == MapPage;
    }

    /// <summary>The Trade Routes list shows each route with its two ends, as a route's page does.</summary>
    public bool Describes(string page)
    {
        return page == RouteList;
    }

    public SymbolRow Describe(SymbolRow row)
    {
        return row with { Value = EndsLabel(EndsOf(row.Id)) ?? row.Value };
    }

    /// <summary>A map has pages and no references: everything it lists is answered for a path.</summary>
    public GetSymbolPageResult Page(GetSymbolPageParams request)
    {
        return new GetSymbolPageResult([], 0);
    }

    public GetSymbolNodeResult Node(string page, string id)
    {
        // Nothing opens into a map yet: it is a node for what it holds.
        return Owns(page) && MapRow(id) is { } row
            ? new GetSymbolNodeResult(row, []) { Open = new SymbolAction("open", "noPreview") }
            : new GetSymbolNodeResult(null, []);
    }

    /// <summary>A map stands for its campaign: every page beneath it is filtered to that campaign.</summary>
    public IReadOnlyList<DossierBinding> Binds(string page, string id)
    {
        return Owns(page) && MapRow(id) is not null
            ? [new DossierBinding(MapKind, id), new DossierBinding(CampaignKind, id, false)]
            : [];
    }

    // A campaign's map, listed with the campaign's own origin; null for a campaign there is not.
    private SymbolRow? MapRow(string campaign)
    {
        var current = index.Current;
        if (current.ResolveOfType(campaign, CampaignKind) is not { } symbol) return null;

        var (origin, layer) = symbol.Origin is FileOrigin file
            ? ("layer:" + current.LayerRankOf(symbol), current.Documents.GetValueOrDefault(file.Uri)?.LayerName)
            : ("game", null);
        return new SymbolRow(campaign, campaign, null, [], origin, layer, [], MapPage);
    }

    // The names one of a campaign's list tags holds, over every occurrence of it, each once in the
    // order written: a planet or a route is one entry however often it is named.
    private List<string> Named(string campaign, string tag)
    {
        return
        [
            .. RepeatedTagReader.Values(index.Current, tags, campaign, tag, CampaignKind)
                .SelectMany(value => value.Split(s_separators, StringSplitOptions.RemoveEmptyEntries))
                .Distinct(StringComparer.OrdinalIgnoreCase)
        ];
    }

    private List<SymbolRow> Planets(string campaign)
    {
        return [.. Named(campaign, "Locations").Select(planet => Object(planet, GameObjectType))];
    }

    // A campaign's routes, or those of them that end on one planet; each with its two ends.
    private List<SymbolRow> Routes(string campaign, string? planet)
    {
        return
        [
            .. Named(campaign, "Trade_Routes")
                .Select(route => (Route: route, Ends: EndsOf(route)))
                .Where(r => planet is null || r.Ends.Any(end => Same(end, planet)))
                .Select(r => RouteRow(r.Route, r.Ends))
        ];
    }

    // Every route that ends on a planet, whichever campaign names it, by name: a route is a
    // definition of its own, not a campaign's.
    private List<SymbolRow> RoutesEndingOn(string planet)
    {
        return
        [
            .. SymbolCatalog.For(index.Current, assets.Names, schema).Rows(RouteList)
                .Select(route => (Route: route.Id, Ends: EndsOf(route.Id)))
                .Where(r => r.Ends.Any(end => Same(end, planet)))
                .OrderBy(r => r.Route, StringComparer.OrdinalIgnoreCase)
                .Select(r => RouteRow(r.Route, r.Ends))
        ];
    }

    // A route as a list holds it: with its two ends, where its definition names both.
    private SymbolRow RouteRow(string route, List<string> ends)
    {
        return Object(route, RouteKind) with { Value = EndsLabel(ends) };
    }

    private static string? EndsLabel(List<string> ends)
    {
        return ends.Count == 2 ? ends[0] + " - " + ends[1] : null;
    }

    // The two planets a route's own definition names as its ends; fewer where it names fewer.
    private List<string> EndsOf(string route)
    {
        var current = index.Current;
        return
        [
            .. s_endTags
                .Select(tag =>
                    RepeatedTagReader.Values(current, tags, route, tag, RouteKind) is [var end, ..] ? end : null)
                .OfType<string>()
                .Where(end => end.Length > 0)
        ];
    }

    // What a campaign starts a planet with: each unit once, in the order first named, with how
    // often it is named and the faction that starts with it. A line is faction, planet and unit;
    // one with fewer names nothing.
    private List<SymbolRow> Forces(string campaign, string planet)
    {
        return
        [
            .. RepeatedTagReader.Values(index.Current, tags, campaign, "Starting_Forces", CampaignKind)
                .Select(line => line.Split(',', StringSplitOptions.TrimEntries))
                .Where(fields => fields.Length >= 3 && fields.Take(3).All(field => field.Length > 0) &&
                                 Same(fields[1], planet))
                .GroupBy(fields => fields[2], StringComparer.OrdinalIgnoreCase)
                .Select(unit => Object(unit.Key, GameObjectType) with
                {
                    Value = unit.Count().ToString(CultureInfo.InvariantCulture), Group = unit.First()[0]
                })
        ];
    }

    // An object a campaign names, as the entry Game Data lists; named as missing where none is.
    private SymbolRow Object(string name, string type)
    {
        return SymbolCatalog.For(index.Current, assets.Names, schema).FindObject(name, type) ??
               new SymbolRow(name, name, type, [], "missing", null, []);
    }

    private static bool Same(string? a, string? b)
    {
        return string.Equals(a, b, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>A campaign's map: one node, in the page's place.</summary>
    private sealed class MapOf(CampaignMapSource on) : DossierPage
    {
        public override string Kind => CampaignKind;
        public override string Key => MapRelation;
        public override string Lists => MapPage;
        public override bool IsPart => true;

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            return on.MapRow(bound[CampaignKind]) is { } map ? [map] : [];
        }
    }

    private sealed class MapPlanets(CampaignMapSource on) : DossierPage
    {
        public override string Kind => MapKind;
        public override string Key => PlanetsPage;
        public override string Lists => ObjectList;

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            return on.Planets(bound[CampaignKind]);
        }
    }

    /// <summary>The map's routes; with a planet on the path, those of them that end on it.</summary>
    private sealed class MapRoutes(CampaignMapSource on) : DossierPage
    {
        public override string Kind => MapKind;
        public override string Key => RoutesPage;
        public override string Lists => RouteList;

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            return on.Routes(bound[CampaignKind], bound.GetValueOrDefault(PlanetKind));
        }
    }

    /// <summary>The routes that end on a planet; with a campaign on the path, that campaign's.</summary>
    private sealed class PlanetRoutes(CampaignMapSource on) : DossierPage
    {
        public override string Kind => PlanetKind;
        public override string Key => RoutesPage;
        public override string Lists => RouteList;

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            return bound.TryGetValue(CampaignKind, out var campaign)
                ? on.Routes(campaign, bound[PlanetKind])
                : on.RoutesEndingOn(bound[PlanetKind]);
        }
    }

    /// <summary>
    ///     What the campaign on the path starts a planet with. The one page that exists only in a
    ///     context: a campaign defines starting forces per faction, and no planet has any outside one.
    /// </summary>
    private sealed class PlanetForces(CampaignMapSource on) : DossierPage
    {
        public override string Kind => PlanetKind;
        public override string Key => ForcesPage;
        public override string Lists => ObjectList;
        public override IReadOnlyList<string> About => [CampaignKind];

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            return on.Forces(bound[CampaignKind], bound[PlanetKind]);
        }
    }

    /// <summary>A route's two ends, on every path: reached from one of them, it lists that one too.</summary>
    private sealed class RoutePlanets(CampaignMapSource on) : DossierPage
    {
        public override string Kind => RouteKind;
        public override string Key => PlanetsPage;
        public override string Lists => ObjectList;

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            return [.. on.EndsOf(bound[RouteKind]).Select(end => on.Object(end, GameObjectType))];
        }
    }
}
