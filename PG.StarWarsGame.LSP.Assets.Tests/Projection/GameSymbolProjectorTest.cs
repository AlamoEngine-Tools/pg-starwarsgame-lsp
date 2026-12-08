// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.Files.XML;
using PG.StarWarsGame.LSP.Assets.Projection;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Assets.Tests.Projection;

public sealed class GameSymbolProjectorTest
{
    private static readonly FakeSchemaProvider Schema = SchemaWithTypes(
        "CombatBonusAbility", "SFXEvent", "GameObjectType", "SpawnAbility");

    // ── Singletons ───────────────────────────────────────────────────────────

    private static readonly FakeSchemaProvider SchemaWithSingleton = SchemaWithTypes(
        "CombatBonusAbility", "SFXEvent", "GameObjectType", "GameConstants");

    /// <summary>A schema that knows these object types by name and nothing else.</summary>
    private static FakeSchemaProvider SchemaWithTypes(params string[] typeNames)
    {
        var builder = new SchemaProviderBuilder();
        foreach (var name in typeNames)
            builder.WithObjectType(new GameObjectTypeDefinition { TypeName = name });
        return builder.Build();
    }

    private static GameSymbolProjector Build()
    {
        return new GameSymbolProjector(Schema);
    }

    private static ProjectableEntry Entry(string name, string classification, string xmlFile = "DATA\\XML\\UNITS.XML",
        int? line = 5)
    {
        return new ProjectableEntry(name, classification, new XmlLocationInfo(xmlFile, line));
    }

    /// <summary>The one definition of <paramref name="id" />, failing when the id names several types.</summary>
    private static GameSymbol Only(BaselineIndex result, string id)
    {
        return Assert.Single(result.Symbols[id]);
    }

    // ── Empty ─────────────────────────────────────────────────────────────────

    [Fact]
    public void Project_NoEntries_ReturnsEmptySymbols()
    {
        var result = Build().Project([], [], "hash");
        Assert.Empty(result.Symbols);
    }

    // ── Behaviours ───────────────────────────────────────────────────────────
    //
    // The baseline is where most objects a mod references live, so kind-filtered completion is
    // blank for all of them unless the projector carries the same behaviour tokens the workspace
    // parser does. Tags are already captured here for the variant tag tree, so the source is at
    // hand and no new engine data is needed.

    [Fact]
    public void Project_Object_CarriesItsBehaviourTokens()
    {
        var entry = Entry("CORUSCANT", "PLANET") with
        {
            Tags =
            [
                new BaselineTag("Behavior", "PLANET, PRODUCTION", "<Behavior>PLANET, PRODUCTION</Behavior>", 1),
                new BaselineTag("SpaceBehavior", "SELECTABLE", "<SpaceBehavior>SELECTABLE</SpaceBehavior>", 2),
                new BaselineTag("Max_Health", "100", "<Max_Health>100</Max_Health>", 3)
            ]
        };

        var result = Build().Project([entry], [], "hash");

        Assert.Equal(["PLANET", "PRODUCTION", "SELECTABLE"], Only(result, "CORUSCANT").Behaviors!);
    }

    [Fact]
    public void Project_ObjectWithoutBehaviourTags_CarriesNone()
    {
        var entry = Entry("MY_UNIT", "MY_CUSTOM_UNIT_TYPE") with
        {
            Tags = [new BaselineTag("Max_Health", "100", "<Max_Health>100</Max_Health>", 1)]
        };

        var result = Build().Project([entry], [], "hash");

        Assert.Null(Only(result, "MY_UNIT").Behaviors);
    }

    // The facts reader supplies a shipped object's affiliation and variant base (#286): no tag tree
    // is captured for game objects, so the projector takes them from the entry.
    [Fact]
    public void Project_Object_CarriesTheAffiliationAndVariantBaseOfItsEntry()
    {
        var entry = Entry("ELITE_TROOPER", "INFANTRY") with
        {
            Affiliation = ["Empire"], VariantBaseId = "TROOPER"
        };

        var symbol = Only(Build().Project([entry], [], "hash"), "ELITE_TROOPER");

        Assert.Equal(["Empire"], symbol.Affiliation!);
        Assert.Equal("TROOPER", symbol.VariantBaseId);
    }

    // The facts reader supplies a shipped squadron's lists (#347), as it does the affiliation.
    [Fact]
    public void Project_Object_CarriesTheMemberListsOfItsEntry()
    {
        var entry = Entry("REBEL_X_WING_SQUADRON", "SPACE_UNIT") with
        {
            MemberLists = new Dictionary<string, string[]> { ["Squadron_Units"] = ["X_Wing"] }
        };

        var symbol = Only(Build().Project([entry], [], "hash"), "REBEL_X_WING_SQUADRON");

        Assert.Equal(["X_Wing"], symbol.MemberList("Squadron_Units")!);
    }

    // ── TypeName assignment ────────────────────────────────────────────────────

    [Fact]
    public void Project_KnownClassification_AssignsSchemaTypeName()
    {
        var entry = Entry("FOO_ABILITY", "COMBAT_BONUS_ABILITY");
        var result = Build().Project([entry], [], "hash");

        Assert.Equal("CombatBonusAbility", Only(result, "FOO_ABILITY").TypeName);
    }

    [Fact]
    public void Project_UnknownClassification_FallsBackToGameObjectType()
    {
        var entry = Entry("MY_UNIT", "MY_CUSTOM_UNIT_TYPE");
        var result = Build().Project([entry], [], "hash");

        Assert.Equal("GameObjectType", Only(result, "MY_UNIT").TypeName);
    }

    [Fact]
    public void Project_SfxEvent_TypeNameIsSFXEvent()
    {
        var entry = Entry("EXPLOSION_01", "SFXEVENT");
        var result = Build().Project([], [entry], "hash");

        Assert.Equal("SFXEvent", Only(result, "EXPLOSION_01").TypeName);
        Assert.Equal(GameSymbolKind.XmlObject, Only(result, "EXPLOSION_01").Kind);
    }

    [Fact]
    public void Project_MusicEvent_TypeNameIsMusicEvent()
    {
        var entry = Entry("MAIN_THEME", "MUSIC_EVENT");
        var result = Build().Project([], [], "hash", [entry]);

        Assert.Equal("MusicEvent", Only(result, "MAIN_THEME").TypeName);
        Assert.Equal(GameSymbolKind.XmlObject, Only(result, "MAIN_THEME").Kind);
    }

    [Fact]
    public void Project_NoMusicEventsArgument_DoesNotThrow_AndProjectsNoMusicEventSymbols()
    {
        var result = Build().Project([], [], "hash");

        Assert.Empty(result.Symbols);
    }

    [Fact]
    public void Project_MusicEventWithTags_PopulatesObjectTags()
    {
        var entry = new ProjectableEntry("MAIN_THEME", "MUSIC_EVENT",
            new XmlLocationInfo("DATA\\XML\\MUSICEVENTS.XML", 5), [Tag("Volume_Percent", "70")]);
        var result = Build().Project([], [], "hash", [entry]);

        Assert.True(result.ObjectTags.ContainsKey("MAIN_THEME"));
        Assert.Contains(result.ObjectTags["MAIN_THEME"], t => t.TagName == "Volume_Percent" && t.Value == "70");
    }

    [Fact]
    public void Project_ShadowBlobMaterial_TypeNameIsShadowBlobMaterial()
    {
        var entry = Entry("Generic_Shadow", "SHADOW_BLOB_MATERIAL",
            "DATA\\XML\\SHADOWBLOBMATERIALS.XML");
        var result = Build().Project([], [], "hash", shadowBlobMaterials: [entry]);

        Assert.Equal("ShadowBlobMaterial", Only(result, "Generic_Shadow").TypeName);
        Assert.Equal(GameSymbolKind.XmlObject, Only(result, "Generic_Shadow").Kind);
    }

    [Fact]
    public void Project_ShadowBlobMaterial_CarriesLocation()
    {
        var entry = new ProjectableEntry("Generic_Shadow", "SHADOW_BLOB_MATERIAL",
            new XmlLocationInfo("DATA\\XML\\SHADOWBLOBMATERIALS.XML", 27));
        var result = Build().Project([], [], "hash", shadowBlobMaterials: [entry]);

        var origin = Assert.IsType<FileOrigin>(Only(result, "Generic_Shadow").Origin);
        Assert.Contains("SHADOWBLOBMATERIALS", origin.Uri, StringComparison.OrdinalIgnoreCase);
    }

    // ── Factions ───────────────────────────────────────────────────────────────

    // The engine keeps factions in a manager of their own that PG.StarWarsGame.Engine does not
    // expose, so until 2026-11-07 no baseline carried one and vanilla's Rebel and Empire resolved
    // nowhere a mod shipped no Factions.xml of its own.
    [Fact]
    public void Project_Faction_TypeNameIsFaction()
    {
        var entry = Entry("Rebel", "FACTION", "DATA\\XML\\FACTIONS.XML", 8);
        var result = Build().Project([], [], "hash", factions: [entry]);

        var symbol = Only(result, "Rebel");
        Assert.Equal("Faction", symbol.TypeName);
        Assert.Equal(GameSymbolKind.XmlObject, symbol.Kind);
        var origin = Assert.IsType<FileOrigin>(symbol.Origin);
        Assert.Contains("FACTIONS", origin.Uri, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(8, origin.Line);
    }

    // The shipped game names a faction and a game object alike - Sarlacc is in GROUNDINDIGENOUS.XML
    // and in FACTIONS.XML - and each type is an id space of its own: both are carried under the one
    // id, the object first, which is what a bare id resolves to.
    [Fact]
    public void Project_FactionNamedLikeAGameObject_CarriesBothUnderOneId()
    {
        var unit = Entry("Sarlacc", "GROUND_INDIGENOUS", "DATA\\XML\\GROUNDINDIGENOUS.XML");
        var faction = Entry("Sarlacc", "FACTION", "DATA\\XML\\FACTIONS.XML");
        var result = Build().Project([unit], [], "hash", factions: [faction]);

        Assert.Equal(["GameObjectType", "Faction"], result.Symbols["Sarlacc"].Select(s => s.TypeName));
    }

    // Within one type an id is one object, as the engine's managers keep it: the later definition
    // replaces the earlier rather than sitting beside it.
    [Fact]
    public void Project_TwoDefinitionsOfOneIdAndType_KeepsTheLater()
    {
        var first = Entry("MY_UNIT", "SPACE_UNIT", "DATA\\XML\\A.XML", 1);
        var second = Entry("MY_UNIT", "SPACE_UNIT", "DATA\\XML\\B.XML", 2);
        var result = Build().Project([first, second], [], "hash");

        var origin = Assert.IsType<FileOrigin>(Only(result, "MY_UNIT").Origin);
        Assert.Contains("B.XML", origin.Uri, StringComparison.OrdinalIgnoreCase);
    }

    // ── Symbol fields ──────────────────────────────────────────────────────────

    [Fact]
    public void Project_Symbol_HasCorrectIdAndKind()
    {
        var entry = Entry("UNIT_ALPHA", "COMBAT_BONUS_ABILITY");
        var result = Build().Project([entry], [], "hash");

        var sym = Only(result, "UNIT_ALPHA");
        Assert.Equal("UNIT_ALPHA", sym.Id);
        Assert.Equal(GameSymbolKind.XmlObject, sym.Kind);
        Assert.Null(sym.Description);
    }

    // ── Origin resolution ─────────────────────────────────────────────────────

    [Fact]
    public void Project_NonEmptyXmlFile_ProducesFileOrigin()
    {
        var entry = Entry("OBJ_A", "SPAWN_ABILITY", "DATA\\XML\\ABILITIES.XML", 42);
        var result = Build().Project([entry], [], "hash");

        var origin = Assert.IsType<FileOrigin>(Only(result, "OBJ_A").Origin);
        Assert.Equal("DATA\\XML\\ABILITIES.XML", origin.Uri);
        Assert.Equal(42, origin.Line);
    }

    [Fact]
    public void Project_EmptyXmlFile_ProducesUnknownOrigin()
    {
        var entry = Entry("OBJ_B", "SPAWN_ABILITY", "", null);
        var result = Build().Project([entry], [], "hash");

        Assert.IsType<UnknownOrigin>(Only(result, "OBJ_B").Origin);
    }

    [Fact]
    public void Project_NullLine_FileOriginLineIsZero()
    {
        var entry = Entry("OBJ_C", "SPAWN_ABILITY", "DATA\\XML\\X.XML", null);
        var result = Build().Project([entry], [], "hash");

        var origin = Assert.IsType<FileOrigin>(Only(result, "OBJ_C").Origin);
        Assert.Equal(0, origin.Line);
    }

    // ── Multiple entries ──────────────────────────────────────────────────────

    [Fact]
    public void Project_MultipleEntries_AllSymbolsPresent()
    {
        var objs = new[] { Entry("A", "COMBAT_BONUS_ABILITY"), Entry("B", "SPAWN_ABILITY") };
        var sfx = new[] { Entry("SFX_X", "SFXEVENT") };
        var result = Build().Project(objs, sfx, "hash");

        Assert.Equal(3, result.Symbols.Count);
        Assert.True(result.Symbols.ContainsKey("A"));
        Assert.True(result.Symbols.ContainsKey("B"));
        Assert.True(result.Symbols.ContainsKey("SFX_X"));
    }

    // ── SourceManifestHash ────────────────────────────────────────────────────

    [Fact]
    public void Project_SourceManifestHash_StoredInBaseline()
    {
        var result = Build().Project([], [], "abc123");
        Assert.Equal("abc123", result.SourceManifestHash);
    }

    // ── Object tag trees (variant inheritance support) ───────────────────────

    private static BaselineTag Tag(string name, string value)
    {
        return new BaselineTag(name, value, $"<{name}>{value}</{name}>", 0);
    }

    private static ProjectableEntry EntryWithTags(string name, string classification, params BaselineTag[] tags)
    {
        return new ProjectableEntry(name, classification, new XmlLocationInfo("DATA\\XML\\UNITS.XML", 5), tags);
    }

    [Fact]
    public void Project_EntryWithTags_PopulatesObjectTags()
    {
        var entry = EntryWithTags("UNIT_A", "COMBAT_BONUS_ABILITY",
            Tag("Max_Health", "100"), Tag("Mass", "5"));
        var result = Build().Project([entry], [], "hash");

        Assert.True(result.ObjectTags.ContainsKey("UNIT_A"));
        Assert.Equal(2, result.ObjectTags["UNIT_A"].Length);
        Assert.Contains(result.ObjectTags["UNIT_A"], t => t.TagName == "Max_Health" && t.Value == "100");
    }

    [Fact]
    public void Project_EntryWithoutTags_NoObjectTagsEntry()
    {
        var entry = Entry("UNIT_B", "COMBAT_BONUS_ABILITY");
        var result = Build().Project([entry], [], "hash");

        Assert.False(result.ObjectTags.ContainsKey("UNIT_B"));
    }

    [Fact]
    public void Project_VariantTag_SetsVariantBaseIdOnSymbol()
    {
        var schema = new SchemaProviderBuilder()
            .WithObjectType(new GameObjectTypeDefinition { TypeName = "CombatBonusAbility" })
            .WithTag(new XmlTagDefinition
            {
                Tag = "Variant_Of_Existing_Type", ValueType = XmlValueType.TypeReference,
                ReferenceKind = ReferenceKind.XmlObject, SemanticType = TagSemanticType.VariantParent
            })
            .Build();
        var projector = new GameSymbolProjector(schema);

        var entry = EntryWithTags("VARIANT_A", "COMBAT_BONUS_ABILITY",
            Tag("Variant_Of_Existing_Type", "BASE_OBJ"));
        var result = projector.Project([entry], [], "hash");

        Assert.Equal("BASE_OBJ", Only(result, "VARIANT_A").VariantBaseId);
    }

    [Fact]
    public void Project_NonVariantEntry_VariantBaseIdNull()
    {
        var entry = EntryWithTags("UNIT_C", "COMBAT_BONUS_ABILITY", Tag("Max_Health", "100"));
        var result = Build().Project([entry], [], "hash");

        Assert.Null(Only(result, "UNIT_C").VariantBaseId);
    }

    // ── Dynamic enum extraction is delegated to DynamicEnumExtractor ──────────

    [Fact]
    public void Project_AlwaysReturnsEmptyDynamicAndHardcodedEnums()
    {
        var result = Build().Project([], [], "hash");
        Assert.Empty(result.DynamicEnumValues);
        Assert.Empty(result.HardcodedEnumValues);
    }

    private static ProjectableEntry Singleton(params BaselineTag[] tags)
    {
        return new ProjectableEntry("GameConstants", "GameConstants",
            new XmlLocationInfo("DATA\\XML\\GAMECONSTANTS.XML", 1), tags);
    }

    /// <summary>
    ///     A singleton is indexed under its own type name, matching what the workspace parser does,
    ///     so a mod that ships no GameConstants.xml still resolves the base game's values.
    /// </summary>
    [Fact]
    public void Project_Singleton_IsIndexedUnderItsTypeName()
    {
        var result = new GameSymbolProjector(SchemaWithSingleton)
            .Project([], [], "hash", singletons: [Singleton(Tag("Credits_Per_CP", "50"))]);

        var sym = Only(result, "GameConstants");
        Assert.Equal("GameConstants", sym.Id);
        Assert.Equal("GameConstants", sym.TypeName);
        Assert.Equal(GameSymbolKind.XmlObject, sym.Kind);
    }

    /// <summary>
    ///     The TAGS are the point - a symbol with no tags would leave every value in the file
    ///     exactly as unreachable as before.
    /// </summary>
    [Fact]
    public void Project_Singleton_CarriesItsTagsIntoObjectTags()
    {
        var result = new GameSymbolProjector(SchemaWithSingleton).Project([], [], "hash",
            singletons:
            [
                Singleton(
                    Tag("ShipNameTextFiles", "Star_Destroyer, Data\\SD.txt"),
                    Tag("Credits_Per_CP", "50"))
            ]);

        var tags = result.ObjectTags["GameConstants"];
        Assert.Contains(tags, t => t.TagName == "ShipNameTextFiles");
        Assert.Contains(tags, t => t.TagName == "Credits_Per_CP");
    }

    /// <summary>
    ///     The classification IS the type name for a singleton - it must not go through the
    ///     PascalCase/underscore conversion that named objects use, which would mangle it.
    /// </summary>
    [Fact]
    public void Project_Singleton_TypeNameIsNotPutThroughClassificationConversion()
    {
        var result = new GameSymbolProjector(SchemaWithSingleton)
            .Project([], [], "hash", singletons: [Singleton(Tag("A", "1"))]);

        Assert.Equal("GameConstants", Only(result, "GameConstants").TypeName);
        Assert.False(result.Symbols.ContainsKey("GAME_CONSTANTS"));
    }

    [Fact]
    public void Project_NoSingletons_LeavesTheBaselineUnchanged()
    {
        var result = Build().Project([], [], "hash");
        Assert.Empty(result.Symbols);
        Assert.Empty(result.ObjectTags);
    }
}