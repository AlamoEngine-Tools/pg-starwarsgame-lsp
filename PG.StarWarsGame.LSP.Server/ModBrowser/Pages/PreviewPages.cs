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
///     <para>
///         Each default is a document embedded in the server, <c>Layouts/&lt;page&gt;.json</c>
///         (<see cref="DefaultTileLayouts" />): the object a person's saved layout is, holding every
///         tile the page offers in the order Add tile lists them, those the default leaves out hidden.
///         A default sizes each tile to what it holds in the shipped data, measured through the
///         server's own previews of both games. A grid row is 80 px, so a tile of h rows shows
///         96h - 47 px: a list is as tall as three quarters of its filled entries need, five rows at
///         most, and a tile of one to three lines gets one or two rows.
///         Problems are prose - 90 characters at the median, 199 at the 90th percentile - so they take
///         two thirds of a game object page's width. The header, the problems and the encyclopedia
///         card keep the same cells on every game object page, and every default holds its shown tiles
///         in reading order.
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
    ///     scope where it does not hold. It is read for a tile that is empty, and never empties one: what
    ///     an entry has is shown, whatever the entry is. Every other tile applies to every game object.
    /// </summary>
    /// <remarks>
    ///     Measured on the 3,345 game objects FoC ships. None of its 64 planets names an SFX event, and none
    ///     of them and none of its 195 upgrades has an active ability. Models and passive abilities occur
    ///     on planets, upgrades, teams, units and the rest alike, so those tiles have no condition. 42
    ///     objects that are no kind of unit have hardpoints.
    /// </remarks>
    public static readonly IReadOnlyDictionary<string, (ICondition Condition, string Reason)> TileConditions =
        new Dictionary<string, (ICondition, string)>(StringComparer.Ordinal)
        {
            [PreviewTiles.Hardpoints] = (Unit, "notAUnit"),
            [PreviewTiles.SfxEvents] = (Is.Not(Is.Kind(ObjectKindNames.Planet)), "notForAPlanet"),
            [PreviewTiles.ActiveAbilities] =
                (Is.Not(Is.Or(Is.Kind(ObjectKindNames.Planet), Is.Kind(UpgradeKind))), "notForAPlanetOrUpgrade")
        };

    private const string UpgradeKind = "UpgradeObject";

    /// <summary>The generic game object page: every game object no other page's condition holds for.</summary>
    public static readonly PreviewPage GenericGameObject = Page("gameObject", GameObjectAdapter);

    // A planet's encyclopedia card is not drawn yet (#523): the tile is out of scope on every planet, so
    // its default leaves it out. It takes its four rows under the header again when the card is drawn.
    private static readonly PreviewPage s_planet = Page("planet", GameObjectAdapter);

    private static readonly PreviewPage s_upgrade = Page("upgrade", GameObjectAdapter);

    private static readonly PreviewPage s_team = Page("team", GameObjectAdapter);

    // Its hardpoints sit low: four of five units have none, and a tile never gives up its cells.
    private static readonly PreviewPage s_unit = Page("unit", GameObjectAdapter);

    /// <summary>The game object pages, first match wins.</summary>
    public static readonly CaseWhen<PreviewPage> GameObjects = CaseWhen<PreviewPage>
        .When(Is.Kind(ObjectKindNames.Planet), s_planet)
        .When(Is.Kind(UpgradeKind), s_upgrade)
        .When(Team, s_team)
        .When(Unit, s_unit)
        .Else(GenericGameObject);

    /// <summary>A story's page (#385): who it is, its battles in play order, and its plot files.</summary>
    public static readonly PreviewPage Story = Page("story", "story");

    /// <summary>A battle's page: who it is and its plot files.</summary>
    public static readonly PreviewPage Battle = Page("battle", "story");

    // The pages whose entries are an asset, a script or a schema element.
    private static readonly string[] s_fixedPages =
    [
        "models", "particleSystems", "animations", "textures", "audio", "luaScripts", "schemaTypes", "schemaTags",
        "enums", "behaviours"
    ];

    /// <summary>
    ///     Every page definition but those of the other XML types, which are one per type on one shared
    ///     default - see <see cref="XmlType" />.
    /// </summary>
    public static IReadOnlyList<PreviewPage> All =>
        [.. GameObjects.Values, .. s_fixedPages.Select(page => Of(page)!), Story, Battle];

    /// <summary>
    ///     The page of an object of another XML type, by its page: one definition per type, all on the
    ///     one default <c>xmlType</c>. On four columns: where such a type has problems they are the
    ///     longest messages of all, so they take three of them, and the two lists share the page under
    ///     them.
    /// </summary>
    public static PreviewPage XmlType(string page)
    {
        return Page(page, "xmlObject", "xmlType");
    }

    /// <summary>The page of an asset, a script or a schema element; null for a page with no preview.</summary>
    public static PreviewPage? Of(string page)
    {
        return page switch
        {
            // A model's header has seven facts under its name, which two rows cut off.
            "models" => Page(page, "model"),
            "particleSystems" => Page(page, "particleSystem"),
            // An animation's usage (#293): the model whose clip it is, then the objects that play it as
            // their own model's and the objects that borrow it through their animation override.
            "animations" => Page(page, "animation"),
            "textures" => Page(page, "texture"),
            // A sound's header has three facts under its name, which one row hid.
            "audio" => Page(page, "sound"),
            // A script's header has five facts under its name.
            "luaScripts" => Page(page, "luaScript"),
            "schemaTypes" => Page(page, "schemaType"),
            "schemaTags" => Page(page, "schemaTag"),
            "enums" => Page(page, "enum"),
            "behaviours" => Page(page, "behaviour"),
            _ => null
        };
    }

    /// <summary>
    ///     The page definition named <paramref name="id" />, as <see cref="GetSymbolPreviewResult.Page" />
    ///     names it; null for none.
    /// </summary>
    public static PreviewPage? ById(string id)
    {
        if (GameObjects.Values.Append(Story).Append(Battle).FirstOrDefault(p => p.Id == id) is { } page) return page;
        return id.StartsWith("xml:", StringComparison.Ordinal) && id.Length > "xml:".Length ? XmlType(id) : Of(id);
    }

    // A page on the default its document holds - the one named for the page, unless several pages
    // share one. A default the layout manager would refuse is a bug in the build, refused here.
    private static PreviewPage Page(string id, string adapter, string? document = null)
    {
        var page = new PreviewPage(id, adapter, DefaultTileLayouts.Of(document ?? id));
        TileLayouts.Validate(page, null, page.DefaultLayout);
        return page;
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