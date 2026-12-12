// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     Which objects play an animation (#293), by the game's own rule: an object's model loads the clips
///     named after it, or after its animation override when it sets one - and then none of its own.
/// </summary>
public sealed class AnimationPlayersTest
{
    private const string Units = "file:///c:/work/mod/data/xml/units.xml";
    private const string PlayedBy = "playedBy";
    private const string PlayedThroughOverride = "playedThroughOverride";

    private static readonly string[] s_objects =
    [
        "Rebel_Trooper", "Rebel_Veteran", "Sand_Person", "Sand_Chief", "Space_Thing", "Statue", "Planet_One",
        "Walker", "Walker_Borrowing"
    ];

    private static XmlTagDefinition Model(string name)
    {
        return new XmlTagDefinition
            { Tag = name, ValueType = XmlValueType.NameReference, ReferenceKind = ReferenceKind.ModelFile };
    }

    private static FakeSchemaProvider Schema()
    {
        var builder = new SchemaProviderBuilder();
        foreach (var tag in new[]
                 {
                     "Land_Model_Name", "Space_Model_Name", "Land_Model_Anim_Override_Name",
                     "Space_Model_Anim_Override_Name"
                 })
            builder.WithTag(Model(tag));
        foreach (var tag in new[] { "Galactic_Model_Name", "GUI_Model_Name", "Model_To_Attach" })
            builder.WithTag(Model(tag));
        builder.WithTag(new XmlTagDefinition
        {
            Tag = "Land_Terrain_Model_Mapping", ValueType = XmlValueType.TupleList, MultipleAllowed = true,
            Slots =
            [
                new TupleSlotDefinition { Label = "Environment", ReferenceKind = ReferenceKind.Enum },
                new TupleSlotDefinition { Label = "Model", ReferenceKind = ReferenceKind.ModelFile }
            ]
        });
        return builder.Build();
    }

    private sealed class Tags : IVariantTagSource
    {
        public IReadOnlyList<VariantTag>? TryGetTags(string objectId)
        {
            return objectId switch
            {
                // Plays its own model's clips.
                "Rebel_Trooper" => [new VariantTag("Land_Model_Name", "RI_INFANTRY.ALO", "", 0)],
                // Names its own model as the override, as the shipped Rebel_Trooper does: its own clips still.
                "Rebel_Veteran" =>
                [
                    new VariantTag("Land_Model_Name", "RI_INFANTRY.ALO", "", 0),
                    new VariantTag("Land_Model_Anim_Override_Name", "ri_infantry.alo", "", 1)
                ],
                // Borrows them, and so plays none of its own model's.
                "Sand_Person" =>
                [
                    new VariantTag("Land_Model_Name", "NI_SAND.ALO", "", 0),
                    new VariantTag("Land_Model_Anim_Override_Name", "RI_INFANTRY.ALO", "", 1)
                ],
                // The override is read by its base name: no extension, another case.
                "Sand_Chief" =>
                [
                    new VariantTag("Land_Model_Name", "NI_CHIEF.ALO", "", 0),
                    new VariantTag("Land_Model_Anim_Override_Name", "ri_infantry", "", 1)
                ],
                // A land override belongs to the land model: with none, it changes nothing.
                "Space_Thing" =>
                [
                    new VariantTag("Space_Model_Name", "RI_INFANTRY.ALO", "", 0),
                    new VariantTag("Land_Model_Anim_Override_Name", "NI_SAND.ALO", "", 1)
                ],
                // A model nothing animates.
                "Statue" => [new VariantTag("Land_Model_Name", "W_STATUE.ALO", "", 0)],
                // Two tags for one model, as the shipped planets have: one object, listed once.
                "Planet_One" =>
                [
                    new VariantTag("Galactic_Model_Name", "W_PLANET.ALO", "", 0),
                    new VariantTag("GUI_Model_Name", "w_planet.alo", "", 1)
                ],
                // Another model on each map environment, which stands in for the land model.
                "Walker" =>
                [
                    new VariantTag("Land_Model_Name", "W_WALKER.ALO", "", 0),
                    new VariantTag("Land_Terrain_Model_Mapping", "Desert, W_WALKER_D.ALO, Arctic, W_WALKER_A.ALO", "",
                        1)
                ],
                "Walker_Borrowing" =>
                [
                    new VariantTag("Land_Terrain_Model_Mapping", "Desert, W_WALKER_D.ALO, Arctic, W_WALKER_A.ALO", "",
                        0),
                    new VariantTag("Land_Model_Anim_Override_Name", "W_PLANET.ALO", "", 1)
                ],
                "HP_Gun" => [new VariantTag("Model_To_Attach", "W_GUN.ALO", "", 0)],
                _ => null
            };
        }
    }

    private static GameIndex Index()
    {
        var symbols = s_objects
            .Select((id, i) => new GameSymbol(id, GameSymbolKind.XmlObject, "GameObjectType",
                new FileOrigin(Units, 2 + 10 * i, 4), null))
            .Append(new GameSymbol("HP_Gun", GameSymbolKind.XmlObject, "HardPoint", new FileOrigin(Units, 900, 4),
                null))
            .ToList();
        return GameIndex.Empty with
        {
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(Units, new DocumentIndex(Units, 1, [.. symbols], [], LayerRank: 0, LayerName: "Mod")),
            WorkspaceDefinitions = symbols.ToImmutableDictionary(s => s.Id, ImmutableArray<GameSymbol> (s) => [s]),
            AssetFiles = MergedAssetFileIndex.Merge(
            [
                "data/art/models/ri_infantry.alo", "data/art/models/ni_sand.alo", "data/art/models/ni_chief.alo",
                "data/art/models/w_statue.alo",
                "data/art/models/ri_infantry_idle_00.ala", "data/art/models/ri_infantry_idle_01.ala",
                // A type the game's table does not hold, and a take after a gap: neither is ever loaded.
                "data/art/models/ri_infantry_transition_00.ala", "data/art/models/ri_infantry_move_01.ala",
                // The clips of a model whose only object borrows another's.
                "data/art/models/ni_sand_idle_00.ala",
                "data/art/models/w_planet.alo", "data/art/models/w_planet_idle_00.ala",
                "data/art/models/w_walker.alo", "data/art/models/w_walker_d.alo", "data/art/models/w_walker_a.alo",
                "data/art/models/w_walker_d_idle_00.ala",
                "data/art/models/w_gun.alo", "data/art/models/w_gun_attack_00.ala"
            ], [])
        };
    }

    private static SymbolRelations Relations()
    {
        var index = Index();
        var names = new ListedAssets(index).Names;
        return new SymbolRelations(index, Schema(), new Tags(),
            SymbolCatalog.Build(index, names, [], [], new SchemaProviderBuilder().Build()), names);
    }

    private static string[] Players(SymbolRelations relations, string clip, string relation)
    {
        var rows = relations.Rows("animations", clip, relation);
        Assert.NotNull(rows);
        return [.. rows.Select(r => r.Id)];
    }

    [Fact]
    public void AClip_IsPlayedByTheObjectsWhoseModelItIsNamedAfter()
    {
        var players = Players(Relations(), "ri_infantry_idle_00.ala", PlayedBy);

        // The space object too: the land override it writes has no land model to belong to.
        // And the one whose override names its own model: nothing is borrowed.
        Assert.Equal(["Rebel_Trooper", "Rebel_Veteran", "Space_Thing"], players);
    }

    [Fact]
    public void AClip_IsPlayedThroughTheOverride_ByTheObjectsThatNameItsBase()
    {
        var relations = Relations();

        var rows = relations.Rows("animations", "ri_infantry_idle_01.ala", PlayedThroughOverride);

        Assert.NotNull(rows);
        Assert.Equal(["Sand_Chief", "Sand_Person"], rows.Select(r => r.Id));
        // Each says which of its models the borrowed clips move.
        Assert.Equal(["NI_CHIEF.ALO", "NI_SAND.ALO"], rows.Select(r => r.Value));
    }

    [Fact]
    public void AnObjectWithAnOverride_DoesNotPlayItsOwnModelsClips()
    {
        var relations = Relations();

        Assert.Empty(Players(relations, "ni_sand_idle_00.ala", PlayedBy));
        Assert.Empty(Players(relations, "ni_sand_idle_00.ala", PlayedThroughOverride));
    }

    /// <summary>
    ///     Every tag that names a model names one that plays its clips: a planet's galactic and interface
    ///     models, the models a map environment puts in the land model's place, a hardpoint's own.
    /// </summary>
    [Fact]
    public void AClip_IsPlayedByTheObjectsThatNameItsModel_ThroughAnyModelTag()
    {
        var relations = Relations();

        Assert.Equal(["Planet_One"], Players(relations, "w_planet_idle_00.ala", PlayedBy));
        Assert.Equal(["Walker"], Players(relations, "w_walker_d_idle_00.ala", PlayedBy));
        Assert.Equal(["HP_Gun"], Players(relations, "w_gun_attack_00.ala", PlayedBy));
    }

    /// <summary>
    ///     A map environment's model stands in for the land model, and takes the land override with it. The
    ///     object is listed once, with every model of its own the clip moves.
    /// </summary>
    [Fact]
    public void AMapEnvironmentsModel_TakesTheLandOverride()
    {
        var rows = Relations().Rows("animations", "w_planet_idle_00.ala", PlayedThroughOverride);

        Assert.NotNull(rows);
        Assert.Equal([("Walker_Borrowing", "W_WALKER_D.ALO, W_WALKER_A.ALO")], rows.Select(r => (r.Id, r.Value)));
    }

    [Theory]
    [InlineData("ri_infantry_transition_00.ala")] // no type of the game's table
    [InlineData("ri_infantry_move_01.ala")] // take 00 is missing, so the game stops before it
    public void AClipTheGameNeverLoads_IsPlayedByNothing(string clip)
    {
        var relations = Relations();

        Assert.Empty(Players(relations, clip, PlayedBy));
        Assert.Empty(Players(relations, clip, PlayedThroughOverride));
    }

    /// <summary>
    ///     Who plays a clip needs every object's tags, so it is counted once asked for, never on opening
    ///     the clip - as the objects using a model are.
    /// </summary>
    [Fact]
    public void AnAnimationsNode_ListsItsModel_ThenWhoPlaysIt_CountedOnceAsked()
    {
        var relations = Relations();

        var opened = relations.Node("animations", "ri_infantry_idle_00.ala").Relations;
        Assert.Equal(
            [
                ("model", SymbolRoles.Page), (PlayedBy, SymbolRoles.Reference),
                (PlayedThroughOverride, SymbolRoles.Reference)
            ],
            opened.Select(r => (r.Relation, r.Role)));
        Assert.Equal([1, null, null], opened.Select(r => r.Count));

        relations.Rows("animations", "ri_infantry_idle_00.ala", PlayedBy);

        Assert.Equal([1, 3, 2],
            relations.Node("animations", "ri_infantry_idle_00.ala").Relations.Select(r => r.Count));
    }
}
