// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Buffers.Binary;
using System.Collections.Immutable;
using System.IO.Compression;
using MessagePack;
using PG.StarWarsGame.LSP.Assets.Serialization;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Core.Symbols;

// ReSharper disable SuggestVarOrType_Elsewhere

namespace PG.StarWarsGame.LSP.Assets.Tests.Serialization;

public sealed class BaselineSerializerTest
{
    private static readonly DateTimeOffset TestDate =
        new(2026, 1, 15, 10, 30, 0, TimeSpan.Zero);

    private static GameSymbol Symbol(string id, SymbolOrigin origin, string? typeName = "Unit")
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, typeName, origin, null);
    }

    // ── Empty baseline ───────────────────────────────────────────────────────

    [Fact]
    public void RoundTrip_EmptyBaseline()
    {
        var data = BaselineSerializer.Serialize(BaselineIndex.Empty);
        var result = Deserialize(data);

        Assert.Empty(result.Symbols);
        Assert.Equal(string.Empty, result.SourceManifestHash);
        Assert.Equal(DateTimeOffset.FromUnixTimeMilliseconds(
            DateTimeOffset.MinValue.ToUnixTimeMilliseconds()), result.BuiltAt);
    }

    // ── Behaviours ───────────────────────────────────────────────────────────

    // Which shipped .alo files are particle systems (#270). A baseline written before the field
    // has none, and lists every .alo as a model, as before - so the field needs no version.
    [Fact]
    public void RoundTrip_ParticleSystems()
    {
        var baseline = BaselineIndex.Empty with
        {
            ParticleSystems = ImmutableHashSet.Create(StringComparer.OrdinalIgnoreCase, "p_smoke.alo")
        };

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        Assert.Equal(["p_smoke.alo"], result.ParticleSystems);
        Assert.Contains("P_SMOKE.ALO", result.ParticleSystems);
    }

    // The particle systems each shipped model's proxies name, as written (#270). A baseline written
    // before the field has none, and its particle systems list no models - so it needs no version.
    [Fact]
    public void RoundTrip_ModelProxies()
    {
        var baseline = BaselineIndex.Empty with
        {
            ModelProxies = ImmutableDictionary<string, ImmutableArray<string>>.Empty
                .Add("ev_stardestroyer.alo", ["P_HP_Imperial_Damage", "pe_stardestroyerengines"])
        };

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        Assert.Equal(["P_HP_Imperial_Damage", "pe_stardestroyerengines"],
            result.ModelProxies["EV_STARDESTROYER.ALO"].ToArray());
    }

    // Each shipped registry's files in the order the game loads them. The order decides which of
    // two definitions of one name wins, so it survives the round trip as written, a repeat included.
    [Fact]
    public void RoundTrip_RegistryLists_KeepListOrder()
    {
        var baseline = BaselineIndex.Empty with
        {
            RegistryLists = ImmutableDictionary.Create<string, ImmutableArray<string>>(StringComparer.OrdinalIgnoreCase)
                .Add("data/xml/gameobjectfiles.xml", ["zeta.xml", "alpha.xml", "units/mike.xml", "zeta.xml"])
        };

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        Assert.Equal(["zeta.xml", "alpha.xml", "units/mike.xml", "zeta.xml"],
            result.RegistryLists["DATA/XML/GAMEOBJECTFILES.XML"].ToArray());
    }

    // A baseline written before the lists has none, and every registry falls back to the file type
    // map, as before - so the field needs no version.
    [Fact]
    public void Deserialize_BaselineWrittenBeforeRegistryLists_ReadsAsNone()
    {
        var dto = RawDto(BaselineSerializer.Serialize(BaselineIndex.Empty));
        dto.RegistryLists = null!;

        Assert.Empty(Deserialize(SerializeRawDto(dto)).RegistryLists);
    }

    // Each shipped model's parts with the two file facts the cloak rule needs (#449), in file order.
    [Fact]
    public void RoundTrip_ModelParts()
    {
        var baseline = BaselineIndex.Empty with
        {
            ModelParts = ImmutableDictionary<string, ImmutableArray<ModelPart>>.Empty
                .Add("ev_stardestroyer.alo",
                [
                    new ModelPart("Hull", false, true, true), new ModelPart("Shadow", false, true, false),
                    new ModelPart("p_smoke", true, false, false)
                ])
        };

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        Assert.Equal(
        [
            new ModelPart("Hull", false, true, true), new ModelPart("Shadow", false, true, false),
            new ModelPart("p_smoke", true, false, false)
        ], result.ModelParts["EV_STARDESTROYER.ALO"].ToArray());
    }

    // A baseline written before the parts has none: every model's parts read as unknown rather than
    // as a model with no parts, and the field needs no version.
    [Fact]
    public void Deserialize_BaselineWrittenBeforeModelParts_ReadsAsNone()
    {
        var dto = RawDto(BaselineSerializer.Serialize(BaselineIndex.Empty));
        dto.ModelParts = null!;

        Assert.Empty(Deserialize(SerializeRawDto(dto)).ModelParts);
    }

    [Fact]
    public void RoundTrip_Behaviors()
    {
        var sym = Symbol("CORUSCANT", new UnknownOrigin("engine")) with
        {
            Behaviors = ["PLANET", "PRODUCTION"]
        };

        var result = Deserialize(BaselineSerializer.Serialize(Baseline(sym))).Symbols["CORUSCANT"].Single();

        Assert.Equal(["PLANET", "PRODUCTION"], result.Behaviors!);
    }

    [Fact]
    public void RoundTrip_Affiliation()
    {
        var sym = Symbol("STAR_DESTROYER", new UnknownOrigin("engine")) with
        {
            Affiliation = ["Empire", "Underworld"]
        };

        var result = Deserialize(BaselineSerializer.Serialize(Baseline(sym))).Symbols["STAR_DESTROYER"].Single();

        Assert.Equal(["Empire", "Underworld"], result.Affiliation!);
    }

    // The names a shipped squadron or company lists (#347): names only, as behaviours and flags are.
    [Fact]
    public void RoundTrip_MemberLists()
    {
        var sym = Symbol("REBEL_X_WING_SQUADRON", new UnknownOrigin("engine")) with
        {
            MemberLists = new Dictionary<string, string[]> { ["Squadron_Units"] = ["X_Wing"] }
        };

        var result = Deserialize(BaselineSerializer.Serialize(Baseline(sym))).Symbols["REBEL_X_WING_SQUADRON"]
            .Single();

        Assert.Equal(["X_Wing"], Assert.Single(result.MemberLists!, l => l.Key == "Squadron_Units").Value);
    }

    // The behaviour key is additive, so a baseline built before it still loads and simply answers
    // no behaviours. That matters because the alternative - rejecting it - would leave a session
    // with no shipped symbols at all until the maintainer rebuilds on their own game install.
    [Fact]
    public void Deserialize_SymbolWrittenBeforeBehaviours_ReadsAsNone()
    {
        var legacy = MessagePackSerializer.Serialize(new LegacyGameSymbol
        {
            Id = "CORUSCANT", Kind = GameSymbolKind.XmlObject, TypeName = "GameObjectType",
            Origin = new UnknownOrigin("engine")
        }, cancellationToken: TestContext.Current.CancellationToken);

        var symbol =
            MessagePackSerializer.Deserialize<GameSymbol>(legacy,
                cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal("CORUSCANT", symbol.Id);
        Assert.Null(symbol.Behaviors);
    }

    // ── SymbolOrigin union variants ──────────────────────────────────────────

    [Fact]
    public void RoundTrip_FileOrigin()
    {
        var sym = Symbol("UNIT_A", new FileOrigin("file:///data/unit.xml", 10, 5));
        var data = BaselineSerializer.Serialize(Baseline(sym));
        var result = Deserialize(data).Symbols["UNIT_A"].Single();

        var origin = Assert.IsType<FileOrigin>(result.Origin);
        Assert.Equal("file:///data/unit.xml", origin.Uri);
        Assert.Equal(10, origin.Line);
        Assert.Equal(5, origin.Column);
    }

    [Fact]
    public void RoundTrip_MegArchiveOrigin()
    {
        var sym = Symbol("UNIT_B", new MegArchiveOrigin("DATA.MEG", "DATA/UNITS/B.XML", 3, null));
        var data = BaselineSerializer.Serialize(Baseline(sym));
        var result = Deserialize(data).Symbols["UNIT_B"].Single();

        var origin = Assert.IsType<MegArchiveOrigin>(result.Origin);
        Assert.Equal("DATA.MEG", origin.ArchivePath);
        Assert.Equal("DATA/UNITS/B.XML", origin.InternalPath);
        Assert.Equal(3, origin.Line);
        Assert.Null(origin.Column);
    }

    [Fact]
    public void RoundTrip_UnknownOrigin()
    {
        var sym = Symbol("UNIT_C", new UnknownOrigin("CRC collision survivor"));
        var data = BaselineSerializer.Serialize(Baseline(sym));
        var result = Deserialize(data).Symbols["UNIT_C"].Single();

        var origin = Assert.IsType<UnknownOrigin>(result.Origin);
        Assert.Equal("CRC collision survivor", origin.Hint);
    }

    // ── Symbol fields ────────────────────────────────────────────────────────

    [Fact]
    public void RoundTrip_AllSymbolFields()
    {
        var sym = new GameSymbol("UNIT_D", GameSymbolKind.XmlObject, "Infantry",
            new FileOrigin("file:///f.xml", 1, null), "A description");
        var result = Deserialize(BaselineSerializer.Serialize(Baseline(sym)))
            .Symbols["UNIT_D"].Single();

        Assert.Equal("UNIT_D", result.Id);
        Assert.Equal(GameSymbolKind.XmlObject, result.Kind);
        Assert.Equal("Infantry", result.TypeName);
        Assert.Equal("A description", result.Description);
    }

    [Fact]
    public void RoundTrip_NullableFields_WhenNull()
    {
        var sym = Symbol("UNIT_E", new FileOrigin("file:///f.xml", 1, null), null);
        var result = Deserialize(BaselineSerializer.Serialize(Baseline(sym)))
            .Symbols["UNIT_E"].Single();

        Assert.Null(result.TypeName);
        Assert.Null(result.Description);
        Assert.Null(((FileOrigin)result.Origin).Column);
    }

    // ── Metadata ─────────────────────────────────────────────────────────────

    [Fact]
    public void RoundTrip_MetadataFields()
    {
        var baseline = new BaselineIndex(
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty,
            TestDate, "abc123hash",
            ImmutableDictionary<string, ImmutableArray<string>>.Empty,
            ImmutableDictionary<string, ImmutableArray<string>>.Empty);

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        Assert.Equal(TestDate, result.BuiltAt);
        Assert.Equal("abc123hash", result.SourceManifestHash);
    }

    [Fact]
    public void RoundTrip_MultipleSymbols_DictionaryKeyedById()
    {
        var a = Symbol("ALPHA", new FileOrigin("file:///a.xml", 1, null));
        var b = Symbol("BETA", new FileOrigin("file:///b.xml", 2, null));
        var result = Deserialize(BaselineSerializer.Serialize(Baseline(a, b)));

        Assert.Equal(2, result.Symbols.Count);
        Assert.True(result.Symbols.ContainsKey("ALPHA"));
        Assert.True(result.Symbols.ContainsKey("BETA"));
    }

    // The shipped game names a faction and an indigenous unit Sarlacc: both come back under one id,
    // in the order they were projected - the unit first, which is what a bare id resolves to.
    [Fact]
    public void RoundTrip_TwoTypesOfOneId_KeepsBothInProjectionOrder()
    {
        var unit = new GameSymbol("Sarlacc", GameSymbolKind.XmlObject, "GameObjectType",
            new FileOrigin("DATA\\XML\\GROUNDINDIGENOUS.XML", 10, null), null);
        var faction = new GameSymbol("Sarlacc", GameSymbolKind.XmlObject, "Faction",
            new FileOrigin("DATA\\XML\\FACTIONS.XML", 3, null), null);

        var result = Deserialize(BaselineSerializer.Serialize(Baseline(unit, faction))).Symbols["Sarlacc"];

        Assert.Equal(["GameObjectType", "Faction"], result.Select(s => s.TypeName));
    }

    // ── DynamicEnumValues ────────────────────────────────────────────────────

    [Fact]
    public void RoundTrip_DynamicEnumValues()
    {
        var baseline = new BaselineIndex(
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty,
            TestDate, "hash",
            ImmutableDictionary<string, ImmutableArray<string>>.Empty
                .Add("DamageType", ["EXPLOSIVE", "ENERGY", "GRENADE"])
                .Add("ArmorType", ["ARMOR_INFANTRY", "ARMOR_VEHICLE"]),
            ImmutableDictionary<string, ImmutableArray<string>>.Empty);

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        Assert.Equal(2, result.DynamicEnumValues.Count);
        Assert.Collection(result.DynamicEnumValues["DamageType"],
            v => Assert.Equal("EXPLOSIVE", v),
            v => Assert.Equal("ENERGY", v),
            v => Assert.Equal("GRENADE", v));
        Assert.Collection(result.DynamicEnumValues["ArmorType"],
            v => Assert.Equal("ARMOR_INFANTRY", v),
            v => Assert.Equal("ARMOR_VEHICLE", v));
    }

    [Fact]
    public void RoundTrip_EmptyDynamicEnumValues()
    {
        var result = Deserialize(BaselineSerializer.Serialize(BaselineIndex.Empty));
        Assert.Empty(result.DynamicEnumValues);
    }

    // ── The slot nothing reads ───────────────────────────────────────────────

    // Baselines up to 5.2.0 carry the enum values the game has built in there.
    [Fact]
    public void Deserialize_TheUnreadSlotFilled_ReadsEverythingElse()
    {
        var written = Slots(BaselineSerializer.Serialize(Baseline(Symbol("UNIT_A", new UnknownOrigin("engine")))));
        written[UnreadSlot] = new object[] { new object[] { "DamageType", new object[] { "EXPLOSIVE", "ENERGY" } } };

        var result = Deserialize(Zipped(written));

        Assert.Contains("UNIT_A", result.Symbols.Keys);
        Assert.Equal("hash", result.SourceManifestHash);
    }

    // Every server downloads the newest baseline of its format, and those up to 0.5.2 read the slot
    // without asking whether it is there: left out, they refuse the whole file.
    [Fact]
    public void Serialize_WritesTheUnreadSlotAsAnEmptyList()
    {
        var written = Slots(BaselineSerializer.Serialize(BaselineIndex.Empty));

        Assert.Empty(Assert.IsType<object[]>(written[UnreadSlot]));
    }

    // ── FileTypeMap ──────────────────────────────────────────────────────────

    [Fact]
    public void RoundTrip_FileTypeMap()
    {
        var baseline = new BaselineIndex(
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty,
            TestDate, "hash",
            ImmutableDictionary<string, ImmutableArray<string>>.Empty,
            ImmutableDictionary<string, ImmutableArray<string>>.Empty
                .Add("data/xml/hardpoints.xml", ["GameObjectType"])
                .Add("data/xml/movies.xml", ["BinkMovie"]));

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        Assert.Equal(2, result.FileTypeMap.Count);
        Assert.Equal(["GameObjectType"], result.FileTypeMap["data/xml/hardpoints.xml"].ToArray());
        Assert.Equal(["BinkMovie"], result.FileTypeMap["data/xml/movies.xml"].ToArray());
    }

    [Fact]
    public void RoundTrip_EmptyFileTypeMap()
    {
        var result = Deserialize(BaselineSerializer.Serialize(BaselineIndex.Empty));

        Assert.Empty(result.FileTypeMap);
    }

    // ── GroupMemberships ─────────────────────────────────────────────────────

    [Fact]
    public void RoundTrip_GroupMemberships_Empty()
    {
        var result = Deserialize(BaselineSerializer.Serialize(BaselineIndex.Empty));
        Assert.Empty(result.GroupMemberships);
    }

    [Fact]
    public void RoundTrip_GroupMemberships_FileOrigin()
    {
        var membership = new GroupMembership("Unit_AT_AT", "SFXEvent",
            new FileOrigin("file:///sfx.xml", 5, 10));
        var baseline = Baseline() with
        {
            GroupMemberships = ImmutableDictionary.Create<string, ImmutableArray<GroupMembership>>(
                    StringComparer.OrdinalIgnoreCase)
                .Add("Unit_AT_AT", [membership])
        };

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        Assert.Single(result.GroupMemberships);
        var members = result.GroupMemberships["Unit_AT_AT"];
        Assert.Single(members);
        Assert.Equal("Unit_AT_AT", members[0].GroupKey);
        Assert.Equal("SFXEvent", members[0].MemberTypeName);
        var origin = Assert.IsType<FileOrigin>(members[0].MemberOrigin);
        Assert.Equal("file:///sfx.xml", origin.Uri);
        Assert.Equal(5, origin.Line);
        Assert.Equal(10, origin.Column);
    }

    [Fact]
    public void RoundTrip_GroupMemberships_MegArchiveOrigin()
    {
        var membership = new GroupMembership("Laser_Group", "SFXEvent",
            new MegArchiveOrigin("SFX.MEG", "SFX/LASER.XML", 3, null));
        var baseline = Baseline() with
        {
            GroupMemberships = ImmutableDictionary.Create<string, ImmutableArray<GroupMembership>>(
                    StringComparer.OrdinalIgnoreCase)
                .Add("Laser_Group", [membership])
        };

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        var members = result.GroupMemberships["Laser_Group"];
        Assert.Single(members);
        var origin = Assert.IsType<MegArchiveOrigin>(members[0].MemberOrigin);
        Assert.Equal("SFX.MEG", origin.ArchivePath);
        Assert.Equal("SFX/LASER.XML", origin.InternalPath);
        Assert.Equal(3, origin.Line);
        Assert.Null(origin.Column);
    }

    [Fact]
    public void RoundTrip_GroupMemberships_MultipleGroupsAndMembers()
    {
        var groupAFirst = new GroupMembership("GRP_A", "SFXEvent", new FileOrigin("file:///a.xml", 1, null));
        var groupASecond = new GroupMembership("GRP_A", "SFXEvent", new FileOrigin("file:///b.xml", 2, null));
        var groupBFirst = new GroupMembership("GRP_B", "SFXEvent", new FileOrigin("file:///c.xml", 3, null));
        var baseline = Baseline() with
        {
            GroupMemberships = ImmutableDictionary.Create<string, ImmutableArray<GroupMembership>>(
                    StringComparer.OrdinalIgnoreCase)
                .Add("GRP_A", [groupAFirst, groupASecond])
                .Add("GRP_B", [groupBFirst])
        };

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        Assert.Equal(2, result.GroupMemberships.Count);
        Assert.Equal(2, result.GroupMemberships["GRP_A"].Length);
        Assert.Single(result.GroupMemberships["GRP_B"]);
    }

    [Fact]
    public void RoundTrip_OldBaselineWithoutGroupMemberships_DeserializesWithEmptyGroupMemberships()
    {
        // Verify backwards compatibility: a baseline serialized before GroupMemberships existed
        // deserializes without error and yields an empty GroupMemberships dict.
        // We simulate this by checking BaselineIndex.Empty round-trips cleanly.
        var result = Deserialize(BaselineSerializer.Serialize(BaselineIndex.Empty));
        Assert.Empty(result.GroupMemberships);
    }

    // ── AssetFiles ───────────────────────────────────────────────────────────

    [Fact]
    public void RoundTrip_AssetFiles_Empty()
    {
        var result = Deserialize(BaselineSerializer.Serialize(BaselineIndex.Empty));
        Assert.Empty(result.AssetFiles);
    }

    [Fact]
    public void RoundTrip_AssetFiles()
    {
        var baseline = Baseline() with
        {
            AssetFiles = ImmutableHashSet.Create(
                "data/art/textures/foo.tga",
                "data/art/models/bar.alo",
                "data/audio/baz.wav")
        };

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        Assert.Equal(3, result.AssetFiles.Count);
        Assert.Contains("data/art/textures/foo.tga", result.AssetFiles);
        Assert.Contains("data/art/models/bar.alo", result.AssetFiles);
        Assert.Contains("data/audio/baz.wav", result.AssetFiles);
    }

    // ── ModelBones ───────────────────────────────────────────────────────────

    [Fact]
    public void RoundTrip_ModelBones_Empty()
    {
        var result = Deserialize(BaselineSerializer.Serialize(BaselineIndex.Empty));
        Assert.Empty(result.ModelBones);
    }

    [Fact]
    public void RoundTrip_ModelBones()
    {
        var baseline = Baseline() with
        {
            ModelBones = ImmutableDictionary<string, ImmutableArray<string>>.Empty
                .Add("data/art/models/unit.alo", ["root", "turret_bone"])
        };

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        Assert.Single(result.ModelBones);
        Assert.Collection(result.ModelBones["data/art/models/unit.alo"],
            b => Assert.Equal("root", b),
            b => Assert.Equal("turret_bone", b));
    }

    // ── ObjectTags (variant inheritance support) ─────────────────────────────

    [Fact]
    public void RoundTrip_ObjectTags()
    {
        var baseline = Baseline() with
        {
            ObjectTags = ImmutableDictionary<string, ImmutableArray<BaselineTag>>.Empty
                .Add("UNIT_A", [new BaselineTag("Max_Health", "100", "<Max_Health>100</Max_Health>", 3)])
        };

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        Assert.Single(result.ObjectTags);
        var tag = Assert.Single(result.ObjectTags["UNIT_A"]);
        Assert.Equal("Max_Health", tag.TagName);
        Assert.Equal("100", tag.Value);
        Assert.Equal("<Max_Health>100</Max_Health>", tag.Fragment);
        Assert.Equal(3, tag.StartLine);
    }

    [Fact]
    public void RoundTrip_ObjectTags_CaseInsensitiveKey()
    {
        var baseline = Baseline() with
        {
            ObjectTags = ImmutableDictionary<string, ImmutableArray<BaselineTag>>.Empty
                .Add("Unit_A", [new BaselineTag("Mass", "5", "<Mass>5</Mass>", 0)])
        };

        var result = Deserialize(BaselineSerializer.Serialize(baseline));

        Assert.True(result.ObjectTags.ContainsKey("UNIT_A"));
    }

    [Fact]
    public void RoundTrip_EmptyBaseline_ObjectTagsEmpty()
    {
        var result = Deserialize(BaselineSerializer.Serialize(BaselineIndex.Empty));

        Assert.Empty(result.ObjectTags);
    }

    // ── SchemaVersion ────────────────────────────────────────────────────────

    [Fact]
    public void Deserialize_WrongSchemaVersion_ReturnsNull()
    {
        var dto = new SerializedBaseline { SchemaVersion = SerializedBaseline.CurrentSchemaVersion + 99 };
        var bytes = SerializeRawDto(dto);

        var result = BaselineSerializer.Deserialize(bytes);

        Assert.Null(result);
    }

    [Fact]
    public void Deserialize_DefaultSchemaVersion_TreatedAsPreVersioningFormat_ReturnsNull()
    {
        // A dto built without ever touching SchemaVersion simulates a baseline written by code that
        // predates the field's existence - MessagePack defaults an unset trailing key to 0 on read,
        // which must never equal CurrentSchemaVersion (bumped to a nonzero value for exactly this).
        var dto = new SerializedBaseline();
        var bytes = SerializeRawDto(dto);

        var result = BaselineSerializer.Deserialize(bytes);

        Assert.Null(result);
    }

    [Fact]
    public void Deserialize_CorruptData_ReturnsNull()
    {
        var result = BaselineSerializer.Deserialize([0x00, 0x01, 0x02, 0x03]);

        Assert.Null(result);
    }

    [Fact]
    public void Deserialize_EmptyArray_ReturnsNull()
    {
        var result = BaselineSerializer.Deserialize([]);

        Assert.Null(result);
    }

    // ── a baseline this server did not write ─────────────────────────────────
    // A baseline comes from a path or an address a setting names, and a workspace may set the path.

    [Fact]
    public void Deserialize_ABaselineThatInflatesPastTheCap_IsRefused_AndOneWithinItIsRead()
    {
        var data = BaselineSerializer.Serialize(BaselineIndex.Empty);

        Assert.NotNull(BaselineSerializer.Deserialize(data, 64 * 1024));
        Assert.Throws<SnapshotTooLargeException>(() => BaselineSerializer.Deserialize(data, 4));
    }

    [Fact]
    public void Deserialize_ABaselineThatDeclaresMoreThanTheCap_IsRefusedBeforeItIsInflated()
    {
        var data = BaselineSerializer.Serialize(BaselineIndex.Empty);
        BinaryPrimitives.WriteUInt32LittleEndian(data.AsSpan(^4), BaselineSerializer.InflatedCap + 1u);

        Assert.Throws<SnapshotTooLargeException>(() => BaselineSerializer.Deserialize(data));
    }

    [Fact]
    public void SerializeOver_APreviousFileTooLargeToRead_IsANewBuild()
    {
        var previous = BaselineSerializer.Serialize(BaselineIndex.Empty);
        BinaryPrimitives.WriteUInt32LittleEndian(previous.AsSpan(^4), BaselineSerializer.InflatedCap + 1u);

        var written = BaselineSerializer.SerializeOver(BaselineIndex.Empty, previous);

        Assert.NotNull(BaselineSerializer.Deserialize(written));
    }

    // ── Reproducible output ──────────────────────────────────────────────────

    // Sets and maps enumerate in hash order, which .NET randomises per process: written that way, two
    // builds of the same game differ in every byte. Written in ordinal order, they are one file.
    [Fact]
    public void Serialize_WritesEverySetAndMapInOrdinalOrder()
    {
        string[] names = ["zeta", "Alpha", "mike", "bravo", "Yankee", "charlie", "x_ray", "delta", "kilo", "echo"];
        var map = names.ToImmutableDictionary(n => n, n => ImmutableArray.Create(n), StringComparer.OrdinalIgnoreCase);
        var baseline = new BaselineIndex(
            names.Select(n => Symbol(n, new UnknownOrigin("engine")))
                .ToImmutableDictionary(s => s.Id, s => ImmutableArray.Create(s)),
            TestDate, "hash", map, map)
        {
            AssetFiles = names.ToImmutableHashSet(StringComparer.OrdinalIgnoreCase),
            ModelBones = map,
            ModelTextures = map,
            ModelProxies = map,
            RegistryLists = map,
            ModelParts = names.ToImmutableDictionary(n => n, _ => ImmutableArray<ModelPart>.Empty,
                StringComparer.OrdinalIgnoreCase),
            ParticleSystems = names.ToImmutableHashSet(StringComparer.OrdinalIgnoreCase),
            GroupMemberships = names.ToImmutableDictionary(n => n, _ => ImmutableArray<GroupMembership>.Empty,
                StringComparer.OrdinalIgnoreCase),
            ObjectTags = names.ToImmutableDictionary(n => n, _ => ImmutableArray<BaselineTag>.Empty,
                StringComparer.OrdinalIgnoreCase)
        };
        var sorted = names.Order(StringComparer.Ordinal).ToArray();

        var dto = RawDto(BaselineSerializer.Serialize(baseline));

        Assert.Equal(sorted, dto.Symbols.Select(s => s.Id));
        Assert.Equal(sorted, dto.AssetFiles);
        Assert.Equal(sorted, dto.ParticleSystems);
        Assert.Equal(sorted, dto.GroupMemberships.Select(g => g.GroupKey));
        Assert.Equal(sorted, dto.ObjectTags.Select(t => t.Name));
        Assert.Equal(sorted, dto.ModelParts.Select(p => p.Name));
        foreach (var entries in new[]
                 {
                     dto.DynamicEnumValues, dto.FileTypeMap, dto.ModelBones,
                     dto.ModelTextures, dto.ModelProxies, dto.RegistryLists
                 })
            Assert.Equal(sorted, entries.Select(e => e.Name));
    }

    // A rebuild that changes nothing changes no byte: the file it would replace is kept, build time
    // included, so the manifest hash says "unchanged" and the repository shows no diff.
    [Fact]
    public void SerializeOver_TheSameContent_KeepsThePreviousFile()
    {
        var symbol = Symbol("UNIT_A", new UnknownOrigin("engine"));
        var previous = BaselineSerializer.Serialize(Baseline(symbol));

        var written = BaselineSerializer.SerializeOver(Baseline(symbol) with { BuiltAt = TestDate.AddDays(1) },
            previous);

        Assert.Equal(previous, written);
    }

    [Fact]
    public void SerializeOver_ChangedContent_IsANewBuild()
    {
        var previous = BaselineSerializer.Serialize(Baseline(Symbol("UNIT_A", new UnknownOrigin("engine"))));
        var later = TestDate.AddDays(1);

        var written = BaselineSerializer.SerializeOver(
            Baseline(Symbol("UNIT_B", new UnknownOrigin("engine"))) with { BuiltAt = later }, previous);

        Assert.Equal(later, Deserialize(written).BuiltAt);
        Assert.Contains("UNIT_B", Deserialize(written).Symbols.Keys);
    }

    [Fact]
    public void SerializeOver_NoOrUnreadablePreviousFile_IsANewBuild()
    {
        var baseline = Baseline(Symbol("UNIT_A", new UnknownOrigin("engine")));

        Assert.Equal(BaselineSerializer.Serialize(baseline), BaselineSerializer.SerializeOver(baseline, null));
        Assert.Equal(BaselineSerializer.Serialize(baseline), BaselineSerializer.SerializeOver(baseline, [1, 2, 3]));
    }

    // ── helpers ───────────────────────────────────────────────────────────────

    private const int UnreadSlot = 4;

    /// <summary>The file's top level as MessagePack holds it, one value per key.</summary>
    private static object?[] Slots(byte[] data)
    {
        using var gz = new GZipStream(new MemoryStream(data), CompressionMode.Decompress);
        using var raw = new MemoryStream();
        gz.CopyTo(raw);
        return MessagePackSerializer.Deserialize<object?[]>(raw.ToArray());
    }

    private static byte[] Zipped(object?[] slots)
    {
        using var data = new MemoryStream();
        using (var gz = new GZipStream(data, CompressionLevel.Optimal))
        {
            gz.Write(MessagePackSerializer.Serialize(slots));
        }

        return data.ToArray();
    }

    private static SerializedBaseline RawDto(byte[] data)
    {
        using var gz = new GZipStream(new MemoryStream(data), CompressionMode.Decompress);
        using var raw = new MemoryStream();
        gz.CopyTo(raw);
        return MessagePackSerializer.Deserialize<SerializedBaseline>(raw.ToArray());
    }

    private static BaselineIndex Baseline(params GameSymbol[] symbols)
    {
        return new BaselineIndex(
            symbols.GroupBy(s => s.Id).ToImmutableDictionary(g => g.Key, g => g.ToImmutableArray()), TestDate, "hash",
            ImmutableDictionary<string, ImmutableArray<string>>.Empty,
            ImmutableDictionary<string, ImmutableArray<string>>.Empty);
    }

    private static BaselineIndex Deserialize(byte[] data)
    {
        var result = BaselineSerializer.Deserialize(data);
        Assert.NotNull(result);
        return result;
    }

    private static byte[] SerializeRawDto(SerializedBaseline dto)
    {
        var msgpack = MessagePackSerializer.Serialize(dto);
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.Optimal))
        {
            gz.Write(msgpack);
        }

        return ms.ToArray();
    }
}

/// <summary>
///     <see cref="GameSymbol" /> as it was written before it carried behaviours: the same keys 0 to
///     5 and nothing after them. Serialising this and reading it back as a <c>GameSymbol</c> is how
///     the additive promise is checked, since the real record can no longer produce the old shape.
/// </summary>
[MessagePackObject]
public sealed class LegacyGameSymbol
{
    [Key(0)] public string Id { get; set; } = string.Empty;
    [Key(1)] public GameSymbolKind Kind { get; set; }
    [Key(2)] public string? TypeName { get; set; }
    [Key(3)] public SymbolOrigin Origin { get; set; } = new UnknownOrigin("test");
    [Key(4)] public string? Description { get; set; }
    [Key(5)] public string? VariantBaseId { get; set; }
}