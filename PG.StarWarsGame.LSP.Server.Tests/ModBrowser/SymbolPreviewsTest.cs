// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.ModBrowser;
using PG.StarWarsGame.LSP.Server.ModBrowser.Pages;
using PG.StarWarsGame.LSP.Server.Persistence;
using PG.StarWarsGame.LSP.Xml;
using LspRange = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     An entry's preview (#270): the tiles its type's adapter lists, in order, each sized in grid
///     cells - answered by the server so every adapter is tested here, rendered by the webview.
/// </summary>
public sealed class SymbolPreviewsTest
{
    private const string Units = "file:///c:/work/mod/data/xml/units.xml";

    // A file of the project no text source holds: its objects have no problems to collect.
    private const string Fleet = "file:///c:/work/mod/data/xml/fleet.xml";
    private const string Page = "xml:GameObjectType";
    private const string Script = "file:///c:/work/mod/data/scripts/gameobject/myhero.lua";
    private const string Model = "data/art/models/ev_stardestroyer.alo";
    private const string Engine = "data/art/models/p_engine.alo";
    private const string Idle = "data/art/models/ev_stardestroyer_idle_00.ala";
    private const string Crowded = "data/art/models/ev_crowded.alo";

    // Two clips the game never opens: a type its table does not hold, and a take whose take 00 is missing.
    private const string NoSuchType = "data/art/models/ev_crowded_fly_00.ala";
    private const string AfterAGap = "data/art/models/ev_crowded_die_01.ala";

    // A script opens with a comment banner, as the game's own do; its source starts after it.
    private static readonly string s_script = string.Join("\n",
        "-- A banner the source skips",
        "--[[ and a block",
        "     comment ]]",
        "",
        "require(\"PGStateMachine\")",
        "",
        "function Definitions()",
        "end");

    private static readonly string s_units = string.Join("\n",
        "<GameObjectFiles>",
        "  <SpaceUnit Name=\"Star_Destroyer\">",
        "    <Space_Model_Name>EV_StarDestroyer.alo</Space_Model_Name>",
        "    <Encyclopedia_Text>TEXT_SD</Encyclopedia_Text>",
        "    <Max_Speed>2.0</Max_Speed>",
        "  </SpaceUnit>",
        "  <SpaceUnit Name=\"Star_Destroyer_Mk2\">",
        "    <Variant_Of_Existing_Type>Star_Destroyer</Variant_Of_Existing_Type>",
        "    <Max_Speed>3.0</Max_Speed>",
        "  </SpaceUnit>",
        "  <SFXEvent Name=\"Unit_Select_SD\">",
        "    <Samples>U_Select_1.wav</Samples>",
        "  </SFXEvent>",
        "</GameObjectFiles>");

    private static readonly Dictionary<string, XmlTagDefinition> s_tags = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Space_Model_Name"] = Tag("Space_Model_Name", ReferenceKind.ModelFile),
        ["Land_Model_Name"] = Tag("Land_Model_Name", ReferenceKind.ModelFile),
        ["Samples"] = Tag("Samples", ReferenceKind.AudioFile),
        ["Max_Speed"] = Tag("Max_Speed", ReferenceKind.None),
        ["HardPoints"] = Tag("HardPoints", ReferenceKind.XmlObject) with { ReferenceTypeName = "HardPoint" },
        ["Squadron_Units"] = Tag("Squadron_Units", ReferenceKind.XmlObject) with
        {
            ValueType = XmlValueType.GameObjectTypeReferenceList, ReferenceTypeName = "GameObjectType",
            MultipleAllowed = true, RepeatMode = RepeatMode.ADD
        }
    };

    // The kinds the game object pages are chosen by, as the schema declares them.
    private static FakeSchemaProvider Schema()
    {
        ObjectKindDefinition Behaves(string kind, string behaviour, string[]? flags = null)
        {
            return new ObjectKindDefinition { Kind = kind, Behaviors = [behaviour], Flags = flags ?? [] };
        }

        var builder = new SchemaProviderBuilder()
            .WithKind(Behaves(ObjectKindNames.Planet, "PLANET"))
            .WithKind(Behaves("UpgradeObject", "DUMMY_UPGRADE"))
            .WithKind(Behaves("SpaceUnit", "DUMMY_STARSHIP"))
            .WithKind(Behaves("Squadron", "DUMMY_SPACE_FIGHTER_SQUADRON"))
            .WithKind(Behaves("GroundCompany", "DUMMY_GROUND_COMPANY"))
            .WithKind(new ObjectKindDefinition { Kind = "HeroUnit", Flags = ["Is_Named_Hero"] })
            .WithKind(new ObjectKindDefinition { Kind = "SquadronUnit", MemberOf = ["Squadron_Units"] });
        foreach (var tag in s_tags.Values)
            builder.WithTag(tag);
        return builder.Build();
    }

    private static XmlTagDefinition Tag(string name, ReferenceKind kind)
    {
        return new XmlTagDefinition { Tag = name, ValueType = XmlValueType.NameReference, ReferenceKind = kind };
    }

    private sealed class Tags : IVariantTagSource
    {
        private const string Buttons =
            "<Unit_Ability><Type>SPOILER_LOCK</Type></Unit_Ability>" +
            "<Unit_Ability><Type>ION_CANNON_SHOT</Type>" +
            "<GUI_Activated_Ability_Name>Nebulon_Ion_Shot</GUI_Activated_Ability_Name></Unit_Ability>";

        private const string Abilities =
            "<Ion_Cannon_Shot_Attack_Ability Name=\"Nebulon_Ion_Shot\">" +
            "<Activation_Style>User_Input</Activation_Style></Ion_Cannon_Shot_Attack_Ability>" +
            "<Stealth_Ability Name=\"Nebulon_Cloak\"><Activation_Style>Take_Damage</Activation_Style></Stealth_Ability>";

        private static readonly Dictionary<string, (string Tag, string Value)[]> s_byObject = new()
        {
            ["Star_Destroyer"] =
            [
                ("Space_Model_Name", "EV_StarDestroyer.alo"), ("Encyclopedia_Text", "TEXT_SD"), ("Max_Speed", "2.0")
            ],
            ["Star_Destroyer_Mk2"] = [("Variant_Of_Existing_Type", "Star_Destroyer"), ("Max_Speed", "3.0")],
            // Its own model, moved by the Star Destroyer's clips.
            ["Borrowing_Pilot"] =
            [
                ("Land_Model_Name", "RI_PILOT.ALO"), ("Land_Model_Anim_Override_Name", "EV_StarDestroyer.alo")
            ],
            ["Unit_Select_SD"] = [("Samples", "U_Select_1.wav")],
            ["Coruscant"] = [("Encyclopedia_Text", "TEXT_CORUSCANT")],
            ["Nebulon_B"] =
            [
                ("HardPoints", "HP_Nebulon_Laser"), ("Unit_Abilities_Data", Buttons), ("Abilities", Abilities)
            ],
            ["Cinematic_Nebulon"] = [("HardPoints", "HP_Nebulon_Laser")],
            ["Rebel_X_Wing_Squadron"] = [("Squadron_Units", "X_Wing, X_Wing")]
        };

        public IReadOnlyList<VariantTag>? TryGetTags(string objectId)
        {
            return s_byObject.TryGetValue(objectId, out var found)
                ? found.Select((t, i) => new VariantTag(t.Tag, t.Value, $"<{t.Tag}>{t.Value}</{t.Tag}>", i)).ToList()
                : null;
        }
    }

    private sealed class Texts : IDocumentTextSource
    {
        public DocumentText? GetText(string canonicalUri)
        {
            return canonicalUri switch
            {
                Units => new DocumentText(s_units, 1, false),
                Script => new DocumentText(s_script, 1, false),
                _ => null
            };
        }
    }

    // One problem inside Star_Destroyer's definition (line 4), one inside the SFX event (line 11).
    private sealed class Diagnostics : IXmlDiagnosticsCollector
    {
        /// <summary>How often a document's diagnostics were run.</summary>
        public int Calls { get; private set; }

        public IReadOnlyList<Diagnostic> Collect(string uri, string text, GameIndex index)
        {
            Calls++;
            return
            [
                Problem(4, "Max_Speed is out of range", DiagnosticSeverity.Error),
                Problem(11, "Missing sample: U_Select_1.wav", DiagnosticSeverity.Warning),
                new Diagnostic
                {
                    Range = new LspRange(new Position(3, 4), new Position(3, 10)),
                    Severity = DiagnosticSeverity.Hint, Message = "A hint is not a problem"
                }
            ];
        }

        private static Diagnostic Problem(int line, string message, DiagnosticSeverity severity)
        {
            return new Diagnostic
            {
                Range = new LspRange(new Position(line, 4), new Position(line, 12)),
                Severity = severity, Message = message
            };
        }
    }

    private static GameSymbol Object(string id, int line, string type, string? variantOf = null)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, type, new FileOrigin(Units, line, 2), null)
        {
            VariantBaseId = variantOf, MemberLists = new()
        };
    }

    // A game object of the fleet file, by what it behaves like, the flags it sets and the units it lists.
    private static GameSymbol Behaving(string id, string behaviour, string[]? flags = null,
        Dictionary<string, string[]>? lists = null)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, "GameObjectType", new FileOrigin(Fleet, 0, 2), null,
            null, [behaviour], flags ?? [], MemberLists: lists ?? new());
    }

    // The previews, with the layouts a person saved, by page; none by default.
    private static SymbolPreviews Previews(Func<string, TileLayout?>? saved = null, Diagnostics? diagnostics = null)
    {
        GameSymbol[] symbols =
        [
            Object("Star_Destroyer", 1, "GameObjectType"),
            Object("Star_Destroyer_Mk2", 6, "GameObjectType", "Star_Destroyer"),
            Object("Borrowing_Pilot", 8, "GameObjectType"),
            Object("Unit_Select_SD", 10, "SFXEvent"),
            // A planet whose text defines a body, as the vanilla planets' do.
            new GameSymbol("Coruscant", GameSymbolKind.XmlObject, "GameObjectType", new FileOrigin(Units, 13, 2), null,
                null, ["PLANET"], MemberLists: new())
        ];
        GameSymbol[] fleet =
        [
            Behaving("Nebulon_B", "DUMMY_STARSHIP"),
            // A ship of a cut scene: no kind of unit, and it has hardpoints like one.
            Behaving("Cinematic_Nebulon", "PROP"),
            Behaving("Rebel_X_Wing_Squadron", "DUMMY_SPACE_FIGHTER_SQUADRON",
                lists: new() { ["Squadron_Units"] = ["X_Wing"] }),
            // A fighter behaves like no unit kind: a squadron listing it is what makes it a unit.
            Behaving("X_Wing", "DUMMY_SPACE_FIGHTER"),
            // A hero company is a hero as well as a company; the company decides its page.
            Behaving("Vader_Team", "DUMMY_GROUND_COMPANY", ["Is_Named_Hero"]),
            Behaving("Shield_Upgrade", "DUMMY_UPGRADE")
        ];
        var shipped = new GameSymbol("Shipped_Only", GameSymbolKind.XmlObject, "GameObjectType",
            new FileOrigin(@"DATA\XML\UNITS.XML", 12, 4), null);
        var index = GameIndex.Empty with
        {
            Baseline = BaselineIndex.Empty with
            {
                Symbols = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add(shipped.Id, [shipped])
            },
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(Units, new DocumentIndex(Units, 1, [.. symbols], [], LayerRank: 0, LayerName: "Mod"))
                .Add(Fleet, new DocumentIndex(Fleet, 1, [.. fleet], [], LayerRank: 0, LayerName: "Mod"))
                .Add(Script, new DocumentIndex(Script, 1, [], [], ["PGStateMachine"], LayerRank: 0, LayerName: "Mod")),
            WorkspaceDefinitions =
            symbols.Concat(fleet).ToImmutableDictionary(s => s.Id, s => ImmutableArray.Create(s)),
            AssetFiles = MergedAssetFileIndex.Merge(
                [Model, Engine, Idle, Crowded, "data/art/textures/sd.dds", Blast, NoSuchType, AfterAGap], []),
            // The model's three bones and two textures, one of which no file holds - the other is
            // named as a .tga the project ships as a .dds, which the game takes for the same texture;
            // the engine effect's one texture.
            ModelBones = ImmutableDictionary<string, ImmutableArray<string>>.Empty
                // Every name a bone reference resolves to: its three bones, and a mesh named apart
                // from any bone, at whose origin the engine places one.
                .Add(ModelBoneKey.From(Model), ["Root", "HP_Weapon_00", "HP_Engine_00", "Hull_Mesh"]),
            ModelTextures = ImmutableDictionary<string, ImmutableArray<string>>.Empty
                .Add(ModelBoneKey.From(Model), ["SD.tga", "sd_missing.dds"])
                .Add(ModelBoneKey.From(Engine), ["sd.dds"])
                // More textures than a list was ever cut at.
                .Add(ModelBoneKey.From(Crowded), [.. Enumerable.Range(0, 25).Select(i => $"crowd_{i:00}.dds")]),
            ParticleSystems = [ModelBoneKey.From(Engine)]
        };
        var schema = Schema();
        var tags = new Tags();
        var catalog = SymbolCatalog.Build(index, new ListedAssets(index).Names, [], [],
            new SchemaProviderBuilder().Build());
        // The model's proxies name the engine effect and one no file holds.
        // The model and the script are files of the project on disk; the engine effect ships packed.
        var relations = new SymbolRelations(index, schema, tags, catalog, new ListedAssets(index).Names,
            id => id == Model ? ["P_Engine", "P_Missing"] : [],
            id => id switch
            {
                Model => ModelFile,
                Script => ScriptFile,
                _ => null
            });
        // The model file's own skeleton: three bones.
        return new SymbolPreviews(index, relations, tags, new Texts(), diagnostics ?? new Diagnostics(), Disk(),
            id => id == Model ? 3 : null, schema, saved);
    }

    private const string ModelFile = @"C:\work\mod\Data\Art\Models\EV_StarDestroyer.alo";
    private const string ScriptFile = @"C:\work\mod\Data\Scripts\GameObject\MyHero.lua";
    private static readonly DateTime s_created = new(2026, 3, 1, 9, 30, 0, DateTimeKind.Utc);
    private static readonly DateTime s_changed = new(2026, 10, 20, 17, 5, 0, DateTimeKind.Utc);

    private static MockFileSystem Disk()
    {
        MockFileData File(byte[] bytes)
        {
            return new MockFileData(bytes) { CreationTime = s_created, LastWriteTime = s_changed };
        }

        return new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [ModelFile] = File(new byte[1536]),
            [ScriptFile] = File(System.Text.Encoding.UTF8.GetBytes(s_script))
        });
    }

    // Every tile as (kind, x, y, width, height) on the preview's grid.
    private static List<(string Kind, int X, int Y, int Width, int Height)> Layout(GetSymbolPreviewResult preview)
    {
        return preview.Tiles.Select(t => (t.Kind, t.X, t.Y, t.Width, t.Height)).ToList();
    }

    // Every tile as (id, state, reason).
    private static List<(string? Id, string State, string? Reason)> States(GetSymbolPreviewResult preview)
    {
        return preview.Tiles.Select(t => (t.Id, t.State, t.Reason)).ToList();
    }

    // The generic game object page, on three columns: the header and the problems, two columns wide,
    // across the top; under them the encyclopedia card, the relations and the references side by side.
    [Fact]
    public void AGameObjectOfNoPagesKind_GetsTheGenericPage()
    {
        var preview = Previews().Preview(Page, "Star_Destroyer");

        Assert.Equal("gameObject", preview.Adapter);
        Assert.Equal("gameObject", preview.Page);
        // No saved copy: the layout is the default, which the arrange mode resets to.
        Assert.False(preview.Saved);
        Assert.Same(preview.Layout, preview.DefaultLayout);
        Assert.Equal((3, 6), (preview.Columns, preview.Rows));
        Assert.Equal(
            [
                ("identity", 0, 0, 1, 2), ("problems", 1, 0, 2, 2), ("encyclopedia", 0, 2, 1, 4),
                ("relations", 1, 2, 1, 4), ("entries", 2, 2, 1, 4)
            ],
            Layout(preview));
        Assert.Equal("referencedBy", preview.Tiles.Single(t => t.Id == "references").Relation);
        Assert.Equal("Star_Destroyer", preview.Tiles.Single(t => t.Kind == "encyclopedia").ObjectId);
    }

    // The layout is the page's whole catalogue: the dedicated tiles the default leaves out are in it,
    // hidden, for Add tile to offer.
    [Fact]
    public void TheLayout_HoldsEveryTileOfThePage_ThoseTheDefaultLeavesOutHidden()
    {
        var layout = Previews().Preview(Page, "Star_Destroyer").Layout!;

        Assert.Equal(3, layout.Columns);
        Assert.Equal(
            [
                ("identity", true), ("problems", true), ("encyclopedia", true), ("relations", true),
                ("references", true), ("hardpoints", false), ("models", false), ("sfxEvents", false),
                ("activeAbilities", false), ("passiveAbilities", false)
            ],
            layout.Tiles.Select(t => (t.Id, t.Shown)));
    }

    // A tile is never left out for an entry: one with nothing to show is in its place, empty or out
    // of scope, with the reason (#347).
    [Fact]
    public void ATileWithNothingToShow_KeepsItsPlace_EmptyOrOutOfScope_WithItsReason()
    {
        var previews = Previews();

        Assert.Equal(
            [
                ("identity", "content", null), ("problems", "pending", null),
                ("encyclopedia", "content", null), ("relations", "content", null), ("references", "empty", "none")
            ],
            States(previews.Preview(Page, "Star_Destroyer_Mk2")));
        Assert.Equal(
            [
                ("identity", "content", null), ("problems", "pending", null),
                ("encyclopedia", "empty", "noEncyclopedia"), ("relations", "empty", "notInModFiles"),
                ("references", "empty", "none")
            ],
            States(previews.Preview(Page, "Shipped_Only")));
        // The problems, filled by a request of their own: none, and none for a definition no file holds.
        Assert.Equal(("empty", "noProblems"), StateOf(previews.Tile(Page, "Star_Destroyer_Mk2", "problems")));
        Assert.Equal(("outOfScope", "notInProject"), StateOf(previews.Tile(Page, "Shipped_Only", "problems")));
    }

    private static (string State, string? Reason) StateOf(PreviewTile? tile)
    {
        return tile is null ? default : (tile.State, tile.Reason);
    }

    // The baseline holds no game object's tags: what a definition only the game holds names is not
    // known to be nothing.
    [Fact]
    public void AGameDefinitionsListsOfWhatItNames_SayItsTagsAreNotInTheModFiles()
    {
        var previews = Previews();

        Assert.All(new[] { "models", "sfxEvents", "activeAbilities", "passiveAbilities" },
            tile => Assert.Equal(("empty", "notInModFiles"),
                previews.Tile(Page, "Shipped_Only", tile) is { } t ? (t.State, t.Reason) : default));
    }

    [Fact]
    public void EachGameObject_GetsTheFirstPageWhoseConditionHolds()
    {
        var previews = Previews();

        Assert.Equal(
            [
                ("Coruscant", "planet"), ("Shield_Upgrade", "upgrade"), ("Rebel_X_Wing_Squadron", "team"),
                ("Vader_Team", "team"), ("Nebulon_B", "unit"), ("X_Wing", "unit"), ("Star_Destroyer", "gameObject")
            ],
            new[]
                {
                    "Coruscant", "Shield_Upgrade", "Rebel_X_Wing_Squadron", "Vader_Team", "Nebulon_B", "X_Wing",
                    "Star_Destroyer"
                }
                .Select(id => (id, previews.Preview(Page, id).Page)));
    }

    [Fact]
    public void AUnitsPage_ShowsItsHardpointsModelsSfxEventsAndAbilities()
    {
        var preview = Previews().Preview(Page, "Nebulon_B");

        Assert.Equal(
            [
                "identity", "problems", "encyclopedia", "relations", "references", "models", "activeAbilities",
                "hardpoints", "sfxEvents", "passiveAbilities"
            ],
            preview.Tiles.Select(t => t.Id));
        Assert.Equal(["HP_Nebulon_Laser"], preview.Tiles.Single(t => t.Id == "hardpoints").Entries.Select(e => e.Name));
    }

    // A dedicated tile on an entry its condition does not hold for is out of scope, saying why.
    [Fact]
    public void ADedicatedTile_IsOutOfScope_WhereItsConditionDoesNotHold()
    {
        var hardpoints = Previews().Tile(Page, "Star_Destroyer", "hardpoints")!;

        Assert.Equal(("outOfScope", "notAUnit"), (hardpoints.State, hardpoints.Reason));
    }

    // Measured on the 3,345 game objects FoC ships: no planet names an SFX event, and no planet and no
    // upgrade has an active ability. A model and a passive ability occur on every kind of page, so those two
    // tiles apply to every game object.
    [Theory]
    [InlineData("Coruscant", "sfxEvents", "outOfScope", "notForAPlanet")]
    [InlineData("Coruscant", "activeAbilities", "outOfScope", "notForAPlanetOrUpgrade")]
    [InlineData("Shield_Upgrade", "activeAbilities", "outOfScope", "notForAPlanetOrUpgrade")]
    [InlineData("Shield_Upgrade", "sfxEvents", "empty", "none")]
    [InlineData("Coruscant", "passiveAbilities", "empty", "none")]
    [InlineData("Coruscant", "models", "empty", "none")]
    public void AnEmptyDedicatedTile_SaysWhetherItAppliesToTheEntry(string id, string tile, string state,
        string reason)
    {
        var filled = Previews().Tile(Page, id, tile)!;

        Assert.Equal((state, reason), (filled.State, filled.Reason));
    }

    // 42 of FoC's game objects are no kind of unit and have hardpoints: a condition says why a tile is empty
    // and never empties one.
    [Fact]
    public void ADedicatedTileWithContent_ShowsIt_WhateverTheEntryIs()
    {
        var hardpoints = Previews().Tile(Page, "Cinematic_Nebulon", "hardpoints")!;

        Assert.Equal("content", hardpoints.State);
        Assert.Equal(["HP_Nebulon_Laser"], hardpoints.Entries.Select(e => e.Name));
    }

    // The active abilities are the unit's buttons, each with the ability it activates; the passive ones
    // are the type's abilities no button activates.
    [Fact]
    public void TheAbilities_SplitIntoTheButtonsAndTheAbilitiesNoButtonActivates()
    {
        var preview = Previews().Preview(Page, "Nebulon_B");

        Assert.Equal([("SPOILER_LOCK", null), ("ION_CANNON_SHOT", "Nebulon_Ion_Shot")],
            preview.Tiles.Single(t => t.Id == "activeAbilities").Entries.Select(e => (e.Name, e.Detail)));
        Assert.Equal([("Nebulon_Cloak", "Stealth_Ability")],
            preview.Tiles.Single(t => t.Id == "passiveAbilities").Entries.Select(e => (e.Name, e.Detail)));
    }

    // One tile lists every relation the entry names, grouped by relation.
    [Fact]
    public void TheRelationsTile_GroupsEveryRelationTheEntryNames()
    {
        var relations = Previews().Tile(Page, "Nebulon_B", "relations")!;

        Assert.Equal("content", relations.State);
        Assert.Equal([("hardpoints", 1, "HP_Nebulon_Laser")],
            relations.Groups!.Select(g => (g.Relation, g.Count, g.Entries.Single().Name)));
    }

    // ── a saved layout (#347) ────────────────────────────────────────────────

    private static LayoutTile Placed(string id, int x, int y, int width, int height)
    {
        return new LayoutTile { Id = id, X = x, Y = y, Width = width, Height = height };
    }

    // A person's layout of the page places its tiles; what the page gained since is reported, not placed.
    [Fact]
    public void ASavedLayout_PlacesThePagesTiles_AndReportsTheTilesItLacks()
    {
        var saved = new TileLayout
        {
            Columns = 2,
            Tiles = [Placed("identity", 0, 0, 2, 1), Placed("references", 0, 1, 1, 2), Placed("problems", 1, 1, 1, 2)]
        };

        var preview = Previews(page => page == "gameObject" ? saved : null).Preview(Page, "Star_Destroyer");

        Assert.Same(saved, preview.Layout);
        Assert.True(preview.Saved);
        Assert.Equal(PreviewPages.GenericGameObject.DefaultLayout, preview.DefaultLayout);
        Assert.Equal((2, 3), (preview.Columns, preview.Rows));
        Assert.Equal([("identity", 0, 0, 2, 1), ("entries", 0, 1, 1, 2), ("problems", 1, 1, 1, 2)], Layout(preview));
        Assert.Equal([
            "encyclopedia", "relations", "hardpoints", "models", "sfxEvents", "activeAbilities",
            "passiveAbilities"
        ], preview.NewTiles);
    }

    // A tile whose kind went keeps its cells, as a placeholder naming it.
    [Fact]
    public void ASavedTileThePageNoLongerHas_KeepsItsCells_AsRemoved()
    {
        var saved = new TileLayout
            { Columns = 3, Tiles = [Placed("identity", 0, 0, 1, 2), Placed("crew", 1, 0, 2, 2)] };

        var crew = Previews(_ => saved).Preview(Page, "Star_Destroyer").Tiles.Single(t => t.Id == "crew");

        Assert.Equal(("removed", PreviewTileStates.Removed, 1, 0, 2, 2),
            (crew.Kind, crew.State, crew.X, crew.Y, crew.Width, crew.Height));
    }

    // The definition is the file's, one click away with its highlighting; no preview repeats it
    // (maintainer, 2026-10-22).
    [Fact]
    public void NoPreview_RepeatsTheDefinitionItsFileShows()
    {
        var previews = Previews();

        Assert.All(
            new[]
            {
                previews.Preview(Page, "Star_Destroyer"), previews.Preview(Page, "Star_Destroyer_Mk2"),
                previews.Preview("xml:SFXEvent", "Unit_Select_SD"), previews.Preview("luaScripts", Script)
            },
            p => Assert.DoesNotContain(p.Tiles, t => t.Kind is "definition" or "source"));
    }

    [Fact]
    public void TheIdentity_NamesTheEntry_WhereItIsDefined_AndWhatItIsAVariantOf()
    {
        var identity = Previews().Preview(Page, "Star_Destroyer_Mk2").Tiles[0];

        Assert.Equal("Star_Destroyer_Mk2", identity.Entry?.Name);
        Assert.Equal(new SymbolLocation(Units, 6), identity.Location);
        Assert.Equal("Star_Destroyer", identity.VariantOf);
    }

    [Fact]
    public void Problems_AreTheErrorsAndWarningsInsideTheDefinition()
    {
        var previews = Previews();

        var problems = previews.Tile(Page, "Star_Destroyer", "problems")!;

        Assert.Equal(["Max_Speed is out of range"], problems.Entries.Select(e => e.Name));
    }

    // A link to a problem goes where the problem starts, as the editor's Problems view does: at its
    // column too, not at the start of its line.
    [Fact]
    public void AProblemsPlace_IsWhereItStarts_ItsLineAndItsColumn()
    {
        var problems = Previews().Tile(Page, "Star_Destroyer", "problems")!;

        Assert.Equal(new SymbolLocation(Units, 4) { Column = 4 }, problems.Entries[0].Location);
    }

    // The problems of a definition are its whole file's diagnostics, which can take seconds on a large
    // file: the page is answered without them, and the tile asks for them once the page is drawn.
    [Fact]
    public void APagesProblems_AreFilledByARequestOfTheirOwn_SoTheDiagnosticsNeverHoldThePageUp()
    {
        var diagnostics = new Diagnostics();
        var previews = Previews(diagnostics: diagnostics);

        var pending = previews.Preview(Page, "Star_Destroyer").Tiles.Single(t => t.Kind == "problems");

        Assert.Equal((PreviewTileStates.Pending, 0), (pending.State, diagnostics.Calls));
        Assert.Equal(["Max_Speed is out of range"],
            previews.Tile(Page, "Star_Destroyer", "problems")!.Entries.Select(e => e.Name));
        Assert.Equal(1, diagnostics.Calls);
    }

    [Fact]
    public void AProblem_CarriesItsSeverity_SoItIsDrawnAsTheProblemsViewDrawsIt()
    {
        var previews = Previews();

        var error = previews.Tile(Page, "Star_Destroyer", "problems")!;
        var warning = previews.Tile("xml:SFXEvent", "Unit_Select_SD", "problems")!;

        Assert.Equal("error", error.Entries.Single().Severity);
        Assert.Equal("warning", warning.Entries.Single().Severity);
    }

    // Every other XML type is a page of its own, on four columns: its problems three of them wide
    // beside the header; under them what the entry names in one relations tile and its references,
    // half the page each.
    [Fact]
    public void AnotherXmlType_IsAPageOfItsOwn_ItsRelationsAndItsReferencesSideBySide()
    {
        var preview = Previews().Preview("xml:SFXEvent", "Unit_Select_SD");

        Assert.Equal("xmlObject", preview.Adapter);
        Assert.Equal("xml:SFXEvent", preview.Page);
        Assert.Equal((4, 6), (preview.Columns, preview.Rows));
        Assert.Equal(
            [("identity", 0, 0, 1, 2), ("problems", 1, 0, 3, 2), ("relations", 0, 2, 2, 4), ("entries", 2, 2, 2, 4)],
            Layout(preview));
        Assert.Equal("referencedBy", preview.Tiles.Single(t => t.Kind == "entries").Relation);
        Assert.Equal(["samples"], preview.Tiles.Single(t => t.Kind == "relations").Groups!.Select(g => g.Relation));
    }

    // The tile is the card the action shows; a planet's is not drawn yet (#523). The planet page's
    // default leaves the tile out for that reason, and Add tile still offers it.
    [Fact]
    public void APlanetsEncyclopedia_IsOutOfScope_ThoughItsTextDefinesABody()
    {
        var previews = Previews();

        Assert.DoesNotContain(previews.Preview(Page, "Coruscant").Tiles, t => t.Kind == "encyclopedia");
        Assert.Equal(("outOfScope", "planet"),
            previews.Tile(Page, "Coruscant", "encyclopedia") is { } tile ? (tile.State, tile.Reason) : default);
    }

    // An entry that is not there has no preview. An animation has one since its users are known (#293).
    [Fact]
    public void NoEntryAtAll_HasNoPreview()
    {
        var previews = Previews();

        Assert.Null(previews.Preview("animations", "nothing_idle_00.ala").Adapter);
        Assert.Null(previews.Preview("models", "nothing.alo").Adapter);
        Assert.Null(previews.Preview(Page, "Nothing_By_This_Name").Adapter);
        Assert.True(SymbolPreviews.HasPreview("animations"));
        Assert.True(SymbolPreviews.HasPreview("models"));
        Assert.True(SymbolPreviews.HasPreview("xml:SFXEvent"));
    }

    // An animation's usage (#293): the model whose clip it is and its problems, a row each, beside the
    // header; then the objects that play it as their own model's and the objects that borrow it, side
    // by side.
    [Fact]
    public void AnAnimation_ShowsItsModel_AndWhoPlaysIt_OwnAndBorrowed()
    {
        var preview = Previews().Preview("animations", Idle);

        Assert.Equal("animation", preview.Adapter);
        Assert.Equal((6, 6), (preview.Columns, preview.Rows));
        Assert.Equal(
            [
                ("identity", 0, 0, 2, 2), ("entries", 2, 0, 4, 1), ("problems", 2, 1, 4, 1),
                ("entries", 0, 2, 3, 4), ("entries", 3, 2, 3, 4)
            ],
            Layout(preview));
        var lists = preview.Tiles.Where(t => t.Kind == "entries").ToList();
        Assert.Equal(["model", "playedBy", "playedThroughOverride"], lists.Select(t => t.Relation));
        Assert.Equal(["ev_stardestroyer.alo"], lists[0].Entries.Select(e => e.Name));
        // The variant inherits its base's model.
        Assert.Equal(["Star_Destroyer", "Star_Destroyer_Mk2"], lists[1].Entries.Select(e => e.Name));
        // An object that borrows the clip says which of its models the clip moves.
        Assert.Equal([("Borrowing_Pilot", "RI_PILOT.ALO")], lists[2].Entries.Select(e => (e.Name, e.Detail)));
    }

    // The game opens a clip only under a name it builds: a type of its table, in a run of takes from 00.
    [Fact]
    public void AnAnimationsProblems_SayWhenTheGameNeverOpensIt()
    {
        var previews = Previews();

        PreviewTile Problems(string clip)
        {
            return Assert.Single(previews.Preview("animations", clip).Tiles, t => t.Kind == "problems");
        }

        Assert.Equal((PreviewTileStates.Empty, "noProblems"), (Problems(Idle).State, Problems(Idle).Reason));
        Assert.Equal([("ev_crowded_fly_00.ala", "clipTypeUnknown", "warning")],
            Problems(NoSuchType).Entries.Select(e => (e.Name, e.Reason, e.Severity)));
        // Named by the take the game stops at.
        Assert.Equal([("ev_crowded_DIE_00.ala", "clipTakeNotReached", "warning")],
            Problems(AfterAGap).Entries.Select(e => (e.Name, e.Reason, e.Severity)));
    }

    // The picture is the page's main content, down the right half; what the decoded file says about
    // itself and what uses it are under the header. The webview reads both the picture and its facts
    // from the file by name, as the model preview reads its textures (#498).
    [Fact]
    public void ATexture_ShowsItsPictureDownTheRight_ItsFactsAndUsersUnderItsHeader()
    {
        var preview = Previews().Preview("textures", "data/art/textures/sd.dds");

        Assert.Equal("texture", preview.Adapter);
        Assert.Equal((6, 6), (preview.Columns, preview.Rows));
        Assert.Equal(
            [("identity", 0, 0, 3, 2), ("picture", 3, 0, 3, 6), ("texture", 0, 2, 3, 2), ("entries", 0, 4, 3, 2)],
            Layout(preview));
        Assert.Equal(["sd.dds", "sd.dds"],
            preview.Tiles.Where(t => t.Kind is "picture" or "texture").Select(t => t.ObjectId));
        Assert.True(SymbolPreviews.HasPreview("textures"));
        // The model that names it as the .tga the game takes for it, and the effect that names it.
        Assert.Equal("usedBy", preview.Tiles.Single(t => t.Kind == "entries").Relation);
        Assert.Equal(2, preview.Tiles.Single(t => t.Kind == "entries").Count);
    }

    private const string Blast = "data/audio/sfx/blast.wav";

    // A sound's waveform runs beside its header, two rows tall as the header's facts need; what the
    // decoded file says about itself and what uses it sit side by side under them. The webview reads both
    // from the file by its path (#499): the tile holds no control, the sound player plays it.
    [Fact]
    public void ASound_ShowsItsWaveformBesideItsHeader_ItsFactsAndUsersUnderThem()
    {
        var preview = Previews().Preview("audio", Blast);

        Assert.Equal("sound", preview.Adapter);
        Assert.Equal((6, 4), (preview.Columns, preview.Rows));
        Assert.Equal(
            [("identity", 0, 0, 2, 2), ("waveform", 2, 0, 4, 2), ("sound", 0, 2, 3, 2), ("entries", 3, 2, 3, 2)],
            Layout(preview));
        Assert.Equal([Blast, Blast],
            preview.Tiles.Where(t => t.Kind is "waveform" or "sound").Select(t => t.ObjectId));
        Assert.Equal("usedBy", preview.Tiles.Single(t => t.Kind == "entries").Relation);
        Assert.True(SymbolPreviews.HasPreview("audio"));
    }

    [Fact]
    public void AModel_PairsItsListsOnTheLeft_ItsTreeTheRightHalfFullHeight()
    {
        var preview = Previews().Preview("models", Model);

        Assert.Equal("model", preview.Adapter);
        // Four columns at their least width still fit beside the actions. The header three rows tall for
        // its seven facts, the problems one row under it, the lists two rows tall; the tree - the page's
        // main content, and a deep one - two columns by every row.
        Assert.Equal((4, 6), (preview.Columns, preview.Rows));
        Assert.Equal(
            [
                ("identity", 0, 0, 1, 3), ("entries", 1, 0, 1, 2), ("hierarchy", 2, 0, 2, 6),
                ("entries", 1, 2, 1, 2), ("problems", 0, 3, 1, 1), ("entries", 0, 4, 1, 2), ("entries", 1, 4, 1, 2)
            ],
            Layout(preview));
        // The tree is read from the model by name, as the model preview reads it.
        Assert.Equal("ev_stardestroyer.alo", preview.Tiles.Single(t => t.Kind == "hierarchy").ObjectId);
        Assert.Equal(["textures", "particleSystems", "usedBy", "animations"],
            preview.Tiles.Where(t => t.Kind == "entries").Select(t => t.Relation));
    }

    // Its bones are the file's skeleton, not every name a bone reference resolves to: a mesh named
    // apart from any bone is no bone of the model's (measured on FoC: the Star Destroyer's 71 bones
    // against 74 names).
    [Fact]
    public void AModelsHeader_CountsItsBones_Textures_ParticleSystems_AndAnimations()
    {
        var identity = Previews().Preview("models", Model).Tiles.Single(t => t.Kind == "identity");

        Assert.Equal(
            [
                new PreviewFact("bones", 3), new PreviewFact("textures", 2), new PreviewFact("particleSystems", 2),
                new PreviewFact("animations", 1)
            ],
            identity.Facts);
    }

    [Fact]
    public void AFilesHeader_SaysHowLargeItIs_AndWhenItWasCreatedAndLastChanged()
    {
        var file = Previews().Preview("models", Model).Tiles.Single(t => t.Kind == "identity").File;

        Assert.Equal(new PreviewFile(1536, s_created, s_changed), file);
    }

    [Fact]
    public void AScriptsHeader_AlsoCountsItsLines()
    {
        var file = Previews().Preview("luaScripts", Script).Tiles.Single(t => t.Kind == "identity").File;

        Assert.Equal(8, file?.Lines);
    }

    // A file only the game's archives hold has nothing on disk to describe.
    [Fact]
    public void APackedAssetsHeader_HasNoFileFacts()
    {
        Assert.Null(Previews().Preview("particleSystems", Engine).Tiles.Single(t => t.Kind == "identity").File);
    }

    [Fact]
    public void AModelsProblems_AreTheTexturesAndParticleSystemsItNamesThatNoFileHolds()
    {
        var problems = Previews().Preview("models", Model).Tiles.Single(t => t.Kind == "problems");

        Assert.Equal(2, problems.Count);
        Assert.Equal(
            [("sd_missing.dds", "missingTexture", "warning"), ("p_missing.alo", "missingParticleSystem", "warning")],
            problems.Entries.Select(e => (e.Name, e.Reason, e.Severity)));
    }

    [Fact]
    public void ATextureNamedAsATga_IsTheDdsTheProjectShips_AsTheGameTakesIt()
    {
        var textures = Previews().Preview("models", Model).Tiles.Single(t => t.Relation == "textures");

        Assert.Equal("data/art/textures/sd.dds", textures.Entries[0].Row?.Id);
    }

    [Fact]
    public void AnAssetsLine_HasNoDetail_ItsExtensionBeingAlreadyInItsName()
    {
        var textures = Previews().Preview("models", Model).Tiles.Single(t => t.Relation == "textures");

        Assert.All(textures.Entries, e => Assert.Null(e.Detail));
    }

    // The tile scrolls, so a list is never cut short with a count of what it left out.
    [Fact]
    public void AList_HoldsEveryEntry()
    {
        var textures = Previews().Preview("models", Crowded).Tiles.Single(t => t.Relation == "textures");

        Assert.Equal(25, textures.Count);
        Assert.Equal(25, textures.Entries.Count);
    }

    [Fact]
    public void AParticleSystem_IsPreviewedAsIdentity_Problems_Textures_AndReferences()
    {
        var preview = Previews().Preview("particleSystems", Engine);

        Assert.Equal("particleSystem", preview.Adapter);
        Assert.Equal(
            [("identity", 0, 0, 2, 2), ("entries", 2, 0, 2, 2), ("entries", 4, 0, 2, 3), ("problems", 0, 2, 4, 1)],
            Layout(preview));
        Assert.Equal(("empty", "noProblems"),
            preview.Tiles.Where(t => t.Kind == "problems").Select(t => (t.State, t.Reason)).SingleOrDefault());
        Assert.Equal(["textures", "usedBy"], preview.Tiles.Where(t => t.Kind == "entries").Select(t => t.Relation));
    }

    [Fact]
    public void ALuaScript_IsItsHeader_WithRequires_AndLoadedBy_BesideIt()
    {
        var preview = Previews().Preview("luaScripts", Script);

        Assert.Equal("luaScript", preview.Adapter);
        Assert.Equal((4, 3), (preview.Columns, preview.Rows));
        Assert.Equal([("identity", 0, 0, 2, 3), ("entries", 2, 0, 2, 1), ("entries", 2, 1, 2, 2)], Layout(preview));
        Assert.Equal(["requires", "loadedBy"], preview.Tiles.Where(t => t.Kind == "entries").Select(t => t.Relation));
    }
}