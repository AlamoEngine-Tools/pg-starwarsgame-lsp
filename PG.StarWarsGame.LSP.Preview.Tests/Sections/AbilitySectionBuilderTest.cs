// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Preview.Abilities;
using PG.StarWarsGame.LSP.Preview.Sections;
using PG.StarWarsGame.LSP.Preview;
using PG.StarWarsGame.LSP.Xml.Validation;

namespace PG.StarWarsGame.LSP.Preview.Tests.Sections;

/// <summary>
///     The ability section on its own (#314): rows out of <c>Unit_Abilities_Data</c> with their
///     timing, modifiers, deploy clips and the particle proxies bound to them.
/// </summary>
public sealed class AbilitySectionBuilderTest
{
    private const string TwoAbilities = """
                                        <Unit_Abilities_Data>
                                            <Unit_Ability>
                                                <Type>DEPLOY</Type>
                                                <Recharge_Seconds>45</Recharge_Seconds>
                                                <Expiration_Seconds>10</Expiration_Seconds>
                                                <Mod_Multiplier>SHIELD_REGEN, 2.5</Mod_Multiplier>
                                                <Mod_Multiplier>SPEED, x</Mod_Multiplier>
                                            </Unit_Ability>
                                            <Unit_Ability>
                                                <Type>TURBO</Type>
                                                <Owner_Attachment_Bone>B_Engine</Owner_Attachment_Bone>
                                            </Unit_Ability>
                                        </Unit_Abilities_Data>
                                        """;

    private static EffectiveObject Unit(string fragment)
    {
        var tagSource = new FakeVariantTagSource().With("Unit",
            new VariantTag("Unit_Abilities_Data", string.Empty, fragment, 0));
        var index = GameIndex.Empty with
        {
            WorkspaceDefinitions = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("Unit",
            [
                new GameSymbol("Unit", GameSymbolKind.XmlObject, "GameObjectType",
                    new FileOrigin("file:///unit.xml", 0, 0), null, null)
            ])
        };
        return new EffectiveObjectResolver(index, new SchemaProviderBuilder().Build(), tagSource).Resolve("Unit");
    }

    private static PreviewParticle Particle(string bone)
    {
        return new PreviewParticle(bone, "Effect.alo", "hull", bone, 0, PreviewParticleGate.Always, null, true);
    }

    [Fact]
    public void Abilities_ReadEveryRow_WithTimingModifiersAndDeployClips()
    {
        var problems = new List<PreviewProblem>();

        var abilities = new AbilitySectionBuilder(TestCatalogues.English).Abilities(Unit(TwoAbilities), [],
            ["unit_idle_00", "unit_deploy_00", "unit_undeploy_00"], problems);

        Assert.Equal(["DEPLOY", "TURBO"], abilities.Select(a => a.Type));
        var deploy = abilities[0];
        Assert.Equal(45f, deploy.RechargeSeconds);
        Assert.Equal(10f, deploy.ExpirationSeconds);
        Assert.Equal([new PreviewAbilityModifier("SHIELD_REGEN", 2.5f)], deploy.Modifiers);
        Assert.Equal("unit_deploy_00", deploy.DeployClip);
        Assert.Equal("unit_undeploy_00", deploy.UndeployClip);
        Assert.Equal("B_Engine", abilities[1].OwnerAttachmentBone);
        Assert.Empty(problems);
    }

    private const string FourAbilities = """
                                         <Unit_Abilities_Data>
                                             <Unit_Ability>
                                                 <Type>TURBO</Type>
                                             </Unit_Ability>
                                             <Unit_Ability>
                                                 <Type>SPOILER_LOCK</Type>
                                             </Unit_Ability>
                                             <Unit_Ability>
                                                 <Type>DEPLOY_TROOPERS</Type>
                                                 <Spawned_Object_Type>Trooper_Company</Spawned_Object_Type>
                                                 <Owner_Attachment_Bone>B_Trooper_00, B_Trooper_01</Owner_Attachment_Bone>
                                             </Unit_Ability>
                                             <Unit_Ability>
                                                 <Type>SELF_DESTRUCT</Type>
                                                 <Particle_Effect>Overheat</Particle_Effect>
                                             </Unit_Ability>
                                         </Unit_Abilities_Data>
                                         """;

    /// <summary>
    ///     A model's deploy clips are not every ability's. Measured in the game: the S-foil lock and the
    ///     deploy ability play them, a troop deployment plays them around its own three, and no other
    ///     ability plays a clip of the model's deployment at all.
    /// </summary>
    [Fact]
    public void Abilities_GiveEachAbilityTheClipsItPlays_AndNoOtherTheModelsDeployClips()
    {
        var abilities = new AbilitySectionBuilder(TestCatalogues.English).Abilities(Unit(FourAbilities), [],
        [
            "unit_idle_00", "unit_deploy_00", "unit_deployed_die_00", "unit_rope_drop_00", "unit_rope_lift_00",
            "unit_troopdrop_00", "unit_undeploy_00"
        ], []);

        var turbo = abilities[0];
        Assert.Null(turbo.DeployClip);
        Assert.Null(turbo.UndeployClip);
        Assert.Empty(turbo.SequenceClips);

        var lockFoils = abilities[1];
        Assert.Equal("unit_deploy_00", lockFoils.DeployClip);
        Assert.Equal("unit_undeploy_00", lockFoils.UndeployClip);
        Assert.Empty(lockFoils.SequenceClips);

        var troopers = abilities[2];
        Assert.Null(troopers.DeployClip);
        Assert.Null(troopers.UndeployClip);
        Assert.Equal(
            ["unit_deploy_00", "unit_rope_drop_00", "unit_troopdrop_00", "unit_rope_lift_00", "unit_undeploy_00"],
            troopers.SequenceClips);

        var selfDestruct = abilities[3];
        Assert.Null(selfDestruct.DeployClip);
        Assert.Empty(selfDestruct.SequenceClips);
    }

    /// <summary>
    ///     A self-destruct plays the model's own self-destruct clip while it counts down. Measured in the
    ///     game: the first take of that type, for a self-destruct with a time to count, and for no other
    ///     ability.
    /// </summary>
    [Fact]
    public void Abilities_GiveASelfDestructThatCountsDownTheModelsSelfDestructClip()
    {
        const string counting = """
                                <Unit_Abilities_Data>
                                    <Unit_Ability>
                                        <Type>SELF_DESTRUCT</Type>
                                        <Expiration_Seconds>2</Expiration_Seconds>
                                    </Unit_Ability>
                                    <Unit_Ability>
                                        <Type>SELF_DESTRUCT</Type>
                                    </Unit_Ability>
                                    <Unit_Ability>
                                        <Type>TURBO</Type>
                                        <Expiration_Seconds>2</Expiration_Seconds>
                                    </Unit_Ability>
                                </Unit_Abilities_Data>
                                """;

        var abilities = new AbilitySectionBuilder(TestCatalogues.English).Abilities(Unit(counting), [],
            ["unit_idle_00", "unit_self_destruct_01", "unit_self_destruct_00", "unit_deploy_00"], []);

        Assert.Equal("unit_self_destruct_00", abilities[0].CountdownClip);
        Assert.Null(abilities[1].CountdownClip);
        Assert.Null(abilities[2].CountdownClip);

        // A model without the clip: the countdown runs without one.
        Assert.Null(new AbilitySectionBuilder(TestCatalogues.English)
            .Abilities(Unit(counting), [], ["unit_idle_00"], [])[0].CountdownClip);
    }

    /// <summary>
    ///     A self-destruct ends with a blast. Measured in the game: when the countdown is over, the
    ///     ability's spawned object is created where the unit is, and the unit is killed after it. The
    ///     row carries the particle that object goes off with, for a self-destruct with a time to count
    ///     and for no other ability.
    /// </summary>
    [Fact]
    public void Abilities_GiveASelfDestructTheParticleItsSpawnedObjectGoesOffWith()
    {
        const string blasting = """
                                <Unit_Abilities_Data>
                                    <Unit_Ability>
                                        <Type>SELF_DESTRUCT</Type>
                                        <Expiration_Seconds>2</Expiration_Seconds>
                                        <Spawned_Object_Type> Blast_Projectile </Spawned_Object_Type>
                                    </Unit_Ability>
                                    <Unit_Ability>
                                        <Type>SELF_DESTRUCT</Type>
                                        <Spawned_Object_Type>Blast_Projectile</Spawned_Object_Type>
                                    </Unit_Ability>
                                    <Unit_Ability>
                                        <Type>DEPLOY_TROOPERS</Type>
                                        <Expiration_Seconds>2</Expiration_Seconds>
                                        <Spawned_Object_Type>Blast_Projectile</Spawned_Object_Type>
                                    </Unit_Ability>
                                    <Unit_Ability>
                                        <Type>SELF_DESTRUCT</Type>
                                        <Expiration_Seconds>2</Expiration_Seconds>
                                    </Unit_Ability>
                                </Unit_Abilities_Data>
                                """;
        var spawn = new AbilitySpawnSource(_ => 0, _ => false,
            type => type == "Blast_Projectile" ? "Big_Explosion" : null);

        var abilities = new AbilitySectionBuilder(TestCatalogues.English)
            .Abilities(Unit(blasting), [], [], [], spawn: spawn);

        Assert.Equal("Big_Explosion", abilities[0].BlastEffect);
        // Without a time to count the self-destruct does nothing, and a troop deployment's spawned
        // object is its company.
        Assert.Null(abilities[1].BlastEffect);
        Assert.Null(abilities[2].BlastEffect);
        // No spawned object named, and nothing to ask about one.
        Assert.Null(abilities[3].BlastEffect);
        Assert.Null(new AbilitySectionBuilder(TestCatalogues.English)
            .Abilities(Unit(blasting), [], [], [])[0].BlastEffect);
    }

    /// <summary>A troop deployment plays the clips its model brings, in the game's order, and skips the others.</summary>
    [Fact]
    public void Abilities_PlayOnlyTheTroopDeploymentClipsTheModelBrings()
    {
        var abilities = new AbilitySectionBuilder(TestCatalogues.English).Abilities(Unit(FourAbilities), [],
            ["unit_troopdrop_01", "unit_troopdrop_00", "unit_rope_lift_00", "unit_deploy"], []);

        // The first take of a type, and no clip the game's own file names do not build: one without a take.
        Assert.Equal(["unit_troopdrop_00", "unit_rope_lift_00"], abilities[2].SequenceClips);
        Assert.Null(abilities[1].DeployClip);
    }

    /// <summary>
    ///     A troop deployment drops until every unit of the spawned company is out: one trooper for each
    ///     listed bone the carrier's model has, each drop. Measured in the game. The carrier plays its
    ///     troop drop clip once for each drop.
    /// </summary>
    [Theory]
    [InlineData(9, "B_Trooper_00,B_Trooper_01", 5)]
    [InlineData(4, "B_Trooper_00,B_Trooper_01", 2)]
    [InlineData(1, "B_Trooper_00,B_Trooper_01", 1)]
    // The model lacks one of the two listed bones: one trooper a drop.
    [InlineData(9, "b_trooper_01", 9)]
    // A spawned type with no units, and a model with none of the listed bones: one drop, as before.
    [InlineData(0, "B_Trooper_00,B_Trooper_01", 1)]
    [InlineData(9, "", 1)]
    public void Abilities_RepeatTheTroopDropUntilTheCompanyIsOut(int units, string modelBones, int drops)
    {
        var bones = modelBones.Split(',', StringSplitOptions.RemoveEmptyEntries);
        var spawn = new AbilitySpawnSource(
            type => type == "Trooper_Company" ? units : 0,
            bone => bones.Contains(bone, StringComparer.OrdinalIgnoreCase),
            _ => null);

        var abilities = new AbilitySectionBuilder(TestCatalogues.English).Abilities(Unit(FourAbilities), [],
            ["unit_deploy_00", "unit_rope_drop_00", "unit_troopdrop_00", "unit_rope_lift_00", "unit_undeploy_00"],
            [], spawn: spawn);

        string[] expected =
        [
            "unit_deploy_00", "unit_rope_drop_00", .. Enumerable.Repeat("unit_troopdrop_00", drops),
            "unit_rope_lift_00", "unit_undeploy_00"
        ];
        Assert.Equal(expected, abilities[2].SequenceClips);
    }

    /// <summary>The prefix table binds <c>PTE_</c> to TURBO; a <c>PRS_</c> proxy on a unit with no MISSILE_SHIELD is reported.</summary>
    [Fact]
    public void Abilities_BindTheParticlesWhosePrefixNamesThem_AndNoticeTheOrphans()
    {
        var problems = new List<PreviewProblem>();

        var abilities = new AbilitySectionBuilder(TestCatalogues.English).Abilities(Unit(TwoAbilities),
            [Particle("PTE_Engine_00"), Particle("PTE_Engine_01"), Particle("PRS_Shield"), Particle("p_smoke")], [],
            problems);

        Assert.Empty(abilities[0].ProxyNames);
        Assert.Equal(["PTE_Engine_00", "PTE_Engine_01"], abilities[1].ProxyNames);
        var problem = Assert.Single(problems);
        Assert.Equal(DiagnosticIds.PreviewUnboundAbilityEffect, problem.DiagnosticId);
        Assert.Contains("PRS_Shield", problem.Message);
    }

    [Fact]
    public void Abilities_AreEmpty_WhenTheUnitDeclaresNone()
    {
        Assert.Empty(new AbilitySectionBuilder(TestCatalogues.English)
            .Abilities(Unit("<Unit_Abilities_Data/>"), [], [], []));
    }
}
