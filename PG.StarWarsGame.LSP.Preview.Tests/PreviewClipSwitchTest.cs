// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Preview.Tests;

/// <summary>
///     How the game goes from one of a unit's clips to the next (#445): whether an attack plays over the
///     clip that runs, and how long one clip takes to become another.
/// </summary>
public sealed class PreviewClipSwitchTest
{
    [Theory]
    [InlineData("Yes", true)]
    [InlineData("No", false)]
    public void AttackIsOverlay_IsTheTypesOwnTag(string written, bool overlay)
    {
        Assert.Equal(overlay, Switches([Tag("Attack_Animation_Is_Overlay", written)])!.AttackIsOverlay);
    }

    [Fact]
    public void ATypeThatWritesNothing_TakesTheGamesDefaults()
    {
        var switches = Switches([])!;

        Assert.False(switches.AttackIsOverlay);
        Assert.Equal(0.5f, switches.ToMoveSeconds);
        Assert.Equal(0.5f, switches.ToMoveCrouchedSeconds);
        Assert.Equal(0.5f, switches.ToIdleSeconds);
        Assert.Equal(0.75f, switches.ToIdleCrouchedSeconds);
        Assert.Equal(0f, switches.TurnSeconds);
        Assert.Equal(0.25f, switches.FlinchSeconds);
        Assert.Equal(0f, switches.CinematicSeconds);
    }

    [Fact]
    public void TheTimesComeFromGameConstants()
    {
        var switches = Switches([],
            Tag("MoveBlendTime", "0.4"), Tag("IdleWalkBlendTime", "0.6"), Tag("CrouchIdleWalkBlendTime", "0.7"),
            Tag("TeamMoveBlendTime", "0.2"), Tag("InfantryTurnBlendTime", "0.3"))!;

        Assert.Equal(0.4f, switches.ToMoveSeconds);
        Assert.Equal(0.6f, switches.ToIdleSeconds);
        Assert.Equal(0.7f, switches.ToIdleCrouchedSeconds);
        // The team's and the infantry turn's are another kind of unit's.
        Assert.Equal(0f, switches.TurnSeconds);
    }

    [Fact]
    public void AnInfantryTeamMember_MovesAndTurnsByItsOwnTimes()
    {
        var switches = Switches([Tag("LandBehavior", "Land_Team_Infantry_Locomotor, SELECTABLE")],
            Tag("MoveBlendTime", "0.4"), Tag("TeamMoveBlendTime", "0.2"), Tag("TeamCrouchMoveBlendTime", "0.45"),
            Tag("InfantryTurnBlendTime", "0.3"))!;

        Assert.Equal(0.2f, switches.ToMoveSeconds);
        Assert.Equal(0.45f, switches.ToMoveCrouchedSeconds);
        Assert.Equal(0.3f, switches.TurnSeconds);
    }

    [Fact]
    public void AnInfantryTeamMember_HasItsOwnDefaults()
    {
        var switches = Switches([Tag("LandBehavior", "LAND_TEAM_INFANTRY_LOCOMOTOR")])!;

        Assert.Equal(0.1f, switches.ToMoveSeconds);
        Assert.Equal(0.5f, switches.ToMoveCrouchedSeconds);
        Assert.Equal(0.25f, switches.TurnSeconds);
    }

    [Fact]
    public void AWalkTransition_StartsTheMoveWithoutABlend()
    {
        var switches = Switches([Tag("Walk_Transition", "Yes")], Tag("MoveBlendTime", "0.4"))!;

        Assert.Equal(0f, switches.ToMoveSeconds);
        Assert.Equal(0f, switches.ToMoveCrouchedSeconds);
        Assert.Equal(0.5f, switches.ToIdleSeconds);
    }

    [Fact]
    public void FlinchAndCinematic_AreTheTypesOwnTags()
    {
        var switches = Switches(
            [Tag("Max_Flinch_Blend_Seconds", "0.1"), Tag("Cinematic_Anim_Blend_Seconds", "1.0")])!;

        Assert.Equal(0.1f, switches.FlinchSeconds);
        Assert.Equal(1f, switches.CinematicSeconds);
    }

    [Fact]
    public void ABareModel_SaysNothingOfTheGamesSwitches()
    {
        Assert.Null(Builder([]).BuildForModel("hull.alo").ClipSwitches);
    }

    private static PreviewClipSwitches? Switches(VariantTag[] unit, params VariantTag[] constants)
    {
        return Builder(unit, constants).BuildForObject("Ship").ClipSwitches;
    }

    private static PreviewSceneBuilder Builder(VariantTag[] unit, params VariantTag[] constants)
    {
        var ship = new GameSymbol("Ship", GameSymbolKind.XmlObject, "GameObjectType",
            new FileOrigin("file:///ship.xml", 0, 0), null);
        var index = GameIndex.Empty with
        {
            WorkspaceDefinitions = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
                .WithComparers(StringComparer.OrdinalIgnoreCase)
                .Add("Ship", [ship])
        };

        return new PreviewSceneBuilder(new FakeGameIndexService(index), new SchemaProviderBuilder().Build(),
            new FakeVariantTagSource()
                .With("Ship", [Tag("Land_Model_Name", "hull.alo"), .. unit])
                .With("GameConstants", constants),
            new FakeAssets("hull.alo"), ResxMessageCatalog.Server("en"));
    }

    private static VariantTag Tag(string name, string value)
    {
        return new VariantTag(name, value, $"<{name}>{value}</{name}>", 0);
    }
}
