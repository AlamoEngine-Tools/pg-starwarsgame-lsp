// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Preview.Tests;

/// <summary>
///     The animation set a scene plays (#164): the one the game takes - the object's animation override
///     for the model on stage, else that model's own - or another the request names.
/// </summary>
/// <remarks>
///     The fixture is the shipped pilot's case in small: a model with no clips of its own that plays
///     another model's through the land override.
/// </remarks>
public sealed class PreviewAnimationSetTest
{
    private static readonly string[] InfantryClips =
        ["infantry_idle_00.ala", "infantry_idle_01.ala", "infantry_move_00.ala"];

    private static readonly VariantTag[] Pilot =
    [
        Tag("Land_Model_Name", "pilot.alo"),
        Tag("Land_Model_Anim_Override_Name", "infantry.alo")
    ];

    // ── what the game plays ───────────────────────────────────────────────────

    [Fact]
    public void BuildForObject_NamesTheOverrideAsTheSet_BesideTheModelsOwn()
    {
        var scene = Builder(Pilot).BuildForObject("Pilot");

        Assert.Equal(InfantryClips, scene.Animations);
        Assert.Equal(
            new PreviewAnimationSets("infantry.alo",
                new PreviewAnimationSet("pilot.alo", 0),
                new PreviewAnimationSet("infantry.alo", 3, "Land_Model_Anim_Override_Name"),
                false),
            scene.AnimationSets);
    }

    [Fact]
    public void BuildForObject_HasNoOverrideSet_WhereTheObjectNamesNone()
    {
        var scene = Builder(Tag("Land_Model_Name", "infantry.alo")).BuildForObject("Pilot");

        Assert.Equal(
            new PreviewAnimationSets("infantry.alo", new PreviewAnimationSet("infantry.alo", 3), null, false),
            scene.AnimationSets);
    }

    [Fact]
    public void BuildForModel_HasItsOwnSetAndNoOverride()
    {
        var scene = Builder().BuildForModel("infantry.alo");

        Assert.Equal(
            new PreviewAnimationSets("infantry.alo", new PreviewAnimationSet("infantry.alo", 3), null, false),
            scene.AnimationSets);
    }

    [Fact]
    public void ASceneWithNoModelOnStage_HasNoSets()
    {
        Assert.Null(Builder().BuildForObject("Pilot").AnimationSets);
        Assert.Null(Builder().BuildForObject("Nobody").AnimationSets);
    }

    // ── the override goes with its model ─────────────────────────────────────
    //
    // Measured in the game: the land override is taken with the land model and the space override with
    // the space model. The first override written used to be taken whichever model stood on stage.

    [Fact]
    public void BuildForObject_LeavesTheLandOverrideToTheLandModel()
    {
        var scene = Builder(
            Tag("Space_Model_Name", "ship.alo"),
            Tag("Land_Model_Name", "pilot.alo"),
            Tag("Land_Model_Anim_Override_Name", "infantry.alo")).BuildForObject("Pilot");

        Assert.Equal("ship.alo", Assert.Single(scene.Parts).ModelRef);
        Assert.Null(scene.AnimationSource);
        Assert.Empty(scene.Animations);
        Assert.Equal(
            new PreviewAnimationSets("ship.alo", new PreviewAnimationSet("ship.alo", 0), null, false),
            scene.AnimationSets);
    }

    [Fact]
    public void BuildForObject_TakesTheSpaceOverrideWithTheSpaceModel()
    {
        var scene = Builder(
            Tag("Space_Model_Name", "ship.alo"),
            Tag("Land_Model_Name", "pilot.alo"),
            Tag("Land_Model_Anim_Override_Name", "twilek.alo"),
            Tag("Space_Model_Anim_Override_Name", "infantry.alo")).BuildForObject("Pilot");

        Assert.Equal("infantry.alo", scene.AnimationSource);
        Assert.Equal(new PreviewAnimationSet("infantry.alo", 3, "Space_Model_Anim_Override_Name"),
            scene.AnimationSets?.Override);
    }

    // ── a set the request names ──────────────────────────────────────────────

    [Fact]
    public void BuildForObject_PlaysTheSetTheRequestNames_AndSaysItIsNotTheGames()
    {
        var scene = Builder(Pilot).BuildForObject("Pilot", animationSet: "twilek.alo");

        Assert.Equal(["twilek_idle_00.ala"], scene.Animations);
        Assert.Equal("twilek.alo", scene.AnimationSource);
        Assert.Equal(
            new PreviewAnimationSets("twilek.alo",
                new PreviewAnimationSet("pilot.alo", 0),
                new PreviewAnimationSet("infantry.alo", 3, "Land_Model_Anim_Override_Name"),
                true),
            scene.AnimationSets);
    }

    [Theory]
    [InlineData("infantry.alo")]
    [InlineData("INFANTRY")]
    [InlineData("Data\\Art\\Models\\Infantry.ALO")]
    public void BuildForObject_NamingTheSetTheGamePlays_IsNoChoice(string named)
    {
        var scene = Builder(Pilot).BuildForObject("Pilot", animationSet: named);

        Assert.Equal(InfantryClips, scene.Animations);
        Assert.Equal("infantry.alo", scene.AnimationSource);
        Assert.Equal("infantry.alo", scene.AnimationSets?.Current);
        Assert.False(scene.AnimationSets?.Chosen);
    }

    [Fact]
    public void BuildForObject_NamingTheModelsOwnSetOverAnOverride_IsAChoice()
    {
        var scene = Builder(Pilot).BuildForObject("Pilot", animationSet: "pilot.alo");

        Assert.Empty(scene.Animations);
        // Its own, so no other model's name stands in for the hull's.
        Assert.Null(scene.AnimationSource);
        Assert.Equal("pilot.alo", scene.AnimationSets?.Current);
        Assert.True(scene.AnimationSets?.Chosen);
    }

    [Fact]
    public void BuildForModel_PlaysTheSetTheRequestNames()
    {
        var scene = Builder().BuildForModel("pilot.alo", "infantry.alo");

        Assert.Equal(InfantryClips, scene.Animations);
        Assert.Equal("infantry.alo", scene.AnimationSource);
        Assert.Equal(
            new PreviewAnimationSets("infantry.alo", new PreviewAnimationSet("pilot.alo", 0), null, true),
            scene.AnimationSets);
    }

    // ── fixture ──────────────────────────────────────────────────────────────

    private static PreviewSceneBuilder Builder(params VariantTag[] pilot)
    {
        string[] models = ["pilot.alo", "infantry.alo", "twilek.alo", "ship.alo"];
        var index = GameIndex.Empty with
        {
            WorkspaceDefinitions = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("Pilot",
            [
                new GameSymbol("Pilot", GameSymbolKind.XmlObject, "GameObjectType",
                    new FileOrigin("file:///units.xml", 0, 0), null)
            ]),
            ModelBones = models.ToImmutableDictionary(ModelBoneKey.From, _ => ImmutableArray.Create("Root"),
                StringComparer.OrdinalIgnoreCase),
            AssetFiles = MergedAssetFileIndex.Merge(
                [.. InfantryClips.Select(clip => "data/art/models/" + clip), "data/art/models/twilek_idle_00.ala"],
                [])
        };

        return new PreviewSceneBuilder(new FakeGameIndexService(index), new SchemaProviderBuilder().Build(),
            new FakeVariantTagSource().With("Pilot", pilot),
            new FakeAssets(models) { Listing = index.AssetFiles },
            ResxMessageCatalog.Server("en"));
    }

    private static VariantTag Tag(string name, string value)
    {
        return new VariantTag(name, value, $"<{name}>{value}</{name}>", 0);
    }
}