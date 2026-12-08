// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     What the Mod Browser lists (#270): every indexed entry once, by what it is, as the definition
///     the game uses - the highest layer's, else the game's own.
/// </summary>
public sealed class SymbolCatalogTest
{
    private const string Core = "file:///c:/work/core/data/xml/units.xml";
    private const string Mod = "file:///c:/work/mod/data/xml/units.xml";

    private static readonly IReadOnlyList<ObjectKindDefinition> Kinds =
    [
        new() { Kind = "SpaceUnit", Behaviors = ["SPACE_UNIT"] },
        new() { Kind = "Hero", Flags = ["Is_Named_Hero"] }
    ];

    private static GameSymbol Xml(string id, string type, string uri, string[]? behaviors = null,
        string[]? flags = null, string[]? affiliation = null, string? variantOf = null)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, type, new FileOrigin(uri, 0, null), null, variantOf,
            behaviors, flags, Affiliation: affiliation);
    }

    private static GameSymbol Shipped(string id, string type)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, type, new UnknownOrigin("baseline"), null);
    }

    /// <summary>
    ///     The game ships a Star Destroyer and an SFX event; the core library overrides the Star
    ///     Destroyer and adds a frigate; the mod overrides the frigate and adds a hero.
    /// </summary>
    private static GameIndex Index()
    {
        GameSymbol[] core =
        [
            Xml("Star_Destroyer", "GameObjectType", Core, ["SPACE_UNIT"]),
            Xml("Core_Frigate", "GameObjectType", Core, ["SPACE_UNIT"])
        ];
        GameSymbol[] mod =
        [
            Xml("Core_Frigate", "GameObjectType", Mod, ["SPACE_UNIT"], affiliation: ["Rebel"]),
            Xml("Hero_Ship", "GameObjectType", Mod, ["INFANTRY"], ["Is_Named_Hero"], ["Empire", "Rebel", "EMPIRE"])
        ];
        var baseline = BaselineIndex.Empty with
        {
            Symbols = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
                .Add("Star_Destroyer", [Shipped("Star_Destroyer", "GameObjectType")])
                .Add("Unit_Fire_SFX", [Shipped("Unit_Fire_SFX", "SFXEvent")])
        };
        var definitions = core.Concat(mod).GroupBy(s => s.Id)
            .ToImmutableDictionary(g => g.Key, g => g.ToImmutableArray());
        return GameIndex.Empty with
        {
            Baseline = baseline,
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(Core, new DocumentIndex(Core, 1, [.. core], [], LayerRank: 0, LayerName: "Core"))
                .Add(Mod, new DocumentIndex(Mod, 1, [.. mod], [], LayerRank: 1, LayerName: "Mod")),
            WorkspaceDefinitions = definitions,
            AssetFiles = MergedAssetFileIndex.MergeLayered(
                [
                    "data/art/models/ev_stardestroyer.alo", "data/art/models/p_smoke.alo",
                    "data/art/models/ev_stardestroyer_die.ala"
                ],
                [("data/art/models/core_frigate.alo", 0)]),
            ParticleSystems = ImmutableHashSet.Create(StringComparer.OrdinalIgnoreCase, "p_smoke.alo")
        };
    }

    private static SymbolCatalog Catalog()
    {
        return SymbolCatalog.Build(Index(), new ListedAssets(Index()).Names, Kinds, [],
            new SchemaProviderBuilder().Build());
    }

    // A fighter behaves like no unit kind; the squadron that lists it makes it one (#347), in the
    // Behaves like column as on its preview page.
    [Fact]
    public void AUnitASquadronLists_BehavesLikeASquadronUnit()
    {
        GameSymbol[] fleet =
        [
            Xml("Rebel_Squadron", "GameObjectType", Mod) with
            {
                MemberLists = new() { ["Squadron_Units"] = ["X_Wing"] }
            },
            Xml("X_Wing", "GameObjectType", Mod) with { MemberLists = new() }
        ];
        var index = GameIndex.Empty with
        {
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(Mod, new DocumentIndex(Mod, 1, [.. fleet], [], LayerRank: 0, LayerName: "Mod")),
            WorkspaceDefinitions = fleet.ToImmutableDictionary(s => s.Id, s => ImmutableArray.Create(s))
        };
        ObjectKindDefinition[] kinds = [new() { Kind = "SquadronUnit", MemberOf = ["Squadron_Units"] }];

        var catalog = SymbolCatalog.Build(index, new ListedAssets(index).Names, kinds, [],
            new SchemaProviderBuilder().Build());

        Assert.Equal(["SquadronUnit"], catalog.Rows("xml:GameObjectType").Single(r => r.Id == "X_Wing").Kinds);
        Assert.Empty(catalog.Rows("xml:GameObjectType").Single(r => r.Id == "Rebel_Squadron").Kinds);
    }

    private static GetSymbolPageResult Page(string page, string? query = null, int offset = 0, int limit = 200,
        IReadOnlyList<string>? kinds = null, IReadOnlyList<string>? origins = null,
        IReadOnlyList<string>? factions = null, string? sort = null)
    {
        return Catalog().Page(new GetSymbolPageParams(page)
        {
            Query = query, Offset = offset, Limit = limit, Kinds = kinds, Origins = origins, Factions = factions,
            Sort = sort
        });
    }

    [Fact]
    public void TheGameDataOutline_HasAPagePerType_CountingEachEntryOnce()
    {
        var outline = Catalog().Outline(SymbolOutlines.GameData);

        Assert.Equal(
            [new SymbolPageSummary("xml:GameObjectType", 3), new SymbolPageSummary("xml:SFXEvent", 1)],
            outline);
    }

    /// <summary>
    ///     A story's events, flags, notifications and AI triggers are entries of their story (#497):
    ///     one name means one thing per story, so no list of Game Data holds them. An object that
    ///     names one still finds its row.
    /// </summary>
    [Theory]
    [InlineData("StoryEvent")]
    [InlineData("StoryParser")]
    [InlineData("StoryFlag")]
    [InlineData("StoryAiTrigger")]
    [InlineData("StoryNotification")]
    public void TheGameDataOutline_ListsNoTypeOfAStory(string type)
    {
        const string plot = "file:///c:/work/mod/data/xml/story_plot.xml";
        GameSymbol[] symbols = [Xml("Begin", type, plot), Xml("GC", "Campaign", plot)];
        var index = GameIndex.Empty with
        {
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(plot, new DocumentIndex(plot, 1, [.. symbols], [], LayerRank: 1, LayerName: "Mod")),
            WorkspaceDefinitions = symbols.ToImmutableDictionary(s => s.Id, ImmutableArray.Create)
        };

        var catalog = SymbolCatalog.Build(index, new ListedAssets(index).Names, Kinds, [],
            new SchemaProviderBuilder().Build());

        Assert.Equal([new SymbolPageSummary("xml:Campaign", 1)], catalog.Outline(SymbolOutlines.GameData));
        Assert.Equal("Begin", catalog.Find("xml:" + type, "Begin")?.Name);
    }

    /// <summary>
    ///     Every type is an id space of its own: the shipped game has a Sarlacc faction and a Sarlacc
    ///     unit, and both are entries - one on each type's page - where one used to hide the other.
    /// </summary>
    [Fact]
    public void OneNameOfTwoTypes_IsTwoEntries_OneOnEachTypesPage()
    {
        const string factions = "file:///c:/work/mod/data/xml/factions.xml";
        GameSymbol[] symbols =
            [Xml("Sarlacc", "GameObjectType", Mod), Xml("Sarlacc", "Faction", factions)];
        var index = GameIndex.Empty with
        {
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(Mod, new DocumentIndex(Mod, 1, [symbols[0]], [], LayerRank: 1, LayerName: "Mod"))
                .Add(factions, new DocumentIndex(factions, 1, [symbols[1]], [], LayerRank: 1, LayerName: "Mod")),
            WorkspaceDefinitions = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
                .Add("Sarlacc", [.. symbols])
        };

        var catalog = SymbolCatalog.Build(index, new ListedAssets(index).Names, Kinds, [],
            new SchemaProviderBuilder().Build());

        Assert.Equal("Faction", catalog.Find("xml:Faction", "Sarlacc")!.Type);
        Assert.Equal("GameObjectType", catalog.Find("xml:GameObjectType", "Sarlacc")!.Type);
        Assert.Equal("Faction", catalog.FindObject("Sarlacc", "Faction")!.Type);
    }

    [Fact]
    public void ARow_IsTheDefinitionTheGameUses_NamingWhatItOverrides()
    {
        var rows = Page("xml:GameObjectType").Rows.ToDictionary(r => r.Name);

        Assert.Equal(["Core_Frigate", "Hero_Ship", "Star_Destroyer"], rows.Keys);
        Assert.Equal(("layer:1", "Mod"), (rows["Core_Frigate"].Origin, rows["Core_Frigate"].OriginName));
        Assert.Equal(["layer:0"], rows["Core_Frigate"].Overrides);
        Assert.Equal(("layer:0", "Core"), (rows["Star_Destroyer"].Origin, rows["Star_Destroyer"].OriginName));
        Assert.Equal(["game"], rows["Star_Destroyer"].Overrides);
        Assert.Empty(rows["Hero_Ship"].Overrides);
        Assert.Equal("game", Page("xml:SFXEvent").Rows.Single().Origin);
    }

    [Fact]
    public void AGameObjectRow_CarriesTheKindsItIs()
    {
        var rows = Page("xml:GameObjectType").Rows.ToDictionary(r => r.Name);

        Assert.Equal(["SpaceUnit"], rows["Core_Frigate"].Kinds);
        Assert.Equal(["Hero"], rows["Hero_Ship"].Kinds);
    }

    /// <summary>
    ///     A game object's factions (#286): its <c>Affiliation</c> names, each once whatever its case
    ///     and however often the tag repeats it, in the order written. None for an object without one.
    /// </summary>
    [Fact]
    public void AGameObjectRow_CarriesItsFactions_EachOnce()
    {
        var rows = Page("xml:GameObjectType").Rows.ToDictionary(r => r.Name);

        Assert.Equal(["Empire", "Rebel"], rows["Hero_Ship"].Factions);
        Assert.Equal(["Rebel"], rows["Core_Frigate"].Factions);
        Assert.Empty(rows["Star_Destroyer"].Factions);
    }

    /// <summary>A variant without an affiliation of its own shows its base's (#286); one with its own shows that.</summary>
    [Fact]
    public void AVariantRow_WithoutAnAffiliation_CarriesItsBasesFactions()
    {
        GameSymbol[] symbols =
        [
            Xml("Base_Ship", "GameObjectType", Mod, affiliation: ["Empire"]),
            Xml("Plain_Variant", "GameObjectType", Mod, variantOf: "Base_Ship"),
            Xml("Own_Variant", "GameObjectType", Mod, affiliation: ["Pirates"], variantOf: "Base_Ship")
        ];
        var index = GameIndex.Empty with
        {
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(Mod, new DocumentIndex(Mod, 1, [.. symbols], [], LayerRank: 1, LayerName: "Mod")),
            WorkspaceDefinitions = symbols.ToImmutableDictionary(s => s.Id, ImmutableArray.Create)
        };
        var catalog = SymbolCatalog.Build(index, new ListedAssets(index).Names, Kinds, [],
            new SchemaProviderBuilder().Build());

        var rows = catalog.Page(new GetSymbolPageParams("xml:GameObjectType")).Rows.ToDictionary(r => r.Name);

        Assert.Equal(["Empire"], rows["Plain_Variant"].Factions);
        Assert.Equal(["Pirates"], rows["Own_Variant"].Factions);
    }

    [Fact]
    public void TheFactionFilter_KeepsTheObjectsOfAnyFactionPicked_InAnyCase()
    {
        Assert.Equal(["Hero_Ship"], Page("xml:GameObjectType", factions: ["empire"]).Rows.Select(r => r.Name));
        Assert.Equal(["Core_Frigate", "Hero_Ship"],
            Page("xml:GameObjectType", factions: ["Rebel", "Empire"]).Rows.Select(r => r.Name));
    }

    /// <summary>
    ///     Every faction an object of the list names is counted over the other filters, the faction
    ///     filter left out, as the kinds are over every filter but their own (#286).
    /// </summary>
    [Fact]
    public void AGameObjectPage_CountsEveryFaction_OverEveryFilterButItsOwn()
    {
        Assert.Equal([new SymbolFactionCount("Empire", 1), new SymbolFactionCount("Rebel", 2)],
            Page("xml:GameObjectType").Factions);
        Assert.Equal([new SymbolFactionCount("Empire", 1), new SymbolFactionCount("Rebel", 2)],
            Page("xml:GameObjectType", factions: ["Empire"]).Factions);
        Assert.Equal([new SymbolFactionCount("Empire", 0), new SymbolFactionCount("Rebel", 1)],
            Page("xml:GameObjectType", kinds: ["SpaceUnit"]).Factions);
        Assert.Equal([new SymbolKindCount("Hero", 1), new SymbolKindCount("SpaceUnit", 0)],
            Page("xml:GameObjectType", factions: ["Empire"]).Kinds);
    }

    [Fact]
    public void APageWithoutGameObjects_HasNoFactions()
    {
        Assert.Empty(Page("xml:SFXEvent").Factions);
        Assert.Empty(Page("models").Factions);
    }

    [Fact]
    public void TheFactionsColumn_Sorts()
    {
        Assert.Equal(["Star_Destroyer", "Hero_Ship", "Core_Frigate"],
            Page("xml:GameObjectType", sort: "factions").Rows.Select(r => r.Name));
    }

    [Fact]
    public void TheNameQuery_PutsPrefixMatchesFirst_ThenTheRest()
    {
        var rows = Page("xml:GameObjectType", "star").Rows.Select(r => r.Name);

        Assert.Equal(["Star_Destroyer"], rows);
        // Alphabetically Hero_Ship comes first; as a prefix match Star_Destroyer does.
        Assert.Equal(["Star_Destroyer", "Hero_Ship"],
            Page("xml:GameObjectType", "s").Rows.Select(r => r.Name));
    }

    // FR-3 of #387: the search plate reads a pattern in three ways, and the server answers them all.
    [Theory]
    [InlineData("text", "s*r", new string[0])]
    [InlineData("wildcard", "s*r", new[] { "Star_Destroyer" })]
    [InlineData("regex", "^(hero|core)_", new[] { "Core_Frigate", "Hero_Ship" })]
    [InlineData("regex", "(", new string[0])]
    public void TheNameQuery_IsReadInItsMode(string mode, string query, string[] expected)
    {
        var page = Catalog().Page(new GetSymbolPageParams("xml:GameObjectType") { Query = query, QueryMode = mode });

        Assert.Equal(expected, page.Rows.Select(r => r.Name));
    }

    [Fact]
    public void OnlyPlainText_PutsPrefixMatchesFirst()
    {
        var page = Catalog().Page(new GetSymbolPageParams("xml:GameObjectType") { Query = "s", QueryMode = "regex" });

        Assert.Equal(["Hero_Ship", "Star_Destroyer"], page.Rows.Select(r => r.Name));
    }

    [Fact]
    public void APage_IsPagedOverTheFilteredTotal()
    {
        var page = Page("xml:GameObjectType", offset: 1, limit: 1);

        Assert.Equal(3, page.Total);
        Assert.Equal(["Hero_Ship"], page.Rows.Select(r => r.Name));
    }

    // Sorted on the server, before the page is cut: the table holds a page, and sorting only the rows
    // it holds would show a wrong order.
    [Fact]
    public void APage_IsSortedByAColumn_BeforeItIsPaged()
    {
        Assert.Equal(["Star_Destroyer", "Hero_Ship", "Core_Frigate"],
            Sorted("name", true).Rows.Select(r => r.Name));
        var first = Sorted("name", true, 1);
        Assert.Equal(["Star_Destroyer"], first.Rows.Select(r => r.Name));
        Assert.Equal(3, first.Total);
        // By what an entry behaves like, ties by name.
        Assert.Equal(["Hero_Ship", "Core_Frigate", "Star_Destroyer"],
            Sorted("kinds", false).Rows.Select(r => r.Name));
        // From the project's own layer down to the game's, as the panel reads origins.
        Assert.Equal(["Core_Frigate", "Hero_Ship", "Star_Destroyer"],
            Sorted("origin", false).Rows.Select(r => r.Name));
        Assert.Equal(["Star_Destroyer", "Core_Frigate", "Hero_Ship"],
            Sorted("origin", true).Rows.Select(r => r.Name));
        // A column asked for wins over the query's own order.
        Assert.Equal(["Hero_Ship", "Star_Destroyer"], Sorted("name", false, query: "s").Rows.Select(r => r.Name));
        return;

        GetSymbolPageResult Sorted(string column, bool descending, int limit = 200, string? query = null)
        {
            return Catalog().Page(new GetSymbolPageParams("xml:GameObjectType")
                { Sort = column, Descending = descending, Limit = limit, Query = query });
        }
    }

    // The sorted column is the order the list opens with: the plain character order, case folded,
    // where a letter sorts before an underscore. A word-aware comparison let the underscore slide
    // and put 2_Warpod ahead of 2M_Repulsor_Tank only once the Name header was clicked (#382).
    [Fact]
    public void SortingByName_IsTheOrderTheListOpensWith()
    {
        string[] names = ["2_Warpod", "2M_Repulsor_Tank", "A_Wing", "Alderaan"];
        var symbols = names.Select(n => Xml(n, "GameObjectType", Mod)).ToArray();
        var index = GameIndex.Empty with
        {
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(Mod, new DocumentIndex(Mod, 1, [.. symbols], [], LayerRank: 1, LayerName: "Mod")),
            WorkspaceDefinitions = symbols.ToImmutableDictionary(s => s.Id, ImmutableArray.Create)
        };
        var catalog = SymbolCatalog.Build(index, new ListedAssets(index).Names, Kinds, [],
            new SchemaProviderBuilder().Build());

        string[] opened = ["2M_Repulsor_Tank", "2_Warpod", "Alderaan", "A_Wing"];
        Assert.Equal(opened, Names(null));
        Assert.Equal(opened, Names(false));
        Assert.Equal(opened.Reverse(), Names(true));
        return;

        IEnumerable<string> Names(bool? descending)
        {
            return catalog.Page(new GetSymbolPageParams("xml:GameObjectType")
                    { Sort = descending is null ? null : "name", Descending = descending ?? false }).Rows
                .Select(r => r.Name);
        }
    }

    [Fact]
    public void TheKindsAndOriginFilters_Narrow()
    {
        Assert.Equal(["Core_Frigate"],
            Page("xml:GameObjectType", kinds: ["SpaceUnit"], origins: ["layer:1"]).Rows.Select(r => r.Name));
        Assert.Equal(["Unit_Fire_SFX"], Page("xml:SFXEvent", origins: ["game"]).Rows.Select(r => r.Name));
    }

    // Lua scripts have an outline of their own, grouped by the folders the games ship under
    // Data/Scripts; one outside them is Other. Every script still opens as a script.
    [Fact]
    public void TheScriptsOutline_GroupsScriptsByTheirFolder_EachOpeningAsAScript()
    {
        const string scripts = "file:///c:/work/mod/data/scripts/";
        string[] paths =
        [
            "gameobject/TieScript.lua", "Story/Story_Empire.lua", "library/PGBase.lua", "custom/Thing.lua",
            "Loose.lua"
        ];
        var documents = paths.Aggregate(Index().Documents, (known, path) => known.Add(scripts + path,
            new DocumentIndex(scripts + path, 1, [], [], LayerRank: 1, LayerName: "Mod")));
        var catalog = SymbolCatalog.Build(Index() with { Documents = documents },
            new ListedAssets(Index() with { Documents = documents }).Names, Kinds, [],
            new SchemaProviderBuilder().Build());

        var outline = catalog.Outline(SymbolOutlines.Scripts).ToDictionary(p => p.Page, p => p.Count);

        Assert.Equal(
        [
            "scripts:GameObject", "scripts:Library", "scripts:Story", "scripts:AI", "scripts:Evaluators",
            "scripts:FreeStore", "scripts:Interventions", "scripts:Miscellaneous", "scripts:Other"
        ], outline.Keys);
        Assert.Equal((1, 1, 1, 0, 2),
            (outline["scripts:GameObject"], outline["scripts:Story"], outline["scripts:Library"],
                outline["scripts:AI"], outline["scripts:Other"]));
        var script = catalog.Page(new GetSymbolPageParams("scripts:GameObject")).Rows.Single();
        Assert.Equal(("TieScript.lua", "luaScripts"), (script.Name, script.Page));
        Assert.NotNull(catalog.Find("luaScripts", "TieScript.lua"));
        Assert.DoesNotContain("luaScripts", catalog.Outline(SymbolOutlines.Assets).Select(p => p.Page));
    }

    [Fact]
    public void TheAssetsOutline_KeepsModelsAndParticleSystemsApart()
    {
        var outline = Catalog().Outline(SymbolOutlines.Assets).ToDictionary(p => p.Page, p => p.Count);

        Assert.Equal(2, outline["models"]);
        Assert.Equal(1, outline["particleSystems"]);
        Assert.Equal(1, outline["animations"]);
        Assert.Equal(["core_frigate.alo", "ev_stardestroyer.alo"], Page("models").Rows.Select(r => r.Name));
        Assert.Equal("game", Page("models").Rows.Single(r => r.Name == "ev_stardestroyer.alo").Origin);
        // Named by the project that ships it, as an object or a script is.
        Assert.Equal("layer:0", Page("models").Rows.Single(r => r.Name == "core_frigate.alo").Origin);
    }

    // #420: the game loads a PNG as a texture, so the textures page lists one.
    [Fact]
    public void TheTexturesPage_ListsEveryFormatTheGameLoads()
    {
        var index = GameIndex.Empty with
        {
            AssetFiles = MergedAssetFileIndex.Merge(
                ["data/art/textures/hull.dds", "data/art/textures/glow.tga", "data/art/textures/icon.png"], [])
        };
        var catalog = SymbolCatalog.Build(index, new ListedAssets(index).Names, [], [],
            new SchemaProviderBuilder().Build());

        var rows = catalog.Page(new GetSymbolPageParams("textures") { Limit = 200 }).Rows;

        Assert.Equal(["glow.tga", "hull.dds", "icon.png"], rows.Select(r => r.Name).Order(StringComparer.Ordinal));
    }

    [Fact]
    public void AGameObjectPage_CountsEveryKind_OverTheNameAndOriginFilters_NotTheKindFilter()
    {
        Assert.Equal([new SymbolKindCount("Hero", 1), new SymbolKindCount("SpaceUnit", 2)],
            Page("xml:GameObjectType").Kinds);
        Assert.Equal([new SymbolKindCount("Hero", 0), new SymbolKindCount("SpaceUnit", 1)],
            Page("xml:GameObjectType", "Star").Kinds);
        Assert.Equal([new SymbolKindCount("Hero", 1), new SymbolKindCount("SpaceUnit", 2)],
            Page("xml:GameObjectType", kinds: ["Hero"]).Kinds);
        Assert.Equal([new SymbolKindCount("Hero", 1), new SymbolKindCount("SpaceUnit", 1)],
            Page("xml:GameObjectType", origins: ["layer:1"]).Kinds);
    }

    [Fact]
    public void APageWithoutGameObjects_HasNoKinds()
    {
        Assert.Empty(Page("xml:SFXEvent").Kinds);
        Assert.Empty(Page("models").Kinds);
    }

    [Fact]
    public void ARow_NamesThePageItOpensOn()
    {
        Assert.All(Page("models").Rows, r => Assert.Equal("models", r.Page));
        Assert.All(Page("particleSystems").Rows, r => Assert.Equal("particleSystems", r.Page));
        Assert.All(Page("xml:SFXEvent").Rows, r => Assert.Equal("xml:SFXEvent", r.Page));
    }

    [Fact]
    public void AnUnknownPage_IsEmpty()
    {
        Assert.Equal(0, Page("xml:NoSuchType").Total);
        Assert.Empty(Catalog().Outline("noSuchOutline"));
    }
}