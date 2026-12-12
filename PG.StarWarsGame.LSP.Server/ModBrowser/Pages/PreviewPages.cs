// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.Server.ModBrowser.Pages;

/// <summary>A preview page definition (#347): its id, the renderer family it is, and its default layout.</summary>
/// <param name="Id">What the page is, and what a saved layout is kept under.</param>
/// <param name="Adapter">The renderer family, as <see cref="GetSymbolPreviewResult.Adapter" /> says it.</param>
/// <param name="DefaultLayout">Every tile of the page's catalogue, those the default leaves out hidden.</param>
public sealed record PreviewPage(string Id, string Adapter, TileLayout DefaultLayout);

/// <summary>
///     The page definitions (#347): which page an entry gets, and each page's default layout. The
///     server's only - a person arranges a page's tiles, never the pages.
/// </summary>
/// <remarks>
///     <para>
///         A game object gets the first page whose condition holds, the generic page otherwise. The
///         order is measured on the shipped XML (FoC 3345 game objects, EaW 1887): Team/Squadron comes
///         before Unit because every hero company and hero container is a hero unit too; templates a
///         variant only builds on, and death clones, behave like no unit kind and get the generic page.
///     </para>
///     <para>
///         Every other XML type is a page of its own on one shared default, so each keeps its own
///         layout; an asset, a script and a schema element are each one page.
///     </para>
/// </remarks>
public static class PreviewPages
{
    public const string GameObjectAdapter = "gameObject";

    /// <summary>What a unit is: anything that fights, flies, is built or stands on a map as one.</summary>
    public static readonly ICondition Unit = Is.Or(
        Is.Kind("SpaceUnit"), Is.Kind("SquadronUnit"), Is.Kind("CompanyUnit"), Is.Kind("HeroUnit"),
        Is.Kind("Transport"), Is.Kind("StarBase"), Is.Kind("GroundBase"), Is.Kind("OrbitalStructure"),
        Is.Kind("GroundStructure"));

    /// <summary>What a team is: a container of units - a team, a fleet, a squadron or a company.</summary>
    public static readonly ICondition Team = Is.Or(
        Is.Kind("Team"), Is.Kind("Fleet"), Is.Kind("Squadron"), Is.Kind("GroundCompany"));

    /// <summary>
    ///     The game object tiles that apply only under a condition, with the reason they are out of
    ///     scope where it does not hold. Every other tile applies to every game object.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, (ICondition Condition, string Reason)> TileConditions =
        new Dictionary<string, (ICondition, string)>(StringComparer.Ordinal)
        {
            [PreviewTiles.Hardpoints] = (Unit, "notAUnit")
        };

    // Every tile a game object page offers, in the order Add tile lists them.
    private static readonly string[] s_gameObjectTiles =
    [
        PreviewTiles.Identity, PreviewTiles.Problems, PreviewTiles.Encyclopedia, PreviewTiles.References,
        PreviewTiles.Relations, PreviewTiles.Hardpoints, PreviewTiles.Models, PreviewTiles.SfxEvents,
        PreviewTiles.ActiveAbilities, PreviewTiles.PassiveAbilities
    ];

    /// <summary>The generic game object page: every game object no other page's condition holds for.</summary>
    public static readonly PreviewPage GenericGameObject = GameObjectPage("gameObject",
        (PreviewTiles.Identity, 0, 0, 1, 2), (PreviewTiles.Problems, 1, 0, 1, 2),
        (PreviewTiles.Encyclopedia, 2, 0, 1, 4), (PreviewTiles.References, 0, 2, 2, 3),
        (PreviewTiles.Relations, 2, 4, 1, 2));

    private static readonly PreviewPage s_planet = GameObjectPage("planet",
        (PreviewTiles.Identity, 0, 0, 1, 2), (PreviewTiles.Problems, 1, 0, 1, 2),
        (PreviewTiles.Encyclopedia, 2, 0, 1, 2), (PreviewTiles.References, 0, 2, 2, 3),
        (PreviewTiles.Relations, 2, 2, 1, 3), (PreviewTiles.Models, 0, 5, 1, 2),
        (PreviewTiles.PassiveAbilities, 1, 5, 1, 2));

    private static readonly PreviewPage s_upgrade = GameObjectPage("upgrade",
        (PreviewTiles.Identity, 0, 0, 1, 2), (PreviewTiles.Problems, 1, 0, 1, 2),
        (PreviewTiles.Encyclopedia, 2, 0, 1, 4), (PreviewTiles.References, 0, 2, 2, 2),
        (PreviewTiles.PassiveAbilities, 0, 4, 2, 2), (PreviewTiles.Relations, 2, 4, 1, 2));

    private static readonly PreviewPage s_team = GameObjectPage("team",
        (PreviewTiles.Identity, 0, 0, 1, 2), (PreviewTiles.Problems, 1, 0, 1, 2),
        (PreviewTiles.Encyclopedia, 2, 0, 1, 4), (PreviewTiles.Relations, 0, 2, 2, 2),
        (PreviewTiles.ActiveAbilities, 0, 4, 1, 2), (PreviewTiles.References, 1, 4, 2, 2));

    private static readonly PreviewPage s_unit = GameObjectPage("unit",
        (PreviewTiles.Identity, 0, 0, 1, 2), (PreviewTiles.Problems, 1, 0, 1, 2),
        (PreviewTiles.Encyclopedia, 2, 0, 1, 4), (PreviewTiles.Hardpoints, 0, 2, 1, 2),
        (PreviewTiles.ActiveAbilities, 1, 2, 1, 2), (PreviewTiles.References, 0, 4, 2, 2),
        (PreviewTiles.Relations, 2, 4, 1, 2), (PreviewTiles.Models, 0, 6, 1, 1),
        (PreviewTiles.SfxEvents, 1, 6, 1, 1), (PreviewTiles.PassiveAbilities, 2, 6, 1, 1));

    /// <summary>The game object pages, first match wins.</summary>
    public static readonly CaseWhen<PreviewPage> GameObjects = CaseWhen<PreviewPage>
        .When(Is.Kind(ObjectKindNames.Planet), s_planet)
        .When(Is.Kind("UpgradeObject"), s_upgrade)
        .When(Team, s_team)
        .When(Unit, s_unit)
        .Else(GenericGameObject);

    /// <summary>The page of an object of another XML type, by its page: one definition per type.</summary>
    public static PreviewPage XmlType(string page)
    {
        return new PreviewPage(page, "xmlObject", Layout(3,
            [PreviewTiles.Identity, PreviewTiles.Problems, PreviewTiles.References, PreviewTiles.Relations],
            (PreviewTiles.Identity, 0, 0, 1, 2), (PreviewTiles.Problems, 1, 0, 1, 2),
            (PreviewTiles.References, 2, 0, 1, 4), (PreviewTiles.Relations, 0, 2, 2, 2)));
    }

    /// <summary>The page of an asset, a script or a schema element; null for a page with no preview.</summary>
    public static PreviewPage? Of(string page)
    {
        return page switch
        {
            "models" => Fixed(page, "model", 4,
                (PreviewTiles.Identity, 0, 0, 1, 2), (PreviewTiles.Problems, 1, 0, 1, 2), ("hierarchy", 2, 0, 2, 6),
                ("textures", 0, 2, 1, 2), ("particleSystems", 1, 2, 1, 2), ("animations", 0, 4, 1, 2),
                (PreviewTiles.UsedBy, 1, 4, 1, 2)),
            "particleSystems" => Fixed(page, "particleSystem", 6,
                (PreviewTiles.Identity, 0, 0, 2, 2), (PreviewTiles.Problems, 2, 0, 2, 2), ("textures", 0, 2, 4, 4),
                (PreviewTiles.UsedBy, 4, 0, 2, 6)),
            // An animation's usage (#293): the model whose clip it is, then the objects that play it as
            // their own model's and the objects that borrow it through their animation override.
            "animations" => Fixed(page, "animation", 6,
                (PreviewTiles.Identity, 0, 0, 2, 2), (PreviewTiles.Problems, 2, 0, 2, 2), ("model", 4, 0, 2, 2),
                ("playedBy", 0, 2, 3, 4), ("playedThroughOverride", 3, 2, 3, 4)),
            "textures" => Fixed(page, "texture", 6,
                (PreviewTiles.Identity, 0, 0, 3, 2), ("texture", 0, 2, 3, 2), (PreviewTiles.UsedBy, 0, 4, 3, 2),
                ("picture", 3, 0, 3, 6)),
            "audio" => Fixed(page, "sound", 6,
                (PreviewTiles.Identity, 0, 0, 6, 1), ("waveform", 0, 1, 6, 1), ("sound", 0, 2, 3, 2),
                (PreviewTiles.UsedBy, 3, 2, 3, 2)),
            "luaScripts" => Fixed(page, "luaScript", 6,
                (PreviewTiles.Identity, 0, 0, 2, 2), ("loadedBy", 2, 0, 2, 2), ("requires", 4, 0, 2, 2)),
            "schemaTypes" => Fixed(page, "schemaType", 6,
                (PreviewTiles.Identity, 0, 0, 2, 2), (PreviewTiles.Documentation, 2, 0, 4, 2), ("tags", 0, 2, 6, 2)),
            "schemaTags" => Fixed(page, "schemaTag", 6,
                (PreviewTiles.Identity, 0, 0, 2, 2), (PreviewTiles.Documentation, 2, 0, 2, 2),
                (PreviewTiles.Values, 4, 0, 2, 2)),
            "enums" => Fixed(page, "enum", 6,
                (PreviewTiles.Identity, 0, 0, 2, 2), (PreviewTiles.Documentation, 2, 0, 2, 2),
                (PreviewTiles.Values, 4, 0, 2, 4), (PreviewTiles.UsedBy, 0, 2, 4, 2)),
            "behaviours" => Fixed(page, "behaviour", 6,
                (PreviewTiles.Identity, 0, 0, 2, 2), (PreviewTiles.Documentation, 2, 0, 4, 2), ("objects", 0, 2, 6, 2)),
            _ => null
        };
    }

    /// <summary>
    ///     The page definition named <paramref name="id" />, as <see cref="GetSymbolPreviewResult.Page" />
    ///     names it; null for none.
    /// </summary>
    public static PreviewPage? ById(string id)
    {
        if (GameObjects.Values.FirstOrDefault(p => p.Id == id) is { } gameObjectPage) return gameObjectPage;
        return id.StartsWith("xml:", StringComparison.Ordinal) && id.Length > "xml:".Length ? XmlType(id) : Of(id);
    }

    private static PreviewPage GameObjectPage(string id,
        params (string Id, int X, int Y, int Width, int Height)[] shown)
    {
        return new PreviewPage(id, GameObjectAdapter, Layout(3, s_gameObjectTiles, shown));
    }

    // A page whose catalogue is the tiles its default shows.
    private static PreviewPage Fixed(string id, string adapter, int columns,
        params (string Id, int X, int Y, int Width, int Height)[] shown)
    {
        return new PreviewPage(id, adapter, Layout(columns, [.. shown.Select(s => s.Id)], shown));
    }

    // The shown tiles in reading order, then every other tile of the catalogue, hidden, one cell
    // wide and two tall until it is placed.
    private static TileLayout Layout(int columns, IReadOnlyList<string> catalogue,
        params (string Id, int X, int Y, int Width, int Height)[] shown)
    {
        var placed = shown.Select(s => new LayoutTile
            { Id = s.Id, X = s.X, Y = s.Y, Width = s.Width, Height = s.Height });
        var hidden = catalogue.Where(id => shown.All(s => s.Id != id))
            .Select(id => new LayoutTile { Id = id, Width = 1, Height = 2, Shown = false });
        return new TileLayout { Columns = columns, Tiles = [.. placed, .. hidden] };
    }
}

/// <summary>The ids of the tiles more than one page offers.</summary>
public static class PreviewTiles
{
    public const string Identity = "identity";
    public const string Problems = "problems";
    public const string Encyclopedia = "encyclopedia";
    public const string References = "references";
    public const string Relations = "relations";
    public const string Hardpoints = "hardpoints";
    public const string Models = "models";
    public const string SfxEvents = "sfxEvents";
    public const string ActiveAbilities = "activeAbilities";
    public const string PassiveAbilities = "passiveAbilities";
    public const string UsedBy = "usedBy";
    public const string Documentation = "documentation";
    public const string Values = "values";
}