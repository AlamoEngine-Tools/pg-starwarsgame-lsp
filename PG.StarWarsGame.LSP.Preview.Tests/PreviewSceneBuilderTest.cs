// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Preview;

namespace PG.StarWarsGame.LSP.Preview.Tests;

/// <summary>
///     Assembling a unit from its XML: hull, mounted hardpoints, damage wiring and faction colours.
/// </summary>
/// <remarks>
///     Modelled on <c>Generic_Star_Destroyer</c>, which is the reference case for the whole feature -
///     10 hardpoints, 8 of them with a <c>Model_To_Attach</c>, each naming an <c>HP_*_EmitDamage</c>
///     bone that the hull's damage proxies are attached to.
/// </remarks>
public sealed class PreviewSceneBuilderTest
{
    [Fact]
    public void BuildForObject_CarriesTheSubjectsAffiliation()
    {
        // Which faction's fallback colour applies when no team tint does. 772 shipped objects
        // declare one; nothing read it.
        var index = Index([Sym("Xwing", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Xwing",
            Tag("Space_Model_Name", "hull.alo"), Tag("Affiliation", "Rebel"));

        Assert.Equal("Rebel", Builder(index, tags, "hull.alo").BuildForObject("Xwing").Affiliation);
    }

    /// <summary>
    ///     Measured in the game: a type whose <c>Passive_Missile_Shield_Radius</c> is above 0 shows
    ///     its <c>prs</c> effects once it is created. The client decides that; the scene carries the
    ///     number, null where the type declares none.
    /// </summary>
    [Fact]
    public void BuildForObject_CarriesThePassiveMissileShieldRadius()
    {
        var index = Index([Sym("Field", "GameObjectType"), Sym("Ship", "GameObjectType")]);
        var tags = new FakeVariantTagSource()
            .With("Field", Tag("Space_Model_Name", "hull.alo"), Tag("Passive_Missile_Shield_Radius", "300.0"))
            .With("Ship", Tag("Space_Model_Name", "hull.alo"));

        Assert.Equal(300f, Builder(index, tags, "hull.alo").BuildForObject("Field").PassiveMissileShieldRadius);
        Assert.Null(Builder(index, tags, "hull.alo").BuildForObject("Ship").PassiveMissileShieldRadius);
    }

    /// <summary>
    ///     Measured in the game: an object with the <c>ION_STUN_EFFECT</c> behaviour hides its
    ///     <c>pi</c> effects when it is created and shows them only while it is ion stunned, and the
    ///     space locomotor hides the engine effects while the engines are offline. The client
    ///     decides both; the scene carries the behaviours the type lists, out of all three lists,
    ///     upper-cased and each once.
    /// </summary>
    [Fact]
    public void BuildForObject_CarriesTheBehavioursTheTypeLists()
    {
        var index = Index([
            Sym("Cruiser", "GameObjectType"), Sym("Walker", "GameObjectType"), Sym("Prop", "GameObjectType")
        ]);
        var tags = new FakeVariantTagSource()
            .With("Cruiser", Tag("Space_Model_Name", "hull.alo"),
                Tag("Behavior", "SELECTABLE"),
                Tag("SpaceBehavior", "SIMPLE_SPACE_LOCOMOTOR, Ion_Stun_Effect , selectable"))
            .With("Walker", Tag("Space_Model_Name", "hull.alo"),
                Tag("LandBehavior", "WALK_LOCOMOTOR, ION_STUN_EFFECT"))
            .With("Prop", Tag("Space_Model_Name", "hull.alo"));

        Assert.Equal(["SELECTABLE", "SIMPLE_SPACE_LOCOMOTOR", "ION_STUN_EFFECT"],
            Builder(index, tags, "hull.alo").BuildForObject("Cruiser").Behaviors);
        Assert.Equal(["WALK_LOCOMOTOR", "ION_STUN_EFFECT"],
            Builder(index, tags, "hull.alo").BuildForObject("Walker").Behaviors);
        Assert.Empty(Builder(index, tags, "hull.alo").BuildForObject("Prop").Behaviors);
    }

    /// <summary>
    ///     Measured in the game: a ship's engine effects are as bright as it is fast against its
    ///     <c>Max_Speed</c>, and dark for a type whose <c>Max_Speed</c> is not above 0. The client
    ///     decides that; the scene carries the number, null where the type writes none.
    /// </summary>
    [Fact]
    public void BuildForObject_CarriesTheMaxSpeed()
    {
        var index = Index([Sym("Cruiser", "GameObjectType"), Sym("Prop", "GameObjectType")]);
        var tags = new FakeVariantTagSource()
            .With("Cruiser", Tag("Space_Model_Name", "hull.alo"), Tag("Max_Speed", "1.5"))
            .With("Prop", Tag("Space_Model_Name", "hull.alo"));

        Assert.Equal(1.5f, Builder(index, tags, "hull.alo").BuildForObject("Cruiser").MaxSpeed);
        Assert.Null(Builder(index, tags, "hull.alo").BuildForObject("Prop").MaxSpeed);
    }

    /// <summary>
    ///     Measured in the game: a hit that takes the hull to or below 75 % or 50 % adds the type's
    ///     <c>Damaged_Smoke_Asset_Name</c> on the root bone. The client decides when; the scene carries
    ///     the asset, null where the type names none (#451).
    /// </summary>
    [Fact]
    public void BuildForObject_CarriesTheDamagedSmokeAsset()
    {
        var index = Index([Sym("Speeder", "GameObjectType"), Sym("Ship", "GameObjectType")]);
        var tags = new FakeVariantTagSource()
            .With("Speeder", Tag("Space_Model_Name", "hull.alo"),
                Tag("Damaged_Smoke_Asset_Name", " P_Smoke_Small02.alo "))
            .With("Ship", Tag("Space_Model_Name", "hull.alo"));

        Assert.Equal("P_Smoke_Small02.alo",
            Builder(index, tags, "hull.alo").BuildForObject("Speeder").DamagedSmokeAsset);
        Assert.Null(Builder(index, tags, "hull.alo").BuildForObject("Ship").DamagedSmokeAsset);
    }

    /// <summary>
    ///     A cloak fades and tints its unit towards its type's colour over its transition time - read
    ///     off the <c>Stealth_Ability</c> and <c>Force_Cloak_Ability</c> in the type's
    ///     <c>Abilities</c> list, as FoC writes them.
    /// </summary>
    [Fact]
    public void BuildForObject_CarriesHowItsCloaksLook()
    {
        var index = Index([Sym("Twilek", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Twilek",
            Tag("Land_Model_Name", "hull.alo"),
            Tag("Abilities",
                "<Stealth_Ability Name=\"Stealth_Twilek\"><Stealth_Color>255, 64, 64, 120</Stealth_Color>" +
                "<Stealth_Transition_Time>.6</Stealth_Transition_Time></Stealth_Ability>" +
                "<Force_Cloak_Ability Name=\"Cloak\"><Force_Cloak_Color>255, 255, 255, 255</Force_Cloak_Color>" +
                "<Force_Cloak_Transition_In_Secs>.4</Force_Cloak_Transition_In_Secs></Force_Cloak_Ability>"));

        var scene = Builder(index, tags, "hull.alo").BuildForObject("Twilek");

        Assert.Equal(new PreviewRgba(255, 64, 64, 120), scene.Stealth?.Color);
        Assert.Equal(0.6f, scene.Stealth?.TransitionSeconds);
        Assert.Equal(new PreviewRgba(255, 255, 255, 255), scene.ForceCloak?.Color);
        Assert.Equal(0.4f, scene.ForceCloak?.TransitionSeconds);
    }

    /// <summary>A type with no cloak block says nothing, and one that writes no tags says that.</summary>
    [Fact]
    public void BuildForObject_SaysNothingOfACloakTheTypeDoesNotDescribe()
    {
        var index = Index([Sym("Plain", "GameObjectType"), Sym("Bare", "GameObjectType")]);
        var tags = new FakeVariantTagSource()
            .With("Plain", Tag("Land_Model_Name", "hull.alo"))
            .With("Bare", Tag("Land_Model_Name", "hull.alo"),
                Tag("Abilities",
                    "<Stealth_Ability Name=\"S\"><Activation_Style>User_Input</Activation_Style></Stealth_Ability>"));

        Assert.Null(Builder(index, tags, "hull.alo").BuildForObject("Plain").Stealth);

        var bare = Builder(index, tags, "hull.alo").BuildForObject("Bare").Stealth;
        Assert.NotNull(bare);
        Assert.Null(bare.Color);
        Assert.Null(bare.TransitionSeconds);
    }

    /// <summary>
    ///     How long the blast ability builds up before its weapon is charged: the <c>Charge_Up_Seconds</c> of
    ///     the type's <c>Blast_Ability</c> block. Measured in the game, a time not above 0 counts as 1.
    /// </summary>
    [Theory]
    [InlineData("<Charge_Up_Seconds>5</Charge_Up_Seconds>", 5f)]
    [InlineData("<Charge_Up_Seconds>0</Charge_Up_Seconds>", 1f)]
    [InlineData("<Charge_Up_Seconds>-2</Charge_Up_Seconds>", 1f)]
    [InlineData("<Damage_Multiplier>5</Damage_Multiplier>", 1f)]
    public void BuildForObject_CarriesHowLongItsBlastBuildsUp(string written, float seconds)
    {
        var index = Index([Sym("Krayt", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Krayt",
            Tag("Space_Model_Name", "hull.alo"),
            Tag("Unit_Abilities_Data",
                "<Unit_Ability><Type>BLAST</Type></Unit_Ability><Unit_Ability><Type>STEALTH</Type></Unit_Ability>"),
            Tag("Abilities", $"<Blast_Ability Name=\"B\">{written}</Blast_Ability>"));

        var abilities = Builder(index, tags, "hull.alo").BuildForObject("Krayt").Abilities;

        Assert.Equal(seconds, abilities.Single(a => a.Type == "BLAST").ChargeUpSeconds);
        Assert.Null(abilities.Single(a => a.Type == "STEALTH").ChargeUpSeconds);
    }

    [Fact]
    public void BuildForObject_SaysNothingOfABlastTheTypeDoesNotDescribe()
    {
        var index = Index([Sym("Krayt", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Krayt",
            Tag("Space_Model_Name", "hull.alo"),
            Tag("Unit_Abilities_Data", "<Unit_Ability><Type>BLAST</Type></Unit_Ability>"));

        Assert.Null(Assert.Single(Builder(index, tags, "hull.alo").BuildForObject("Krayt").Abilities).ChargeUpSeconds);
    }

    [Fact]
    public void BuildForObject_TakesTheFirstOfSeveralAffiliations()
    {
        // 29 of the 775 name more than one - `Neutral, Rebel, Empire` on the capturable structures.
        // The first is the primary; a unit cannot wear two fallback colours at once.
        var index = Index([Sym("Pad", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Pad",
            Tag("Space_Model_Name", "hull.alo"), Tag("Affiliation", " Neutral, Rebel, Empire "));

        Assert.Equal("Neutral", Builder(index, tags, "hull.alo").BuildForObject("Pad").Affiliation);
    }

    [Fact]
    public void BuildForObject_LeavesTheAffiliationNullWhenTheObjectDeclaresNone()
    {
        var index = Index([Sym("Ship", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Ship", Tag("Space_Model_Name", "hull.alo"));

        Assert.Null(Builder(index, tags, "hull.alo").BuildForObject("Ship").Affiliation);
    }

    [Fact]
    public void BuildForObject_CarriesTheSubjectsOwnNoColorizationColour()
    {
        // The colour a unit wears when NO faction colour applies - which the user's word is the
        // usual case, since faction colour is a skirmish thing. 25 shipped objects declare one and
        // it is object-specific: a TIE is 75,75,75 whoever owns it, an indigenous Bantha is
        // 128,101,79, and ten of the 25 write pure white, which is the identity for the
        // `Colorization` multiply - "leave my texture alone".
        var index = Index([Sym("TIE_Fighter", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("TIE_Fighter",
            Tag("Space_Model_Name", "hull.alo"),
            Tag("No_Colorization_Color", "75, 75, 75, 255"));

        var scene = Builder(index, tags, "hull.alo").BuildForObject("TIE_Fighter");

        Assert.Equal(new PreviewRgba(75, 75, 75, 255), scene.NoColorizationColor);
    }

    [Fact]
    public void BuildForObject_LeavesTheNoColorizationColourNullWhenTheObjectDeclaresNone()
    {
        // Absent is NOT white: the client falls back on its own, and inventing a colour here would
        // stop it telling "declared untinted" from "said nothing".
        var index = Index([Sym("Ship", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Ship", Tag("Space_Model_Name", "hull.alo"));

        Assert.Null(Builder(index, tags, "hull.alo").BuildForObject("Ship").NoColorizationColor);
    }

    [Fact]
    public void BuildForObject_CarriesTheSubjectsIconName()
    {
        // The large command-bar icon has no tag of its own: the engine looks up `big_` + Icon_Name,
        // so a capture can only be named for it if the scene says what Icon_Name is. Verbatim,
        // extension included - that is the string the engine formats.
        var index = Index([Sym("Luke", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Luke",
            Tag("Land_Model_Name", "hull.alo"), Tag("Icon_Name", " I_BUTTON_LUKE.TGA "));

        Assert.Equal("I_BUTTON_LUKE.TGA", Builder(index, tags, "hull.alo").BuildForObject("Luke").IconName);
    }

    [Fact]
    public void BuildForObject_LeavesTheIconNameNullWhenTheObjectDeclaresNone()
    {
        var index = Index([Sym("Ship", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Ship", Tag("Space_Model_Name", "hull.alo"));

        Assert.Null(Builder(index, tags, "hull.alo").BuildForObject("Ship").IconName);
    }

    [Fact]
    public void BuildForObject_ReadsARepeatedTagsLaterValue_TheWriteTheGameKeeps()
    {
        // Every tag the scene reads goes through EffectiveObject's accessors, so the preview shows
        // the occurrence the game keeps and the diagnostics report - the last - trimmed, and a
        // number read as the game reads it, suffix and all.
        var index = Index([Sym("Ship", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Ship",
            Tag("Space_Model_Name", "hull.alo"),
            Tag("Scale_Factor", "1.0"), Tag("Scale_Factor", " 2.5f "),
            Tag("Icon_Name", "I_FIRST.TGA"), Tag("Icon_Name", " I_LATER.TGA "));

        var scene = Builder(index, tags, "hull.alo").BuildForObject("Ship");

        Assert.Equal(2.5f, scene.ScaleFactor);
        Assert.Equal("I_LATER.TGA", scene.IconName);
    }

    [Fact]
    public void BuildForObject_ReadsAnEmptyElementAsNoValue()
    {
        // An empty element writes nothing, so the scene carries no icon name rather than a blank one.
        var index = Index([Sym("Ship", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Ship",
            Tag("Space_Model_Name", "hull.alo"), Tag("Icon_Name", "   "));

        Assert.Null(Builder(index, tags, "hull.alo").BuildForObject("Ship").IconName);
    }

    [Fact]
    public void BuildForObject_ReadsTheIndexSnapshotOnce()
    {
        // The index is replaced wholesale on every re-index. A build that goes back to the service
        // for it would mix two snapshots into one scene: here the hull's bones are catalogued in the
        // snapshot the build starts from and gone from the one a re-index would leave behind, so a
        // second read turns a mounted turret into a "bone missing" warning.
        var (index, tags) = Destroyer();
        var service = new FakeGameIndexService(index, GameIndex.Empty);
        var builder = new PreviewSceneBuilder(service, new SchemaProviderBuilder().Build(), tags,
            new FakeAssets("EV_StarDestroyer.ALO", "EV_StarDestroyer_HP00_L-F.alo"), ResxMessageCatalog.Server("en"));

        var scene = builder.BuildForObject("Generic_Star_Destroyer");

        Assert.Equal(1, service.CurrentReads);
        Assert.DoesNotContain(scene.Problems, p => p.DiagnosticId == DiagnosticIds.PreviewHardpointBoneMissing);
        Assert.Single(scene.Parts, p => p.Origin == PreviewPartOrigin.Hardpoint);
    }

    [Fact]
    public void BuildForModel_ReadsTheIndexSnapshotOnce()
    {
        // A bare model's scene still carries the faction palette and the model's clips, two reads
        // of the index that used to be taken separately.
        var index = Index([Sym("Rebel", "Faction")], new Dictionary<string, string[]> { ["hull.alo"] = ["Root"] });
        var tags = new FakeVariantTagSource().With("Rebel", Tag("Color", "255, 0, 0, 255"));
        var service = new FakeGameIndexService(index, GameIndex.Empty);
        var builder = new PreviewSceneBuilder(service, new SchemaProviderBuilder().Build(), tags,
            new FakeAssets("hull.alo"), ResxMessageCatalog.Server("en"));

        var scene = builder.BuildForModel("hull.alo");

        Assert.Equal(1, service.CurrentReads);
        Assert.Single(scene.Factions, f => f.Name == "Rebel");
    }

    private static GameSymbol Sym(string id, string typeName, string? variantBaseId = null)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, typeName,
            new FileOrigin($"file:///{id}.xml", 0, 0), null, variantBaseId);
    }

    private static GameSymbol SymAt(string id, string typeName, string file, int line)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, typeName,
            new FileOrigin($"file:///{file}", line, 0), null);
    }

    private static VariantTag Tag(string name, string value)
    {
        return new VariantTag(name, value, $"<{name}>{value}</{name}>", 0);
    }

    private static PreviewSceneBuilder Builder(
        GameIndex index, FakeVariantTagSource tags, params string[] resolvableAssets)
    {
        return Builder(index, tags, new FakeAssets(resolvableAssets));
    }

    private static PreviewSceneBuilder Builder(
        GameIndex index, FakeVariantTagSource tags, FakeAssets assets)
    {
        assets.Listing = index.AssetFiles;
        return new PreviewSceneBuilder(new FakeGameIndexService(index), new SchemaProviderBuilder().Build(),
            tags, assets, ResxMessageCatalog.Server("en"));
    }

    private static GameIndex Index(
        IEnumerable<GameSymbol> symbols,
        IReadOnlyDictionary<string, string[]>? modelBones = null)
    {
        var index = GameIndex.Empty with
        {
            WorkspaceDefinitions = symbols.ToImmutableDictionary(
                s => s.Id, s => ImmutableArray.Create(s), StringComparer.OrdinalIgnoreCase)
        };

        if (modelBones is null)
            return index;

        return index with
        {
            ModelBones = modelBones.ToImmutableDictionary(
                kv => ModelBoneKey.From(kv.Key), kv => kv.Value.ToImmutableArray(),
                StringComparer.OrdinalIgnoreCase)
        };
    }

    /// <summary>A destroyer with one turret hardpoint, wired the way the shipped data wires them.</summary>
    private static (GameIndex Index, FakeVariantTagSource Tags) Destroyer()
    {
        var index = Index(
            [Sym("Generic_Star_Destroyer", "GameObjectType"), Sym("HP_SD_Weapon_FL", "HardPoint")],
            new Dictionary<string, string[]>
            {
                ["EV_StarDestroyer.ALO"] = ["HP_F-L_Bone", "HP_F-L_EmitDamage", "HP_F-L_Blast"]
            });

        var tags = new FakeVariantTagSource()
            .With("Generic_Star_Destroyer",
                Tag("Space_Model_Name", "EV_StarDestroyer.ALO"),
                Tag("HardPoints", "HP_SD_Weapon_FL"))
            .With("HP_SD_Weapon_FL",
                Tag("Type", "HARD_POINT_WEAPON_LASER"),
                Tag("Is_Destroyable", "Yes"),
                Tag("Health", "325.0"),
                Tag("Model_To_Attach", "EV_StarDestroyer_HP00_L-F.alo"),
                Tag("Attachment_Bone", "HP_F-L_Bone"),
                Tag("Damage_Particles", "HP_F-L_EmitDamage"),
                Tag("Damage_Decal", "HP_F-L_Blast"),
                Tag("Death_Explosion_Particles", "Large_Explosion_Space_Empire"),
                Tag("Fire_Bone_A", "FP_F-L_00"),
                Tag("Fire_Bone_B", "FP_F-L_01"),
                Tag("Fire_Cone_Width", "160"),
                Tag("Fire_Cone_Height", "130.0"),
                Tag("Fire_Range_Distance", "2000.0"));

        return (index, tags);
    }

    // ── assembly ──────────────────────────────────────────────────────────────

    [Fact]
    public void BuildForObject_MountsTheHardpointModelOnItsAttachmentBone()
    {
        var (index, tags) = Destroyer();
        var scene = Builder(index, tags,
            "EV_StarDestroyer.ALO", "EV_StarDestroyer_HP00_L-F.alo").BuildForObject("Generic_Star_Destroyer");

        var hull = Assert.Single(scene.Parts, p => p.Origin == PreviewPartOrigin.Hull);
        var turret = Assert.Single(scene.Parts, p => p.Origin == PreviewPartOrigin.Hardpoint);

        Assert.Equal("EV_StarDestroyer.ALO", hull.ModelRef);
        Assert.Null(hull.AttachToPartId);

        Assert.Equal("EV_StarDestroyer_HP00_L-F.alo", turret.ModelRef);
        Assert.Equal("hull", turret.AttachToPartId);
        Assert.Equal("HP_F-L_Bone", turret.AttachBone);
        Assert.Equal("HP_SD_Weapon_FL", turret.HardpointId);
        Assert.True(turret.Resolved);
    }

    [Fact]
    public void BuildForObject_InheritsHardpointsThroughAVariant()
    {
        // A Variant_Of_Existing_Type unit mounts whatever its base mounts. Reading the raw node
        // instead of the effective object would assemble every variant as a bare hull.
        var (baseIndex, tags) = Destroyer();
        var index = Index(
            baseIndex.WorkspaceDefinitions.SelectMany(kv => kv.Value)
                .Append(Sym("Star_Destroyer_Elite", "GameObjectType", "Generic_Star_Destroyer")),
            new Dictionary<string, string[]>
            {
                ["EV_StarDestroyer.ALO"] = ["HP_F-L_Bone", "HP_F-L_EmitDamage", "HP_F-L_Blast"]
            });

        var scene = Builder(index, tags, "EV_StarDestroyer.ALO", "EV_StarDestroyer_HP00_L-F.alo")
            .BuildForObject("Star_Destroyer_Elite");

        Assert.Single(scene.Hardpoints);
        Assert.Contains(scene.Parts, p => p.Origin == PreviewPartOrigin.Hardpoint);
    }

    [Fact]
    public void BuildForObject_KeepsAHardpointThatAttachesNoModel()
    {
        // Two of the Star Destroyer's ten hardpoints attach nothing. They still occupy a bone and are
        // still destroyable, so they must appear - just without a part.
        var index = Index([Sym("Ship", "GameObjectType"), Sym("HP_Shield", "HardPoint")]);
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"), Tag("HardPoints", "HP_Shield"))
            .With("HP_Shield", Tag("Attachment_Bone", "HP_SHIELD"), Tag("Is_Destroyable", "Yes"));

        var scene = Builder(index, tags, "hull.alo").BuildForObject("Ship");

        Assert.Single(scene.Hardpoints);
        Assert.Null(scene.Hardpoints[0].PartId);
        Assert.DoesNotContain(scene.Parts, p => p.Origin == PreviewPartOrigin.Hardpoint);
    }

    // ── damage wiring ─────────────────────────────────────────────────────────

    [Fact]
    public void BuildForObject_CarriesTheDamageWiringADestroyedHardpointNeeds()
    {
        // Every field here drives one step of the destroy chain: hide the model, show the proxies
        // under the Damage_Particles bone, show the decal, play the explosion once.
        var (index, tags) = Destroyer();
        var scene = Builder(index, tags, "EV_StarDestroyer.ALO", "EV_StarDestroyer_HP00_L-F.alo")
            .BuildForObject("Generic_Star_Destroyer");

        var hardpoint = Assert.Single(scene.Hardpoints);

        Assert.True(hardpoint.IsDestroyable);
        Assert.Equal(325f, hardpoint.Health);
        Assert.Equal("HP_F-L_EmitDamage", hardpoint.DamageParticlesBone);
        Assert.Equal("HP_F-L_Blast", hardpoint.DamageDecalBone);
        Assert.Equal("Large_Explosion_Space_Empire", hardpoint.DeathExplosionParticles);
        Assert.Equal("hp:HP_SD_Weapon_FL", hardpoint.PartId);
    }

    [Fact]
    public void BuildForObject_ReportsAHardpointAsNotDestroyableWhenItSaysSo()
    {
        var index = Index([Sym("Ship", "GameObjectType"), Sym("HP_Fixed", "HardPoint")]);
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"), Tag("HardPoints", "HP_Fixed"))
            .With("HP_Fixed", Tag("Is_Destroyable", "No"));

        Assert.False(Builder(index, tags, "hull.alo").BuildForObject("Ship").Hardpoints[0].IsDestroyable);
    }

    // ── turrets and arcs ──────────────────────────────────────────────────────

    [Fact]
    public void BuildForObject_ReadsTheFiringArcButLeavesAnUnspecifiedConeNull()
    {
        // Null, not zero: a hardpoint that declares no cone and one with a zero-degree cone are
        // different, and drawing the second for the first would be a confident lie.
        var index = Index([Sym("Ship", "GameObjectType"), Sym("HP_Gun", "HardPoint")]);
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"), Tag("HardPoints", "HP_Gun"))
            .With("HP_Gun", Tag("Fire_Bone_A", "FP_00"));

        var weapon = Assert.Single(Builder(index, tags, "hull.alo").BuildForObject("Ship").Weapons);

        Assert.Equal(["FP_00"], weapon.FireBones);
        Assert.Null(weapon.ConeWidthDegrees);
        Assert.Null(weapon.Range);
    }

    // ── particle systems ──────────────────────────────────────────────────────

    [Fact]
    public void BuildForModel_RecognisesAParticleSystem()
    {
        // Both formats ship as .alo, so the only way to know which the user opened is to look. Getting
        // this wrong hands a particle system to the model reader and reports a format error for a file
        // that is perfectly well-formed.
        var assets = new FakeAssets("p_smoke.alo").WithRootChunk("p_smoke.alo", 0x900);

        var scene = Builder(GameIndex.Empty, new FakeVariantTagSource(), assets)
            .BuildForModel("p_smoke.alo");

        Assert.Equal(PreviewSceneKind.Particle, scene.Kind);
        Assert.Empty(scene.Problems);
    }

    // ── source file, for the external-tool hand-off ───────────────────────────

    /// <summary>
    ///     A preview opened by NAME has no file of its own, so the hand-off to AloViewer or the
    ///     Particle Editor needs the file the name resolved to. A loose file is one a tool can open.
    /// </summary>
    [Fact]
    public void BuildForModel_CarriesTheLooseFileTheModelResolvedTo()
    {
        var assets = new FakeAssets("hull.alo").WithRootChunk("hull.alo", 0x200)
            .LocatedAt("hull.alo", @"C:\Game\Data\Art\Models\HULL.ALO", GameAssetTier.BaseGameLoose);

        var scene = Builder(GameIndex.Empty, new FakeVariantTagSource(), assets).BuildForModel("hull.alo");

        Assert.Equal(new PreviewSourceFile(@"C:\Game\Data\Art\Models\HULL.ALO", false), scene.SourceFile);
    }

    /// <summary>
    ///     A model that exists only inside a MEG has no file on disk to hand over. Said so, rather
    ///     than handing the tool the archive-relative path it cannot open.
    /// </summary>
    [Fact]
    public void BuildForModel_ReportsAModelThatExistsOnlyInAnArchive()
    {
        var assets = new FakeAssets("hull.alo").WithRootChunk("hull.alo", 0x200)
            .LocatedAt("hull.alo", "data/art/models/hull.alo", GameAssetTier.Archive);

        var scene = Builder(GameIndex.Empty, new FakeVariantTagSource(), assets).BuildForModel("hull.alo");

        Assert.Equal(new PreviewSourceFile(null, true), scene.SourceFile);
    }

    [Fact]
    public void BuildForModel_CarriesNoSourceFileForAModelThatResolvesNowhere()
    {
        var scene = Builder(GameIndex.Empty, new FakeVariantTagSource(), new FakeAssets())
            .BuildForModel("missing.alo");

        Assert.Null(scene.SourceFile);
    }

    [Fact]
    public void BuildForModel_TreatsAModelAsAModel()
    {
        var assets = new FakeAssets("hull.alo").WithRootChunk("hull.alo", 0x200);

        Assert.Equal(PreviewSceneKind.Model,
            Builder(GameIndex.Empty, new FakeVariantTagSource(), assets).BuildForModel("hull.alo").Kind);
    }

    [Fact]
    public void BuildForModel_ReportsAFileThatIsNeither()
    {
        // Says what is wrong rather than letting the model reader fail obscurely further downstream.
        var assets = new FakeAssets("junk.alo").WithRootChunk("junk.alo", 0xDEAD);

        var scene = Builder(GameIndex.Empty, new FakeVariantTagSource(), assets)
            .BuildForModel("junk.alo");

        Assert.Equal(PreviewSceneKind.Model, scene.Kind);
        Assert.Contains(scene.Problems, p => p.Severity == "error" && p.Message.Contains("not an"));
    }

    [Fact]
    public void BuildForModel_ListsTheAnimationsThatBelongToTheModel()
    {
        // Previewing a MODEL offered no clips at all: nothing could enumerate the animations, so the
        // picker was empty by construction while opening the .ala directly played fine. They sit
        // beside their model under a name prefix, which is the same rule the reverse lookup uses.
        var index = Index([], new Dictionary<string, string[]> { ["ei_bobafett.alo"] = ["Root"] })
            with
            {
                AssetFiles = MergedAssetFileIndex.Merge([], [
                    "data/art/models/ei_bobafett_fly_00.ala",
                    "data/art/models/ei_bobafett_land_00.ala",
                    // Another unit's, and one whose stem merely starts the same way without the
                    // separator - neither belongs to this model.
                    "data/art/models/ev_stardestroyer_idle.ala",
                    "data/art/models/ei_bobafettish_wave.ala"
                ])
            };

        var scene = Builder(index, new FakeVariantTagSource(), "ei_bobafett.alo")
            .BuildForModel("ei_bobafett.alo");

        Assert.Equal(
            ["ei_bobafett_fly_00.ala", "ei_bobafett_land_00.ala"],
            scene.Animations.Order());
    }

    // ── animation files the game data lists and nothing can read (#465) ───────
    //
    // The clips are listed from the asset catalog, which holds the shipped game's names whether or not
    // its files can be reached. One that cannot be read was dropped where its bytes were looked for, and
    // the model opened with fewer animations - or none - and not a word.

    private static GameIndex WalkerIndex()
    {
        return Index([], new Dictionary<string, string[]> { ["ev_walker.alo"] = ["Root"] })
            with
            {
                AssetFiles = MergedAssetFileIndex.Merge([
                    "data/art/models/ev_walker_idle_00.ala",
                    "data/art/models/ev_walker_move_00.ala",
                    "data/art/models/ev_walker_die_00.ala"
                ], [])
            };
    }

    [Fact]
    public void BuildForModel_SaysWhichListedAnimationFilesCannotBeRead()
    {
        var scene = Builder(WalkerIndex(), new FakeVariantTagSource(), "ev_walker.alo", "ev_walker_idle_00.ala")
            .BuildForModel("ev_walker.alo");

        var problem = Assert.Single(scene.Problems, p => p.DiagnosticId == DiagnosticIds.PreviewAnimationFilesUnread);
        Assert.Equal("warning", problem.Severity);
        Assert.Contains("2 of 3", problem.Message);
        Assert.Contains("'ev_walker.alo'", problem.Message);
        Assert.Contains("ev_walker_die_00.ala", problem.Message);
        Assert.Contains("ev_walker_move_00.ala", problem.Message);
        Assert.DoesNotContain("ev_walker_idle_00.ala", problem.Message);
        // Where files are read from, as a missing model is told.
        Assert.Contains("Only this workspace's own files can be resolved", problem.Message);
        // Still offered: the list is what the game data names, and the conversion says what it baked.
        Assert.Equal(3, scene.Animations.Count);
    }

    [Fact]
    public void BuildForModel_SaysNothingWhenEveryListedAnimationFileIsRead()
    {
        var scene = Builder(WalkerIndex(), new FakeVariantTagSource(), "ev_walker.alo",
                "ev_walker_idle_00.ala", "ev_walker_move_00.ala", "ev_walker_die_00.ala")
            .BuildForModel("ev_walker.alo");

        Assert.DoesNotContain(scene.Problems, p => p.DiagnosticId == DiagnosticIds.PreviewAnimationFilesUnread);
    }

    [Fact]
    public void BuildForModel_NamesAFewUnreadAnimationFilesAndCountsTheRest()
    {
        var clips = Enumerable.Range(0, 12).Select(i => $"data/art/models/ev_walker_idle_{i:00}.ala");
        var index = Index([], new Dictionary<string, string[]> { ["ev_walker.alo"] = ["Root"] })
            with
            {
                AssetFiles = MergedAssetFileIndex.Merge(clips, [])
            };

        var scene = Builder(index, new FakeVariantTagSource(), "ev_walker.alo").BuildForModel("ev_walker.alo");

        var problem = Assert.Single(scene.Problems, p => p.DiagnosticId == DiagnosticIds.PreviewAnimationFilesUnread);
        Assert.Contains("12 of 12", problem.Message);
        Assert.Contains("ev_walker_idle_00.ala", problem.Message);
        Assert.Contains("ev_walker_idle_04.ala", problem.Message);
        Assert.DoesNotContain("ev_walker_idle_05.ala", problem.Message);
        Assert.Contains("7 more", problem.Message);
    }

    [Fact]
    public void BuildForModel_SaysNothingOfAnimationFilesForAModelThatWasNotFound()
    {
        // The missing model is the finding; its clips are not a second one.
        var scene = Builder(WalkerIndex(), new FakeVariantTagSource()).BuildForModel("ev_walker.alo");

        Assert.DoesNotContain(scene.Problems, p => p.DiagnosticId == DiagnosticIds.PreviewAnimationFilesUnread);
    }

    [Fact]
    public void BuildForObject_SaysWhichListedAnimationFilesOfItsHullCannotBeRead()
    {
        var index = WalkerIndex() with
        {
            WorkspaceDefinitions = ImmutableDictionary.CreateRange(StringComparer.OrdinalIgnoreCase,
                [KeyValuePair.Create("Walker", ImmutableArray.Create(Sym("Walker", "GameObjectType")))])
        };
        var tags = new FakeVariantTagSource().With("Walker", Tag("Land_Model_Name", "ev_walker.alo"));

        var scene = Builder(index, tags, "ev_walker.alo").BuildForObject("Walker");

        var problem = Assert.Single(scene.Problems, p => p.DiagnosticId == DiagnosticIds.PreviewAnimationFilesUnread);
        Assert.Contains("3 of 3", problem.Message);
    }

    /// <summary>
    ///     A clip belongs to the LONGEST model name that prefixes it, not to every model that does.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Found from a user's log. `Rv_gargantuan.alo` was being handed
    ///         `Rv_gargantuan_dc_die_00.ala` - the DEATH CLONE's clip - because `rv_gargantuan_`
    ///         prefixes it, even though `Rv_gargantuan_dc.alo` exists and owns it.
    ///     </para>
    ///     <para>
    ///         That was harmless only while the strict name check dropped it downstream. Once clips
    ///         bind by INDEX, a foreign clip is applied for real - and an `.ala` carries VISIBILITY
    ///         tracks, so it switched off whichever hull bones happened to sit at the indices its
    ///         own skeleton hides. Two of the Gargantuan's turrets were mounted on those bones and
    ///         vanished with them.
    ///     </para>
    ///     <para>
    ///         Longest-stem-wins is the rule <c>BuildForAnimation</c> already uses for the reverse
    ///         lookup; it simply was not applied going this way.
    ///     </para>
    /// </remarks>
    [Fact]
    public void BuildForModel_LeavesAVariantsClipsToTheVariant()
    {
        var index = Index([], new Dictionary<string, string[]>
            {
                ["rv_gargantuan.alo"] = ["Root"],
                ["rv_gargantuan_dc.alo"] = ["Root"]
            })
            with
            {
                AssetFiles = MergedAssetFileIndex.Merge([], [
                    "data/art/models/rv_gargantuan_die_00.ala",
                    "data/art/models/rv_gargantuan_idle_00.ala",
                    "data/art/models/rv_gargantuan_dc_die_00.ala",
                    "data/art/models/rv_gargantuan_dc_idle_00.ala"
                ])
            };

        var hull = Builder(index, new FakeVariantTagSource(), "rv_gargantuan.alo")
            .BuildForModel("rv_gargantuan.alo");

        Assert.Equal(
            ["rv_gargantuan_die_00.ala", "rv_gargantuan_idle_00.ala"],
            hull.Animations.Order());

        // And the clone still gets its own.
        var clone = Builder(index, new FakeVariantTagSource(), "rv_gargantuan_dc.alo")
            .BuildForModel("rv_gargantuan_dc.alo");

        Assert.Equal(
            ["rv_gargantuan_dc_die_00.ala", "rv_gargantuan_dc_idle_00.ala"],
            clone.Animations.Order());
    }

    [Fact]
    public void BuildForModel_ListsNoAnimationsWhenTheCatalogueHasNone()
    {
        var index = Index([], new Dictionary<string, string[]> { ["lonely.alo"] = ["Root"] });

        Assert.Empty(Builder(index, new FakeVariantTagSource(), "lonely.alo")
            .BuildForModel("lonely.alo").Animations);
    }

    // ── animation overrides ───────────────────────────────────────────────────

    [Fact]
    public void BuildForObject_ReportsTheModelAnimationsAreBorrowedFrom()
    {
        // Land_Model_Anim_Override_Name hands a unit another model's animation set. The clips are then
        // named after the OVERRIDE model, so a preview looking under the hull's name finds none at all
        // while the game plays a full set.
        var index = Index(
            [Sym("Trooper", "GameObjectType")],
            new Dictionary<string, string[]>
            {
                ["ei_trooper_body.alo"] = ["Root", "Spine"],
                ["EI_TROOPER.ALO"] = ["Root", "Spine"]
            });

        var tags = new FakeVariantTagSource().With("Trooper",
            Tag("Land_Model_Name", "ei_trooper_body.alo"),
            Tag("Land_Model_Anim_Override_Name", "EI_TROOPER.ALO"));

        var scene = Builder(index, tags, "ei_trooper_body.alo").BuildForObject("Trooper");

        Assert.Equal("EI_TROOPER.ALO", scene.AnimationSource);
        Assert.DoesNotContain(scene.Problems, p => p.Message.Contains("skeleton"));
    }

    [Fact]
    public void BuildForObject_HonoursTheSpaceOverrideToo()
    {
        // Unused by any shipped object, but it is in the schema and in the engine's own parser, so a
        // mod may well use it.
        var index = Index([Sym("Fighter", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Fighter",
            Tag("Space_Model_Name", "hull.alo"),
            Tag("Space_Model_Anim_Override_Name", "other.alo"));

        Assert.Equal("other.alo",
            Builder(index, tags, "hull.alo").BuildForObject("Fighter").AnimationSource);
    }

    /// <summary>
    ///     A differing skeleton is INFORMATION, not a warning.
    /// </summary>
    /// <remarks>
    ///     This used to assert a warning, on the reasoning that the engine could only swap animation
    ///     sets between identical skeletons. The user reported the message firing all over the BASE
    ///     GAME, on units that animate correctly in the engine - so the rule was wrong. The clips are
    ///     loaded and bound by index; the note survives only to explain an oddly moving model.
    /// </remarks>
    [Fact]
    public void BuildForObject_NotesWhenTheOverrideSkeletonDiffers()
    {
        var index = Index(
            [Sym("Trooper", "GameObjectType")],
            new Dictionary<string, string[]>
            {
                ["ei_trooper_body.alo"] = ["Root", "Spine"],
                ["ni_ewok.alo"] = ["Root", "Spine", "Tail"]
            });

        var tags = new FakeVariantTagSource().With("Trooper",
            Tag("Land_Model_Name", "ei_trooper_body.alo"),
            Tag("Land_Model_Anim_Override_Name", "ni_ewok.alo"));

        var scene = Builder(index, tags, "ei_trooper_body.alo").BuildForObject("Trooper");

        Assert.Equal("ni_ewok.alo", scene.AnimationSource);
        Assert.Contains(scene.Problems,
            p => p.Severity == "info" && p.Message.Contains("skeleton"));
        Assert.DoesNotContain(scene.Problems, p => p.Severity == "warning");
    }

    [Fact]
    public void BuildForObject_LeavesAnimationSourceNullWithoutAnOverride()
    {
        var index = Index([Sym("Ship", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Ship", Tag("Space_Model_Name", "hull.alo"));

        Assert.Null(Builder(index, tags, "hull.alo").BuildForObject("Ship").AnimationSource);
    }

    [Fact]
    public void BuildForObject_OmitsTheArcEntirelyWhenNoFireBoneIsNamed()
    {
        var index = Index([Sym("Ship", "GameObjectType"), Sym("HP_Hull", "HardPoint")]);
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"), Tag("HardPoints", "HP_Hull"))
            .With("HP_Hull", Tag("Attachment_Bone", "HP_00"));

        Assert.Empty(Builder(index, tags, "hull.alo").BuildForObject("Ship").Weapons);
    }

    [Fact]
    public void BuildForObject_ReadsTurretPoseOnlyForATurret()
    {
        var index = Index([Sym("Ship", "GameObjectType"), Sym("HP_T", "HardPoint"), Sym("HP_F", "HardPoint")]);
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"), Tag("HardPoints", "HP_T, HP_F"))
            .With("HP_T",
                Tag("Is_Turret", "Yes"),
                // The rest pose is the rotation offset (Y pitch, Z yaw); a hardpoint's rest angle is a
                // vector the game only ever logs (#389).
                Tag("Turret_Rotation_Offset", "0.0, 10.0, 45.0"),
                Tag("Turret_Rest_Angle", "0.0, 0.0, 90.0"),
                Tag("Turret_Rotate_Extent_Degrees", "180"),
                Tag("Turret_Bone_Name", "TURRET_01"))
            .With("HP_F", Tag("Attachment_Bone", "HP_00"));

        var scene = Builder(index, tags, "hull.alo").BuildForObject("Ship");

        var turret = scene.Hardpoints.Single(h => h.Id == "HP_T").Turret;
        Assert.NotNull(turret);
        Assert.Equal(45f, turret.RestAngle);
        Assert.Equal(10f, turret.RestPitch);
        Assert.Equal(180f, turret.RotateExtentDegrees);
        Assert.Equal("TURRET_01", turret.TurretBone);

        Assert.Null(scene.Hardpoints.Single(h => h.Id == "HP_F").Turret);
    }

    /// <summary>
    ///     A turret hardpoint that declares no extents still swings, and the numbers are the
    ///     hardpoint's own defaults rather than the unit's.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         MEASURED, and the two owners genuinely differ.
    ///         <c>HardPointDataClass</c> writes
    ///         <c>TurretRotateExtentDegrees = 180.0</c> and
    ///         <c>TurretElevateExtentDegrees = 90.0</c>, where the engine's object type
    ///         constructor writes 360 and 180. Sending the authored value and letting the client
    ///         guess would have to guess differently per owner.
    ///     </para>
    ///     <para>
    ///         180 is exactly the threshold at which
    ///         the turret-angle calculation skips its clamp
    ///         (<c>extent &lt; 180.0 &amp;&amp; extent &gt; 0.0</c>), so the default yaw is a free
    ///         turn while the default pitch is a real stop at plus or minus 90.
    ///     </para>
    /// </remarks>
    [Fact]
    public void BuildForObject_AppliesTheHardpointsOwnTurretExtentDefaults()
    {
        var index = Index([Sym("Ship", "GameObjectType"), Sym("HP_T", "HardPoint")]);
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"), Tag("HardPoints", "HP_T"))
            .With("HP_T", Tag("Is_Turret", "Yes"), Tag("Turret_Bone_Name", "TURRET_01"));

        var turret = Builder(index, tags, "hull.alo").BuildForObject("Ship")
            .Hardpoints.Single(h => h.Id == "HP_T").Turret;

        Assert.NotNull(turret);
        Assert.Equal(180f, turret.RotateExtentDegrees);
        Assert.Equal(90f, turret.ElevateExtentDegrees);
    }

    /// <summary>
    ///     The subject's render scale reaches the client, because the preview draws its hull in
    ///     MODEL units and every range it draws beside it in WORLD units.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         the engine's transform update builds the object's world matrix with no
    ///         scale in it and then calls <c>Model-&gt;the model-scale setter(the type's scale factor(Type))</c>, so the
    ///         scale belongs to the model alone. Sending it is what lets the client put the two
    ///         spaces together.
    ///     </para>
    ///     <para>
    ///         Measured: 118 of 174 armed objects declare one that is not 1, so this is the
    ///         majority case rather than an exception.
    ///     </para>
    /// </remarks>
    [Fact]
    public void BuildForObject_SendsTheSubjectsRenderScale()
    {
        var index = Index([Sym("Ship", "GameObjectType")]);
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"), Tag("Scale_Factor", "0.5"));

        Assert.Equal(0.5f, Builder(index, tags, "hull.alo").BuildForObject("Ship").ScaleFactor);
    }

    /// <summary>An object that declares none is drawn at 1, which is the engine's own identity.</summary>
    [Fact]
    public void BuildForObject_DefaultsTheRenderScaleToOne()
    {
        var index = Index([Sym("Ship", "GameObjectType")]);
        var tags = new FakeVariantTagSource().With("Ship", Tag("Space_Model_Name", "hull.alo"));

        Assert.Equal(1f, Builder(index, tags, "hull.alo").BuildForObject("Ship").ScaleFactor);
    }

    /// <summary>
    ///     A zero or negative scale collapses the object rather than sizing it, so the reference
    ///     falls back to 1 (<c>GameObjectCatalog.cpp</c>) and so does this.
    /// </summary>
    [Theory]
    [InlineData("0")]
    [InlineData("-2")]
    [InlineData("wide")]
    [InlineData("")]
    public void BuildForObject_RefusesARenderScaleThatWouldCollapseTheSubject(string raw)
    {
        var index = Index([Sym("Ship", "GameObjectType")]);
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"), Tag("Scale_Factor", raw));

        Assert.Equal(1f, Builder(index, tags, "hull.alo").BuildForObject("Ship").ScaleFactor);
    }

    /// <summary>An authored extent is still the authored extent, including a deliberate zero.</summary>
    [Fact]
    public void BuildForObject_DoesNotSubstituteADefaultOverAnAuthoredTurretExtent()
    {
        var index = Index([Sym("Ship", "GameObjectType"), Sym("HP_T", "HardPoint")]);
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"), Tag("HardPoints", "HP_T"))
            .With("HP_T",
                Tag("Is_Turret", "Yes"),
                Tag("Turret_Rotate_Extent_Degrees", "0"),
                Tag("Turret_Elevate_Extent_Degrees", "45"),
                Tag("Turret_Bone_Name", "TURRET_01"));

        var turret = Builder(index, tags, "hull.alo").BuildForObject("Ship")
            .Hardpoints.Single(h => h.Id == "HP_T").Turret;

        Assert.NotNull(turret);
        Assert.Equal(0f, turret.RotateExtentDegrees);
        Assert.Equal(45f, turret.ElevateExtentDegrees);
    }

    /// <summary>
    ///     A TURRET hardpoint's firing arc comes from its rotate extent, not from its fire cone -
    ///     and it has no pitch bound on the shot at all.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         the weapon-aim test branches: <c>if (Is_Turret)</c> it tests
    ///         <c>Turret_Rotate_Extent_Degrees &lt; |yaw|</c> and nothing else, and the fire cone is
    ///         tested only in the <c>ELSE</c>. The two are exclusive, so a turret's cone is never
    ///         read - all 7 shipped turret hardpoints declare one anyway, and one of them
    ///         (<c>HP_Gargantuan_Small_Turret_Front_Left</c>) declares a 450-degree height that has
    ///         gone unnoticed in both games precisely because nothing reads it.
    ///     </para>
    ///     <para>
    ///         The extent is a plus-or-minus bound and is NOT halved by the engine, while the cone
    ///         is a full angle that IS - so 120 degrees of extent is a 240-degree arc.
    ///     </para>
    /// </remarks>
    [Fact]
    public void BuildForObject_TakesATurretHardpointsArcFromTheExtentNotTheCone()
    {
        var index = Index([Sym("Ship", "GameObjectType"), Sym("HP_T", "HardPoint")]);
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"), Tag("HardPoints", "HP_T"))
            .With("HP_T",
                Tag("Type", "HARD_POINT_WEAPON_LASER"),
                Tag("Is_Turret", "Yes"),
                Tag("Turret_Rotate_Extent_Degrees", "120"),
                Tag("Turret_Elevate_Extent_Degrees", "45"),
                Tag("Fire_Cone_Width", "20"),
                Tag("Fire_Cone_Height", "5"),
                Tag("Fire_Projectile_Type", "Proj"),
                Tag("Fire_Bone_A", "FP_00"));

        var weapon = Assert.Single(Builder(index, tags, "hull.alo").BuildForObject("Ship").Weapons);

        // 120 either side, not the 20-degree cone it also declares.
        Assert.Equal(240f, weapon.ConeWidthDegrees);
        // No pitch test in the turret branch - the elevate extent bounds the BARREL, not the shot.
        Assert.Equal(360f, weapon.ConeHeightDegrees);
    }

    /// <summary>A non-turret hardpoint is the other arm: the cone, unchanged, already a full angle.</summary>
    [Fact]
    public void BuildForObject_TakesANonTurretHardpointsArcFromTheCone()
    {
        var index = Index([Sym("Ship", "GameObjectType"), Sym("HP_F", "HardPoint")]);
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"), Tag("HardPoints", "HP_F"))
            .With("HP_F",
                Tag("Type", "HARD_POINT_WEAPON_LASER"),
                Tag("Fire_Cone_Width", "60"),
                Tag("Fire_Cone_Height", "30"),
                Tag("Fire_Projectile_Type", "Proj"),
                Tag("Fire_Bone_A", "FP_00"));

        var weapon = Assert.Single(Builder(index, tags, "hull.alo").BuildForObject("Ship").Weapons);

        Assert.Equal(60f, weapon.ConeWidthDegrees);
        Assert.Equal(30f, weapon.ConeHeightDegrees);
    }

    // ── problems ──────────────────────────────────────────────────────────────

    [Fact]
    public void BuildForObject_StillEmitsAPartForAHardpointModelThatIsMissing()
    {
        // Dropping it would hide exactly the authoring mistake this preview exists to surface.
        var (index, tags) = Destroyer();
        var scene = Builder(index, tags, "EV_StarDestroyer.ALO").BuildForObject("Generic_Star_Destroyer");

        var turret = Assert.Single(scene.Parts, p => p.Origin == PreviewPartOrigin.Hardpoint);
        Assert.False(turret.Resolved);
        Assert.Contains(scene.Problems,
            p => p.HardpointId == "HP_SD_Weapon_FL" && p.Message.Contains("was not found"));
    }

    [Fact]
    public void BuildForObject_FlagsAnAttachmentBoneTheHullDoesNotHave()
    {
        var index = Index(
            [Sym("Ship", "GameObjectType"), Sym("HP_Bad", "HardPoint")],
            new Dictionary<string, string[]> { ["hull.alo"] = ["ROOT"] });
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"), Tag("HardPoints", "HP_Bad"))
            .With("HP_Bad", Tag("Attachment_Bone", "NOT_A_BONE"));

        var scene = Builder(index, tags, "hull.alo").BuildForObject("Ship");

        Assert.Contains(scene.Problems, p => p.Message.Contains("NOT_A_BONE"));
    }

    [Fact]
    public void BuildForObject_FlagsAMountedHardpointThatIsNotDefined()
    {
        var index = Index([Sym("Ship", "GameObjectType")]);
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"), Tag("HardPoints", "HP_Ghost"));

        var scene = Builder(index, tags, "hull.alo").BuildForObject("Ship");

        Assert.Empty(scene.Hardpoints);
        Assert.Contains(scene.Problems, p => p.HardpointId == "HP_Ghost");
    }

    [Fact]
    public void BuildForObject_ForAnUnknownObject_SaysSoRatherThanReturningAnEmptyScene()
    {
        var scene = Builder(Index([]), new FakeVariantTagSource()).BuildForObject("Nope");

        Assert.Empty(scene.Parts);
        Assert.Contains(scene.Problems, p => p.Severity == "error" && p.Message.Contains("Nope"));
    }

    [Fact]
    public void BuildForObject_WithNoGameDirectoryConfigured_ExplainsWhyNothingResolved()
    {
        // The difference between "your model is missing" and "you never told the extension where the
        // game is" is the whole value of the tier report.
        var (index, tags) = Destroyer();
        var scene = Builder(index, tags).BuildForObject("Generic_Star_Destroyer");

        Assert.Contains(scene.Problems, p => p.Message.Contains("baseGameDirectory"));
    }

    // ── factions ──────────────────────────────────────────────────────────────

    [Fact]
    public void BuildForObject_CollectsEveryFactionsColours()
    {
        // All of them, not just the object's own: the preview compares a unit in two factions' colours
        // side by side, and shipping the set makes that a local switch.
        var index = Index([Sym("Ship", "GameObjectType"), Sym("Rebel", "Faction"), Sym("Empire", "Faction")]);
        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"))
            .With("Rebel",
                Tag("Color", "185, 40, 39, 255"),
                Tag("No_Colorization_Color", "199, 105, 59, 255"))
            .With("Empire", Tag("Color", "54, 134, 242, 255"));

        var scene = Builder(index, tags, "hull.alo").BuildForObject("Ship");

        var rebel = Assert.Single(scene.Factions, f => f.Name == "Rebel");
        Assert.Equal(new PreviewRgba(185, 40, 39, 255), rebel.Color);
        Assert.Equal(new PreviewRgba(199, 105, 59, 255), rebel.NoColorizationColor);

        var empire = Assert.Single(scene.Factions, f => f.Name == "Empire");
        Assert.Equal(new PreviewRgba(54, 134, 242, 255), empire.Color);
        Assert.Null(empire.NoColorizationColor);
    }

    [Fact]
    public void BuildForObject_ListsFactionsInTheOrderTheXmlDeclaresThem()
    {
        // The palette is a row of swatches, and a row that comes back in a different order on every
        // reload cannot be learned - the reader reaches for the position they used last time and
        // gets someone else's colour. The order came from a dictionary, which has none to give.
        //
        // Ids chosen so alphabetical order is NOT declaration order: sorting by name would pass a
        // weaker version of this test and still be wrong about the file.
        var index = Index([
            Sym("Ship", "GameObjectType"),
            SymAt("Zann", "Faction", "factions.xml", 10),
            SymAt("Empire", "Faction", "factions.xml", 30),
            SymAt("Rebel", "Faction", "factions.xml", 20)
        ]);

        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"))
            .With("Zann", Tag("Color", "1, 1, 1, 255"))
            .With("Empire", Tag("Color", "2, 2, 2, 255"))
            .With("Rebel", Tag("Color", "3, 3, 3, 255"));

        var scene = Builder(index, tags, "hull.alo").BuildForObject("Ship");

        Assert.Equal(["Zann", "Rebel", "Empire"], scene.Factions.Select(f => f.Name));
    }

    [Fact]
    public void BuildForObject_OrdersFactionsAcrossFilesWithoutMixingThemUp()
    {
        // Two files, and each one's own declaration order kept inside it. Whichever file comes
        // first, the answer has to be the SAME every time - that is the whole point.
        var index = Index([
            Sym("Ship", "GameObjectType"),
            SymAt("Second", "Faction", "b_more.xml", 5),
            SymAt("Third", "Faction", "b_more.xml", 40),
            SymAt("First", "Faction", "a_core.xml", 90)
        ]);

        var tags = new FakeVariantTagSource()
            .With("Ship", Tag("Space_Model_Name", "hull.alo"))
            .With("First", Tag("Color", "1, 1, 1, 255"))
            .With("Second", Tag("Color", "2, 2, 2, 255"))
            .With("Third", Tag("Color", "3, 3, 3, 255"));

        var scene = Builder(index, tags, "hull.alo").BuildForObject("Ship");

        Assert.Equal(["First", "Second", "Third"], scene.Factions.Select(f => f.Name));
    }

    // ── single files ──────────────────────────────────────────────────────────

    [Fact]
    public void BuildForModel_ProducesAOnePartSceneWithTheSameShape()
    {
        // A bare .alo is a scene with one part, so the client has one renderer rather than two paths.
        var scene = Builder(Index([]), new FakeVariantTagSource(), "Ev_stardestroyer.alo")
            .BuildForModel("Ev_stardestroyer.alo");

        Assert.Equal(PreviewSceneKind.Model, scene.Kind);
        var part = Assert.Single(scene.Parts);
        Assert.Equal(PreviewPartOrigin.Hull, part.Origin);
        Assert.True(part.Resolved);
        Assert.Empty(scene.Problems);
    }
}