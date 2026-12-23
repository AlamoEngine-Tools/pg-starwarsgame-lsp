// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Xml.Parsing;
using PG.StarWarsGame.LSP.Xml.Tests.Fakes;

namespace PG.StarWarsGame.LSP.Xml.Tests.Parsing;

public sealed class XmlGameDocumentParserTest
{
    // ── helpers / fakes ──────────────────────────────────────────────────────

    private static XmlGameDocumentParser Build(FakeSchemaProvider? schema = null,
        FakeFileTypeRegistry? registry = null)
    {
        return new XmlGameDocumentParser(new FileHelper(new MockFileSystem()),
            schema ?? new SchemaProviderBuilder().Build(),
            registry ?? new FakeFileTypeRegistry(),
            NullLogger<XmlGameDocumentParser>.Instance, TestParseCache.For(new FakeGameWorkspaceHost()),
            new AllowAllEaWContext());
    }

    private static GameObjectTypeDefinition Type(string name, string? nameTag = "Name")
    {
        return new GameObjectTypeDefinition { TypeName = name, NameTag = nameTag };
    }

    private static XmlTagDefinition RefTag(string tag, string referenceType)
    {
        return new XmlTagDefinition
        {
            Tag = tag,
            ValueType = XmlValueType.NameReference,
            ReferenceKind = ReferenceKind.XmlObject,
            ObjectType = new GameObjectTypeDefinition { TypeName = referenceType }
        };
    }

    private static XmlTagDefinition ListRefTag(
        string tag, string referenceType,
        XmlValueType valueType = XmlValueType.GameObjectTypeReferenceList,
        TagSemanticType semanticType = TagSemanticType.Default)
    {
        return new XmlTagDefinition
        {
            Tag = tag,
            ValueType = valueType,
            ReferenceKind = ReferenceKind.XmlObject,
            ObjectType = new GameObjectTypeDefinition { TypeName = referenceType },
            SemanticType = semanticType
        };
    }

    private static XmlTagDefinition PlainTag(string tag)
    {
        return new XmlTagDefinition { Tag = tag, ValueType = XmlValueType.Float };
    }

    private static XmlTagDefinition WorkspaceFileTag(string tag, string referenceType,
        TagSemanticType semanticType = TagSemanticType.Default,
        XmlValueType valueType = XmlValueType.NameReference)
    {
        return new XmlTagDefinition
        {
            Tag = tag,
            ValueType = valueType,
            ReferenceKind = ReferenceKind.WorkspaceFile,
            ReferenceTypeName = referenceType,
            SemanticType = semanticType
        };
    }

    private static XmlTagDefinition VariantTag()
    {
        return new XmlTagDefinition
        {
            Tag = "Variant_Of_Existing_Type",
            ValueType = XmlValueType.TypeReference,
            ReferenceKind = ReferenceKind.XmlObject,
            SemanticType = TagSemanticType.VariantParent,
            ObjectType = new GameObjectTypeDefinition { TypeName = "GameObjectType" }
        };
    }

    // ── workspaceFile references (plot manifests / threads / lua scripts) ────

    [Fact]
    public async Task WorkspaceFileTag_SingleValue_EmitsReferenceKeyedByReferenceType()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(WorkspaceFileTag("Empire_Story_Name", "StoryPlotManifest"));

        var index = await Build(schema).ParseAsync("file:///c.xml", "<Campaigns><Campaign Name=\"T\">\n" +
                                                                    "<Empire_Story_Name>Story_Plots_Campaign_Empire.xml</Empire_Story_Name>\n" +
                                                                    "</Campaign></Campaigns>", 1,
            TestContext.Current.CancellationToken);

        var reference = Assert.Single(index.References, r => r.ExpectedKind == GameSymbolKind.WorkspaceFile);
        Assert.Equal("storyplotmanifest:story_plots_campaign_empire.xml", reference.TargetId);
        Assert.Equal("StoryPlotManifest", reference.ExpectedTypeName);
        Assert.Equal(1, reference.Line);
        Assert.Equal("<Empire_Story_Name>".Length, reference.Column);
        Assert.Equal("Story_Plots_Campaign_Empire.xml".Length, reference.Length);
    }

    /// <summary>
    ///     <c>Debug_Hot_Key_Load_Map_Script</c>, the tag that had no <c>referenceKind</c> at all.
    /// </summary>
    /// <remarks>
    ///     Every other workspaceFile tag in the schema is a <c>NameReference</c>; this one is a
    ///     <c>TypeReferenceList</c>, like the <c>mapFile</c> sibling it sits beside. That made it
    ///     worth pinning rather than assuming: emission dispatches on the reference KIND, not on
    ///     the value type, so declaring the kind is genuinely all it takes - and the vanilla value
    ///     carries surrounding whitespace, which the range has to exclude.
    /// </remarks>
    [Fact]
    public async Task WorkspaceFileTag_OnATypeReferenceList_StillEmitsTheReference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(WorkspaceFileTag("Debug_Hot_Key_Load_Map_Script", "StoryPlotManifest",
            valueType: XmlValueType.TypeReferenceList));

        var index = await Build(schema).ParseAsync("file:///gc.xml", "<GameConstants>\n" +
                                                                     "<Debug_Hot_Key_Load_Map_Script> Story_Plots_UM00_CIN_Test.xml </Debug_Hot_Key_Load_Map_Script>\n" +
                                                                     "</GameConstants>", 1,
            TestContext.Current.CancellationToken);

        var reference = Assert.Single(index.References, r => r.ExpectedKind == GameSymbolKind.WorkspaceFile);
        Assert.Equal("storyplotmanifest:story_plots_um00_cin_test.xml", reference.TargetId);
        Assert.Equal("StoryPlotManifest", reference.ExpectedTypeName);
        // The range must cover the trimmed name, not the padding around it.
        Assert.Equal("<Debug_Hot_Key_Load_Map_Script> ".Length, reference.Column);
        Assert.Equal("Story_Plots_UM00_CIN_Test.xml".Length, reference.Length);
    }

    [Fact]
    public async Task WorkspaceFileTag_SubdirPath_IsNotSplitOnSeparators()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(WorkspaceFileTag("Active_Plot", "StoryParser"));

        var index = await Build(schema).ParseAsync("file:///m.xml",
            "<Story_Mode_Plots><Active_Plot>Conquests\\Loader\\Story_Plots_Loader.xml</Active_Plot></Story_Mode_Plots>",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(index.References, r => r.ExpectedKind == GameSymbolKind.WorkspaceFile);
        Assert.Equal("storyparser:conquests/loader/story_plots_loader.xml", reference.TargetId);
    }

    [Fact]
    public async Task WorkspaceFileTag_LeadingTrailingSpace_RangeCoversTrimmedValue()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(WorkspaceFileTag("Rebel_Story_Name", "StoryPlotManifest"));

        var index = await Build(schema).ParseAsync("file:///c.xml",
            "<Campaign>\n<Rebel_Story_Name> Story_Plots_Rebel.xml </Rebel_Story_Name>\n</Campaign>", 1,
            TestContext.Current.CancellationToken);

        var reference = Assert.Single(index.References, r => r.ExpectedKind == GameSymbolKind.WorkspaceFile);
        Assert.Equal("storyplotmanifest:story_plots_rebel.xml", reference.TargetId);
        Assert.Equal("<Rebel_Story_Name> ".Length, reference.Column);
        Assert.Equal("Story_Plots_Rebel.xml".Length, reference.Length);
    }

    [Fact]
    public async Task WorkspaceFileTag_FactionPlotFilePairList_EmitsOddSlotsAsPlotFiles()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(WorkspaceFileTag("Story_Name", "StoryPlotManifest",
            TagSemanticType.FactionPlotFilePairList));

        var index = await Build(schema).ParseAsync("file:///c.xml",
            "<Campaign>\n<Story_Name>Rebel, Story_Plots_R.xml, Empire, Conquests\\E.xml,</Story_Name>\n</Campaign>", 1,
            TestContext.Current.CancellationToken);

        var refs = index.References.Where(r => r.ExpectedKind == GameSymbolKind.WorkspaceFile).ToList();
        Assert.Equal(
            ["storyplotmanifest:story_plots_r.xml", "storyplotmanifest:conquests/e.xml"],
            refs.Select(r => r.TargetId));
    }

    [Fact]
    public async Task WorkspaceFileTag_FactionPlotFilePairList_EmitsEvenSlotsAsFactionReferences()
    {
        // Without these the faction half of the tuple is invisible: a typo there resolves to no
        // object, is never validated, and offers no go-to. Only the plot half was ever indexed.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(WorkspaceFileTag("Story_Name", "StoryPlotManifest",
            TagSemanticType.FactionPlotFilePairList));

        var index = await Build(schema).ParseAsync("file:///c.xml",
            "<Campaign>\n<Story_Name>Rebel, Story_Plots_R.xml, Empire, Conquests\\E.xml,</Story_Name>\n</Campaign>", 1,
            TestContext.Current.CancellationToken);

        var factions = index.References
            .Where(r => r.ExpectedTypeName == "Faction")
            .ToList();

        Assert.Equal(["Rebel", "Empire"], factions.Select(r => r.TargetId));
        Assert.All(factions, r => Assert.Equal(GameSymbolKind.XmlObject, r.ExpectedKind));
        Assert.Equal("<Story_Name>".Length, factions[0].Column);
        Assert.Equal("Rebel".Length, factions[0].Length);
    }

    [Fact]
    public async Task AiPlayerControl_Pair_EmitsFactionThenAiPlayerTypeReferences()
    {
        // <AI_Player_Control> is "Faction, AIPlayerType" - measured on every one of the 484
        // occurrences in eaw and foc, none of them anything else. Today the tag is a
        // NameReferenceList, so BOTH tokens resolve as bare names: the faction happens to resolve
        // and the AI player never can, which is #141. Slot semantics is what separates them.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(new XmlTagDefinition
        {
            Tag = "AI_Player_Control",
            ValueType = XmlValueType.NameReferenceList,
            ReferenceKind = ReferenceKind.XmlObject,
            ObjectType = new GameObjectTypeDefinition { TypeName = "AIPlayerType" },
            SemanticType = TagSemanticType.FactionAiPlayerPairList
        });

        var index = await Build(schema).ParseAsync("file:///c.xml",
            "<Campaign>\n<AI_Player_Control> Empire, BasicEmpire </AI_Player_Control>\n</Campaign>", 1,
            TestContext.Current.CancellationToken);

        Assert.Equal(["Empire"],
            index.References.Where(r => r.ExpectedTypeName == "Faction").Select(r => r.TargetId));
        Assert.Equal(["BasicEmpire"],
            index.References.Where(r => r.ExpectedTypeName == "AIPlayerType").Select(r => r.TargetId));
    }

    [Fact]
    public async Task AiPlayerControl_Repeated_EmitsBothSlotsOfEveryOccurrence()
    {
        // The tag repeats, one per faction, rather than carrying several pairs in one value.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(new XmlTagDefinition
        {
            Tag = "AI_Player_Control",
            ValueType = XmlValueType.NameReferenceList,
            ReferenceKind = ReferenceKind.XmlObject,
            ObjectType = new GameObjectTypeDefinition { TypeName = "AIPlayerType" },
            SemanticType = TagSemanticType.FactionAiPlayerPairList
        });

        var index = await Build(schema).ParseAsync("file:///c.xml",
            "<Campaign>\n<AI_Player_Control> Empire, BasicEmpire </AI_Player_Control>\n"
            + "<AI_Player_Control> Rebel, BasicRebel </AI_Player_Control>\n</Campaign>", 1,
            TestContext.Current.CancellationToken);

        Assert.Equal(["Empire", "Rebel"],
            index.References.Where(r => r.ExpectedTypeName == "Faction").Select(r => r.TargetId));
        Assert.Equal(["BasicEmpire", "BasicRebel"],
            index.References.Where(r => r.ExpectedTypeName == "AIPlayerType").Select(r => r.TargetId));
    }

    [Fact]
    public async Task WorkspaceFileTag_SingleValued_EmitsNoFactionReference()
    {
        // Rebel_Story_Name names its faction in the TAG, not in the value - the value is only ever
        // the plot file.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(WorkspaceFileTag("Rebel_Story_Name", "StoryPlotManifest"));

        var index = await Build(schema).ParseAsync("file:///c.xml",
            "<Campaign>\n<Rebel_Story_Name>Story_Plots_R.xml</Rebel_Story_Name>\n</Campaign>", 1,
            TestContext.Current.CancellationToken);

        Assert.DoesNotContain(index.References, r => r.ExpectedTypeName == "Faction");
    }

    private static XmlTagDefinition GroupRefTag(string tag, string referenceType)
    {
        return new XmlTagDefinition
        {
            Tag = tag,
            ValueType = XmlValueType.NameReference,
            ReferenceKind = ReferenceKind.XmlObject,
            SemanticType = TagSemanticType.ReferenceGroup,
            ObjectType = new GameObjectTypeDefinition { TypeName = referenceType }
        };
    }

    // ── CanParse ─────────────────────────────────────────────────────────────

    [Fact]
    public void CanParse_Returns_True_For_Xml()
    {
        Assert.True(Build().CanParse(".xml"));
        Assert.True(Build().CanParse(".XML"));
    }

    [Fact]
    public void CanParse_Returns_False_For_Non_Xml()
    {
        Assert.False(Build().CanParse(".lua"));
        Assert.False(Build().CanParse(".txt"));
        Assert.False(Build().CanParse(""));
    }

    // ── symbol extraction ────────────────────────────────────────────────────

    [Fact]
    public async Task ParseAsync_Known_Element_With_Name_Attribute_Emits_Symbol()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("units.xml", ["Unit"]);

        var result = await Build(schema, registry).ParseAsync("file:///units.xml",
            """<GameObjectFiles><Unit Name="UNIT_REBEL"><Max_Health>200</Max_Health></Unit></GameObjectFiles>""", 1,
            TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("UNIT_REBEL", sym.Id);
        Assert.Equal(GameSymbolKind.XmlObject, sym.Kind);
        Assert.Equal("Unit", sym.TypeName);
        Assert.Equal("file:///units.xml", ((FileOrigin)sym.Origin).Uri);
    }

    /// <summary>
    ///     A definition is recorded at its element's line; its column is where the name stands on that line,
    ///     and there is none when the name is written on another.
    /// </summary>
    [Theory]
    [InlineData("<Unit Name=\"UNIT_REBEL\"/>", 12)]
    [InlineData("<Unit name = ' UNIT_REBEL '/>", 15)]
    [InlineData("<Unit\n\tName=\"UNIT_REBEL\"/>", null)]
    public async Task ParseAsync_Definition_ColumnOfItsName(string unit, int? column)
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("units.xml", ["Unit"]);

        var result = await Build(schema, registry).ParseAsync("file:///units.xml",
            $"<GameObjectFiles>\n{unit}\n</GameObjectFiles>", 1, TestContext.Current.CancellationToken);

        var origin = (FileOrigin)Assert.Single(result.Symbols).Origin;
        Assert.Equal(1, origin.Line);
        Assert.Equal(column, origin.Column);
    }

    [Fact]
    public async Task ParseAsync_Unknown_Element_Emits_No_Symbol()
    {
        var result = await Build().ParseAsync("file:///f.xml", """<UnknownType Name="FOO"/>""", 1,
            TestContext.Current.CancellationToken);

        Assert.Empty(result.Symbols);
    }

    /// <summary>
    ///     A singleton type is indexed under its own type name.
    /// </summary>
    /// <remarks>
    ///     This previously emitted NOTHING, on the reasoning that a type with no <c>Name</c>
    ///     attribute has no id to key on. The consequence was that every non-enum value in
    ///     GameConstants - <c>ShipNameTextFiles</c>, the <c>Encyclopedia_*_Offset</c> geometry, the
    ///     <c>Corruption_Encyclopedia_*</c> block - was unreachable through the index, so anything
    ///     needing one had to re-read the file off disk and lose mod layering in the process. A
    ///     singleton has exactly one instance, so its type name IS its id.
    /// </remarks>
    [Fact]
    public async Task ParseAsync_Singleton_Type_With_No_NameTag_Emits_Symbol_Under_Its_Type_Name()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("GameConstants", null)); // singleton: no Name attribute
        var registry = new FakeFileTypeRegistry();
        registry.Register("gameconstants.xml", ["GameConstants"]);

        var result = await Build(schema, registry).ParseAsync("file:///gameconstants.xml",
            "<GameConstants><Credits_Per_CP>50</Credits_Per_CP></GameConstants>", 1,
            TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("GameConstants", sym.Id);
        Assert.Equal(GameSymbolKind.XmlObject, sym.Kind);
        Assert.Equal("GameConstants", sym.TypeName);
        Assert.Equal("file:///gameconstants.xml", ((FileOrigin)sym.Origin).Uri);
    }

    [Fact]
    public async Task ParseAsync_Singleton_Emits_One_Symbol_Not_One_Per_Constant()
    {
        // The children are the constants themselves, not a collection of objects.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("GameConstants", null));
        var registry = new FakeFileTypeRegistry();
        registry.Register("gameconstants.xml", ["GameConstants"]);

        var result = await Build(schema, registry).ParseAsync("file:///gameconstants.xml",
            "<GameConstants><A>1</A><B>2</B><C>3</C></GameConstants>", 1,
            TestContext.Current.CancellationToken);

        Assert.Single(result.Symbols);
    }

    [Fact]
    public async Task ParseAsync_Singleton_Root_Not_Matching_The_Registered_Type_Emits_No_Symbol()
    {
        // Guards against a mistyped registry entry inventing a GameConstants that is not one.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("GameConstants", null));
        var registry = new FakeFileTypeRegistry();
        registry.Register("gameconstants.xml", ["GameConstants"]);

        var result = await Build(schema, registry).ParseAsync("file:///gameconstants.xml",
            "<SomethingElse><Credits_Per_CP>50</Credits_Per_CP></SomethingElse>", 1,
            TestContext.Current.CancellationToken);

        Assert.Empty(result.Symbols);
    }

    [Fact]
    public async Task ParseAsync_Element_With_Missing_Name_Attribute_Emits_No_Symbol()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));

        var result = await Build(schema).ParseAsync("file:///f.xml", "<Unit><Max_Health>200</Max_Health></Unit>", 1,
            TestContext.Current.CancellationToken);

        Assert.Empty(result.Symbols);
    }

    [Fact]
    public async Task ParseAsync_Multiple_Objects_Emits_Multiple_Symbols()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("f.xml", ["Unit"]);

        var result = await Build(schema, registry).ParseAsync("file:///f.xml", """
                                                                               <Units>
                                                                                 <Unit Name="UNIT_A"><Max_Health>100</Max_Health></Unit>
                                                                                 <Unit Name="UNIT_B"><Max_Health>200</Max_Health></Unit>
                                                                               </Units>
                                                                               """, 1,
            TestContext.Current.CancellationToken);

        Assert.Equal(2, result.Symbols.Length);
        Assert.Contains(result.Symbols, s => s.Id == "UNIT_A");
        Assert.Contains(result.Symbols, s => s.Id == "UNIT_B");
    }

    [Fact]
    public async Task ParseAsync_Symbol_TypeName_Matches_Schema_Type()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SFXEvent"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("sfx.xml", ["SFXEvent"]);

        var result = await Build(schema, registry).ParseAsync("file:///sfx.xml",
            """<SFXEvents><SFXEvent Name="SFX_LASER"/></SFXEvents>""", 1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("SFXEvent", sym.TypeName);
    }

    // ── reference extraction ─────────────────────────────────────────────────

    [Fact]
    public async Task ParseAsync_XmlObject_Reference_Tag_Emits_Reference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        schema.Add(RefTag("Spawn_Unit", "Unit"));

        var result = await Build(schema).ParseAsync("file:///f.xml",
            """<Unit Name="UNIT_A"><Spawn_Unit>UNIT_B</Spawn_Unit></Unit>""", 1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("UNIT_B", reference.TargetId);
        Assert.Equal(GameSymbolKind.XmlObject, reference.ExpectedKind);
        Assert.Equal("Unit", reference.ExpectedTypeName);
        Assert.Equal("file:///f.xml", reference.DocumentUri);
    }

    /// <summary>
    ///     A tag that names an object KIND accepts game objects of that kind, so its reference is
    ///     looked up in the game objects' id space - not left to resolve by id alone. What it expects
    ///     stays as before: the kind is judged by behaviour elsewhere.
    /// </summary>
    [Fact]
    public async Task ParseAsync_AKindTypedTag_ReferencesAGameObject()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("GameObjectType"));
        schema.Add(new XmlTagDefinition
        {
            Tag = "Home_Planet",
            ValueType = XmlValueType.NameReference,
            ReferenceKind = ReferenceKind.XmlObject,
            ReferenceTypeName = "Planet",
            Kind = new ObjectKindDefinition { Kind = "Planet", Behaviors = ["PLANET"] }
        });

        var result = await Build(schema).ParseAsync("file:///f.xml",
            """<GameObjectType Name="UNIT_A"><Home_Planet>Sarlacc</Home_Planet></GameObjectType>""", 1,
            TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Null(reference.ExpectedTypeName);
        Assert.Equal("GameObjectType", reference.LookupType);
    }

    // ── (planet, mode) exclusion pairs ────────────────────────────────────────

    // The canonical engine type stays TypeReferenceList; the alternating-slot meaning is a schema
    // refinement via SemanticType, not a value type of its own.
    private static XmlTagDefinition ExclusionTag()
    {
        return new XmlTagDefinition
        {
            Tag = "Autoresolve_Exclusion_Locations",
            ValueType = XmlValueType.TypeReferenceList,
            SemanticType = TagSemanticType.PlanetModePairList,
            ReferenceKind = ReferenceKind.XmlObject,
            ObjectType = new GameObjectTypeDefinition { TypeName = "GameObjectType" }
        };
    }

    [Fact]
    public async Task ParseAsync_PlanetModeExclusionList_EmitsReferencesForPlanetsOnly()
    {
        // "Fondor, land, Geonosis, land" is two (planet, mode) pairs flattened into one list, not
        // four object references - treating the mode tokens as objects would report every one of
        // them as an unresolved reference.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Campaign"));
        schema.Add(ExclusionTag());

        var result = await Build(schema).ParseAsync("file:///c.xml",
            """<Campaign Name="C"><Autoresolve_Exclusion_Locations>Fondor, land, Geonosis, space</Autoresolve_Exclusion_Locations></Campaign>""",
            1, TestContext.Current.CancellationToken);

        Assert.Equal(["Fondor", "Geonosis"], result.References.Select(r => r.TargetId));
        Assert.All(result.References, r => Assert.Equal("GameObjectType", r.ExpectedTypeName));
    }

    [Fact]
    public async Task ParseAsync_PlanetModeExclusionList_ReferenceRangeCoversOnlyThePlanetToken()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Campaign"));
        schema.Add(ExclusionTag());

        const string xml =
            """<Campaign Name="C"><Autoresolve_Exclusion_Locations>Fondor, land</Autoresolve_Exclusion_Locations></Campaign>""";
        var result = await Build(schema).ParseAsync("file:///c.xml", xml, 1,
            TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        var lineText = xml.Split('\n')[reference.Line];
        Assert.Equal("Fondor", lineText.Substring(reference.Column, reference.Length));
    }

    [Fact]
    public async Task ParseAsync_PlanetModeExclusionList_TrailingPlanetWithoutMode_StillEmitsIt()
    {
        // An odd token count is a malformed pair, reported by the diagnostics handler. The parser
        // must still index the planet so go-to keeps working while the author fixes the mode.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Campaign"));
        schema.Add(ExclusionTag());

        var result = await Build(schema).ParseAsync("file:///c.xml",
            """<Campaign Name="C"><Autoresolve_Exclusion_Locations>Fondor, land, Geonosis</Autoresolve_Exclusion_Locations></Campaign>""",
            1, TestContext.Current.CancellationToken);

        Assert.Equal(["Fondor", "Geonosis"], result.References.Select(r => r.TargetId));
    }

    [Fact]
    public async Task ParseAsync_PlanetModeExclusionList_Empty_EmitsNoReference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Campaign"));
        schema.Add(ExclusionTag());

        var result = await Build(schema).ParseAsync("file:///c.xml",
            """<Campaign Name="C"><Autoresolve_Exclusion_Locations>   </Autoresolve_Exclusion_Locations></Campaign>""",
            1, TestContext.Current.CancellationToken);

        Assert.Empty(result.References);
    }

    // ── (key, SFXEvent) tuple tags - #78 ──────────────────────────────────────

    private static XmlTagDefinition TupleSfxTag(string tag, XmlValueType valueType)
    {
        // Deliberately no ReferenceKind: these tags carry none in the real schema, which is why
        // their SFXEvent slot used to be invisible to go-to-definition.
        return new XmlTagDefinition { Tag = tag, ValueType = valueType };
    }

    [Theory]
    [InlineData(XmlValueType.HardPointSfxMap)]
    [InlineData(XmlValueType.AbilitySfxMap)]
    [InlineData(XmlValueType.ConditionalSfxEvent)]
    public async Task ParseAsync_TupleSfxTag_EmitsSfxEventReferenceForSecondSlot(XmlValueType valueType)
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        schema.Add(TupleSfxTag("SFXEvent_Hardpoint_Destroyed", valueType));

        var result = await Build(schema).ParseAsync("file:///f.xml",
            """<Unit Name="UNIT_A"><SFXEvent_Hardpoint_Destroyed> HARD_POINT_WEAPON_LASER, Unit_Lost_Laser </SFXEvent_Hardpoint_Destroyed></Unit>""",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("Unit_Lost_Laser", reference.TargetId);
        Assert.Equal(GameSymbolKind.XmlObject, reference.ExpectedKind);
        Assert.Equal("SFXEvent", reference.ExpectedTypeName);
        Assert.Equal("Unit_Lost_Laser".Length, reference.Length);
    }

    [Theory]
    // The SFXEvent half is legitimately absent in ~424 vanilla occurrences; neither form may
    // produce a reference, or every one of them would raise a bogus unresolved-reference warning.
    [InlineData("DEFEND, ")]
    [InlineData("DEFEND")]
    [InlineData("")]
    public async Task ParseAsync_TupleSfxTag_MissingSecondSlot_EmitsNoReference(string value)
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        schema.Add(TupleSfxTag("SFXEvent_GUI_Toggle_Non_Hero_Ability_On", XmlValueType.AbilitySfxMap));

        var result = await Build(schema).ParseAsync("file:///f.xml",
            $"""<Unit Name="UNIT_A"><SFXEvent_GUI_Toggle_Non_Hero_Ability_On>{value}</SFXEvent_GUI_Toggle_Non_Hero_Ability_On></Unit>""",
            1, TestContext.Current.CancellationToken);

        Assert.Empty(result.References);
    }

    [Fact]
    public async Task ParseAsync_TupleSfxTag_ReferenceRangeCoversOnlyTheSfxToken()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        schema.Add(TupleSfxTag("SFXEvent_Attack_Hardpoint", XmlValueType.HardPointSfxMap));

        const string xml =
            """<Unit Name="UNIT_A"><SFXEvent_Attack_Hardpoint>HARD_POINT_WEAPON_LASER, Unit_HP_LASER</SFXEvent_Attack_Hardpoint></Unit>""";
        var result = await Build(schema).ParseAsync("file:///f.xml", xml, 1,
            TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        var lineText = xml.Split('\n')[reference.Line];
        Assert.Equal("Unit_HP_LASER",
            lineText.Substring(reference.Column, reference.Length));
    }

    // ── typed tuple slots ─────────────────────────────────────────────────────

    /// <summary>
    ///     An object-typed slot is a reference like any other, so it gets hover, go-to, find
    ///     references and rename from the pipeline everything else uses. Before slots, nothing was
    ///     recorded for any TupleList tag at all.
    /// </summary>
    [Fact]
    public async Task ParseAsync_TupleList_RecordsEachObjectSlotAsATypedReference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Faction"));
        schema.Add(Type("MusicEvent"));
        schema.Add(new XmlTagDefinition
        {
            Tag = "Music_Event_List_Ambient", ValueType = XmlValueType.TupleList, MultipleAllowed = true,
            Slots =
            [
                new TupleSlotDefinition { Label = "Context" },
                new TupleSlotDefinition
                {
                    Label = "Music event", ReferenceKind = ReferenceKind.XmlObject, ReferenceTypeName = "MusicEvent",
                    ObjectType = new GameObjectTypeDefinition { TypeName = "MusicEvent" }
                }
            ]
        });

        const string text =
            """<Faction Name="Rebel"><Music_Event_List_Ambient>Space, Rebel_Space_Ambient</Music_Event_List_Ambient></Faction>""";
        var result = await Build(schema).ParseAsync("file:///f.xml", text, 1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References, r => r.TargetId == "Rebel_Space_Ambient");
        Assert.Equal(GameSymbolKind.XmlObject, reference.ExpectedKind);
        Assert.Equal("MusicEvent", reference.ExpectedTypeName);
        Assert.Equal("Rebel_Space_Ambient", text.Substring(reference.Column, reference.Length));
        // The untyped context slot records nothing: it names no object.
        Assert.DoesNotContain(result.References, r => r.TargetId == "Space");
    }

    // ── (damage type, clone) Death_Clone tuple tags ───────────────────────────

    private static XmlTagDefinition DeathCloneTag()
    {
        // Mirrors the real schema: `Death_Clone` carries ValueType DeathCloneSpec and NO
        // ReferenceKind, so neither of its two slots was visible to go-to-definition - the tag the
        // user reached for on a Star Destroyer and found dead.
        return new XmlTagDefinition
        {
            Tag = "Death_Clone", ValueType = XmlValueType.DeathCloneSpec, MultipleAllowed = true
        };
    }

    [Fact]
    public async Task ParseAsync_DeathClone_EmitsObjectReferenceForTheCloneSlot()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SpaceUnit"));
        schema.Add(DeathCloneTag());

        var result = await Build(schema).ParseAsync("file:///u.xml",
            """<SpaceUnit Name="SD"><Death_Clone>Damage_Normal, Star_Destroyer_Death_Clone</Death_Clone></SpaceUnit>""",
            1, TestContext.Current.CancellationToken);

        var clone = Assert.Single(result.References, r => r.ExpectedKind == GameSymbolKind.XmlObject);
        Assert.Equal("Star_Destroyer_Death_Clone", clone.TargetId);

        // By NAME: a death clone is an ordinary GameObjectType and the tag does not narrow it, so
        // pinning a type here would only manufacture mismatches.
        Assert.Null(clone.ExpectedTypeName);
    }

    [Fact]
    public async Task ParseAsync_DeathClone_EmitsEnumReferenceForTheDamageType()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SpaceUnit"));
        schema.Add(DeathCloneTag());

        var result = await Build(schema).ParseAsync("file:///u.xml",
            """<SpaceUnit Name="SD"><Death_Clone>Damage_Normal, Star_Destroyer_Death_Clone</Death_Clone></SpaceUnit>""",
            1, TestContext.Current.CancellationToken);

        Assert.Contains(result.References, r => r.TargetId == "enum:DamageType/Damage_Normal");
    }

    [Fact]
    public async Task ParseAsync_DeathClone_RangeCoversOnlyTheCloneToken()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SpaceUnit"));
        schema.Add(DeathCloneTag());

        const string xml =
            """<SpaceUnit Name="SD"><Death_Clone>Damage_Normal, Star_Destroyer_Death_Clone</Death_Clone></SpaceUnit>""";
        var result = await Build(schema).ParseAsync("file:///u.xml", xml, 1,
            TestContext.Current.CancellationToken);

        var clone = Assert.Single(result.References, r => r.ExpectedKind == GameSymbolKind.XmlObject);

        // One line, so the range indexes straight into it.
        Assert.Equal(0, clone.Line);
        Assert.Equal("Star_Destroyer_Death_Clone",
            xml.Substring(clone.Column, clone.Length));
    }

    [Fact]
    public async Task ParseAsync_DeathClone_WithOnlyOneSlot_RecordsNoCloneReference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SpaceUnit"));
        schema.Add(DeathCloneTag());

        var result = await Build(schema).ParseAsync("file:///u.xml",
            """<SpaceUnit Name="SD"><Death_Clone>Damage_Normal</Death_Clone></SpaceUnit>""",
            1, TestContext.Current.CancellationToken);

        // A half-written row is the handler's diagnostic to make, not a reference to invent.
        Assert.DoesNotContain(result.References, r => r.ExpectedKind == GameSymbolKind.XmlObject);
    }

    // ── (unit, count) UnitSpawnTable tuple tags ───────────────────────────────

    private static XmlTagDefinition UnitSpawnTag(string tag)
    {
        // Mirrors the real schema: Starting/Reserve_Spawned_Units_Tech_* carry ValueType
        // UnitSpawnTable and NO ReferenceKind, which is why slot 0's unit used to be invisible to
        // go-to-definition. ExpectedTypeName stays null so resolution is by-name (any object type),
        // matching the untyped lookup the UnitSpawnTableHandler previously did.
        return new XmlTagDefinition { Tag = tag, ValueType = XmlValueType.UnitSpawnTable };
    }

    [Fact]
    public async Task ParseAsync_UnitSpawnTable_EmitsGameObjectReferenceForFirstSlot()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SpaceStructure"));
        schema.Add(UnitSpawnTag("Starting_Spawned_Units_Tech_0"));

        var result = await Build(schema).ParseAsync("file:///s.xml",
            """<SpaceStructure Name="STARBASE"><Starting_Spawned_Units_Tech_0>StarViper_Squadron, 2</Starting_Spawned_Units_Tech_0></SpaceStructure>""",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("StarViper_Squadron", reference.TargetId);
        Assert.Equal(GameSymbolKind.XmlObject, reference.ExpectedKind);
        Assert.Null(reference.ExpectedTypeName);
        Assert.Equal("StarViper_Squadron".Length, reference.Length);
    }

    [Fact]
    public async Task ParseAsync_UnitSpawnTable_ReferenceRangeCoversOnlyTheUnitToken()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SpaceStructure"));
        schema.Add(UnitSpawnTag("Reserve_Spawned_Units_Tech_3"));

        const string xml =
            """<SpaceStructure Name="STARBASE"><Reserve_Spawned_Units_Tech_3>Skipray_Squadron, -1</Reserve_Spawned_Units_Tech_3></SpaceStructure>""";
        var result = await Build(schema).ParseAsync("file:///s.xml", xml, 1,
            TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        var lineText = xml.Split('\n')[reference.Line];
        Assert.Equal("Skipray_Squadron", lineText.Substring(reference.Column, reference.Length));
    }

    [Fact]
    public async Task ParseAsync_UnitSpawnTable_NoComma_StillEmitsUnitReference()
    {
        // A missing count is a malformed tuple, flagged by UnitSpawnTableHandler. The parser must
        // still index the unit so go-to keeps working while the author adds the count.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SpaceStructure"));
        schema.Add(UnitSpawnTag("Starting_Spawned_Units_Tech_0"));

        var result = await Build(schema).ParseAsync("file:///s.xml",
            """<SpaceStructure Name="STARBASE"><Starting_Spawned_Units_Tech_0>StarViper_Squadron</Starting_Spawned_Units_Tech_0></SpaceStructure>""",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("StarViper_Squadron", reference.TargetId);
    }

    [Theory]
    [InlineData(", 2")]
    [InlineData("   ")]
    [InlineData("")]
    public async Task ParseAsync_UnitSpawnTable_EmptyUnitSlot_EmitsNoReference(string value)
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SpaceStructure"));
        schema.Add(UnitSpawnTag("Starting_Spawned_Units_Tech_0"));

        var result = await Build(schema).ParseAsync("file:///s.xml",
            $"""<SpaceStructure Name="STARBASE"><Starting_Spawned_Units_Tech_0>{value}</Starting_Spawned_Units_Tech_0></SpaceStructure>""",
            1, TestContext.Current.CancellationToken);

        Assert.Empty(result.References);
    }

    // ── Campaign per-faction / force-deployment tuples (A1-A3) ────────────────

    // These tags carry a per-faction/force-deployment ValueType and NO ReferenceKind in the real
    // schema, so their faction and object tokens used to be invisible to go-to-definition. Slots
    // have fixed meaning: faction -> Faction, planet/unit -> GameObjectType, numeric -> not emitted.
    private static XmlTagDefinition TupleTag(string tag, XmlValueType valueType)
    {
        return new XmlTagDefinition { Tag = tag, ValueType = valueType };
    }

    [Fact]
    public async Task ParseAsync_PerFactionPlanet_EmitsFactionThenPlanetReference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Campaign"));
        schema.Add(TupleTag("Home_Location", XmlValueType.PerFactionPlanet));

        var result = await Build(schema).ParseAsync("file:///c.xml",
            """<Campaign Name="C"><Home_Location>Rebel, Dantooine</Home_Location></Campaign>""",
            1, TestContext.Current.CancellationToken);

        Assert.Collection(result.References,
            r =>
            {
                Assert.Equal("Rebel", r.TargetId);
                Assert.Equal(GameSymbolKind.XmlObject, r.ExpectedKind);
                Assert.Equal("Faction", r.ExpectedTypeName);
            },
            r =>
            {
                Assert.Equal("Dantooine", r.TargetId);
                Assert.Equal(GameSymbolKind.XmlObject, r.ExpectedKind);
                Assert.Equal("GameObjectType", r.ExpectedTypeName);
            });
    }

    [Fact]
    public async Task ParseAsync_PerFactionPlanet_ReferenceRangesCoverOnlyTheirTokens()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Campaign"));
        schema.Add(TupleTag("Home_Location", XmlValueType.PerFactionPlanet));

        const string xml =
            """<Campaign Name="C"><Home_Location> Rebel, Dantooine </Home_Location></Campaign>""";
        var result = await Build(schema).ParseAsync("file:///c.xml", xml, 1,
            TestContext.Current.CancellationToken);

        Assert.All(result.References, r =>
        {
            var lineText = xml.Split('\n')[r.Line];
            Assert.Equal(r.TargetId, lineText.Substring(r.Column, r.Length));
        });
    }

    [Theory]
    [InlineData("Starting_Credits")]
    [InlineData("Starting_Tech_Level")]
    [InlineData("Max_Tech_Level")]
    public async Task ParseAsync_PerFactionValue_EmitsFactionReferenceOnly_NotTheNumber(string tag)
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Campaign"));
        schema.Add(TupleTag(tag, XmlValueType.PerFactionValue));

        var result = await Build(schema).ParseAsync("file:///c.xml",
            $"""<Campaign Name="C"><{tag}>Empire, 20000</{tag}></Campaign>""",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("Empire", reference.TargetId);
        Assert.Equal("Faction", reference.ExpectedTypeName);
    }

    [Theory]
    [InlineData("Starting_Forces")]
    [InlineData("Special_Case_Production")]
    public async Task ParseAsync_ForceDeployment_EmitsFactionPlanetUnitTriple(string tag)
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Campaign"));
        schema.Add(TupleTag(tag, XmlValueType.ForceDeploymentList));

        var result = await Build(schema).ParseAsync("file:///c.xml",
            $"""<Campaign Name="C"><{tag}>Empire, Anaxes, Empire_Star_Base_1</{tag}></Campaign>""",
            1, TestContext.Current.CancellationToken);

        Assert.Collection(result.References,
            r => Assert.Equal(("Empire", "Faction"), (r.TargetId, r.ExpectedTypeName)),
            r => Assert.Equal(("Anaxes", "GameObjectType"), (r.TargetId, r.ExpectedTypeName)),
            r => Assert.Equal(("Empire_Star_Base_1", "GameObjectType"), (r.TargetId, r.ExpectedTypeName)));
    }

    [Fact]
    public async Task ParseAsync_MarkupFilename_EmitsFactionSlotOnly_NotTheMarkupFile()
    {
        // "Empire, DefaultGalacticHints": the faction navigates; the AI galactic markup file lives in
        // the unindexed AI tree and must not be emitted (it would be a false unresolved ref).
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Campaign"));
        schema.Add(new XmlTagDefinition
        {
            Tag = "Markup_Filename",
            ValueType = XmlValueType.NameReferenceList,
            SemanticType = TagSemanticType.FactionMarkupPairList
        });

        var result = await Build(schema).ParseAsync("file:///c.xml",
            """<Campaign Name="C"><Markup_Filename>Empire, DefaultGalacticHints</Markup_Filename></Campaign>""",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("Empire", reference.TargetId);
        Assert.Equal("Faction", reference.ExpectedTypeName);
    }

    [Fact]
    public async Task ParseAsync_PlanetValuePair_EmitsThePlanetSlot_NotAFaction()
    {
        // Corruption_Level_Override shares the per-faction reader with Starting_Credits, but the game
        // looks slot 0 up as an object type and requires a planet. Emitting it as a Faction made
        // vanilla's "Endor, 1" an unresolved faction.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Campaign"));
        schema.Add(new XmlTagDefinition
        {
            Tag = "Corruption_Level_Override",
            ValueType = XmlValueType.PerFactionValue,
            ReferenceKind = ReferenceKind.XmlObject,
            ReferenceTypeName = "Planet",
            SemanticType = TagSemanticType.PlanetValuePair
        });

        var result = await Build(schema).ParseAsync("file:///c.xml",
            """<Campaign Name="C"><Corruption_Level_Override>Endor, 1</Corruption_Level_Override></Campaign>""",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("Endor", reference.TargetId);
        Assert.NotEqual("Faction", reference.ExpectedTypeName);
    }

    [Theory]
    [InlineData("Human")]
    [InlineData("HUMAN")]
    public async Task AiPlayerControl_HumanKeyword_EmitsNoAiPlayerReference(string keyword)
    {
        // The game compares the value case-insensitively with "Human" and removes the AI; no
        // AIPlayerType is looked up. Emitting it as one made every human-played faction a "cannot
        // check this type" notice.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(new XmlTagDefinition
        {
            Tag = "AI_Player_Control",
            ValueType = XmlValueType.NameReferenceList,
            ReferenceKind = ReferenceKind.XmlObject,
            ObjectType = new GameObjectTypeDefinition { TypeName = "AIPlayerType" },
            SemanticType = TagSemanticType.FactionAiPlayerPairList
        });

        var index = await Build(schema).ParseAsync("file:///c.xml",
            $"<Campaign>\n<AI_Player_Control> Rebel, {keyword} </AI_Player_Control>\n</Campaign>", 1,
            TestContext.Current.CancellationToken);

        Assert.Equal(["Rebel"], index.References.Select(r => r.TargetId));
    }

    [Theory]
    [InlineData(XmlValueType.PerFactionPlanet)]
    [InlineData(XmlValueType.PerFactionValue)]
    [InlineData(XmlValueType.ForceDeploymentList)]
    public async Task ParseAsync_FactionTuple_EmptyValue_EmitsNoReference(XmlValueType valueType)
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Campaign"));
        schema.Add(TupleTag("Home_Location", valueType));

        var result = await Build(schema).ParseAsync("file:///c.xml",
            """<Campaign Name="C"><Home_Location>   </Home_Location></Campaign>""",
            1, TestContext.Current.CancellationToken);

        Assert.Empty(result.References);
    }

    [Fact]
    public async Task ParseAsync_ContainerSharingReferenceTagName_DoesNotEmitWholeObjectAsReference()
    {
        // A <Faction Name="X">...</Faction> object definition shares its tag name with the <Faction>
        // reference tag used elsewhere. Its InnerText (the entire object) must NOT be captured as one
        // giant bogus reference - only leaf elements are reference values.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Faction"));
        schema.Add(RefTag("Faction", "Faction"));

        var result = await Build(schema).ParseAsync("file:///factions.xml",
            """
            <Factions>
                <Faction Name="Rebel"><Text_ID>TEXT_X</Text_ID><Color>1,2,3,4</Color></Faction>
            </Factions>
            """, 1, TestContext.Current.CancellationToken);

        Assert.Empty(result.References);
    }

    [Fact]
    public async Task ParseAsync_Non_XmlObject_Reference_Tag_Emits_No_Reference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        schema.Add(PlainTag("Max_Health")); // plain float - not a reference

        var result = await Build(schema).ParseAsync("file:///f.xml",
            """<Unit Name="UNIT_A"><Max_Health>200</Max_Health></Unit>""", 1, TestContext.Current.CancellationToken);

        Assert.Empty(result.References);
    }

    [Fact]
    public async Task ParseAsync_Reference_Has_Correct_Uri_And_Position()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        schema.Add(RefTag("Spawn_Unit", "Unit"));

        var result = await Build(schema).ParseAsync("file:///units.xml",
            """<Unit Name="UNIT_A"><Spawn_Unit>UNIT_B</Spawn_Unit></Unit>""", 1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("file:///units.xml", reference.DocumentUri);
    }

    // ── variant inheritance (Variant_Of_Existing_Type) ──────────────────────

    [Fact]
    public async Task ParseAsync_VariantParent_Tag_Sets_VariantBaseId_And_Emits_Typed_Reference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SpaceUnit"));
        schema.Add(VariantTag());
        var registry = new FakeFileTypeRegistry();
        registry.Register("ships.xml", ["SpaceUnit"]);

        var result = await Build(schema, registry).ParseAsync("file:///ships.xml",
            """<GameObjectFiles><SpaceUnit Name="VARIANT_A"><Variant_Of_Existing_Type>BASE_SHIP</Variant_Of_Existing_Type></SpaceUnit></GameObjectFiles>""",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("BASE_SHIP", sym.VariantBaseId);

        // Exactly one reference: the typed variant base reference (not a duplicate wildcard one).
        var reference = Assert.Single(result.References);
        Assert.Equal("BASE_SHIP", reference.TargetId);
        Assert.Equal(GameSymbolKind.XmlObject, reference.ExpectedKind);
        Assert.Equal("SpaceUnit", reference.ExpectedTypeName); // enclosing object's type, not GameObjectType
    }

    /// <summary>
    ///     An SFX event that copies a preset names it on the symbol: the last copy tag's, since a later
    ///     copy replaces whatever an earlier one brought (#499, measured in the 2024 engine).
    /// </summary>
    [Fact]
    public async Task ParseAsync_PresetCopy_Tag_Sets_PresetId_FromTheLastCopy()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SFXEvent"));
        schema.Add(RefTag("Use_Preset", "SFXEvent") with { SemanticType = TagSemanticType.PresetCopy });
        var registry = new FakeFileTypeRegistry();
        registry.Register("sfx.xml", ["SFXEvent"]);

        var result = await Build(schema, registry).ParseAsync("file:///sfx.xml",
            """<SFXEvents><SFXEvent Name="E"><Use_Preset>P1</Use_Preset><Use_Preset> P2 </Use_Preset></SFXEvent></SFXEvents>""",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("P2", sym.PresetId);
        Assert.Null(sym.VariantBaseId);
    }

    // ── behaviours on the symbol ────────────────────────────────────────────
    //
    // A behaviour answers what an object IS, so kind-filtered completion reads it for every
    // candidate. Resolving the effective object that many times is not affordable, so the tokens
    // ride on the symbol and the parser is where they are picked up.

    [Fact]
    public async Task ParseAsync_Object_Carries_Its_Behaviour_Tokens()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Planet"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("planets.xml", ["Planet"]);

        var result = await Build(schema, registry).ParseAsync("file:///planets.xml",
            """<GameObjectFiles><Planet Name="CORUSCANT"><Behavior>PLANET, PRODUCTION</Behavior><SpaceBehavior>SELECTABLE</SpaceBehavior><Max_Health>100</Max_Health></Planet></GameObjectFiles>""",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal(["PLANET", "PRODUCTION", "SELECTABLE"], sym.Behaviors!);
    }

    // Shape taken verbatim from the shipped Planets.xml - the real root element, the real tabs and
    // CRLF, and the real Behavior spelling. The corpus itself is gitignored, so it is reproduced
    // here rather than read: the unit tests above would pass just as happily if real planets
    // reached the index down some other path and never carried a behaviour at all.
    [Fact]
    public async Task ParseAsync_ShippedPlanetShape_CarriesItsBehaviours()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Planet"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("planets.xml", ["Planet"]);

        const string content = "<?xml version=\"1.0\"?>\r\n<Planets>\r\n\r\n\t<Planet Name=\"Alderaan\">\r\n"
                               + " \t\t<Zoomed_Terrain_Index>0</Zoomed_Terrain_Index>\r\n"
                               + "\t\t<Text_ID>TEXT_OBJECT_STAR_SYSTEM_ALDERAAN</Text_ID>\r\n"
                               + "\t\t<Mass>1.0</Mass>\r\n"
                               + "\t\t<Behavior>SELECTABLE, PLANET, PRODUCTION</Behavior>\r\n"
                               + "\t</Planet>\r\n</Planets>\r\n";

        var result = await Build(schema, registry).ParseAsync("file:///planets.xml", content, 1,
            TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("Alderaan", sym.Id);
        Assert.Equal(["SELECTABLE", "PLANET", "PRODUCTION"], sym.Behaviors!);
    }

    [Fact]
    public async Task ParseAsync_Object_WithoutBehaviourTags_CarriesNone()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("units.xml", ["Unit"]);

        var result = await Build(schema, registry).ParseAsync("file:///units.xml",
            """<GameObjectFiles><Unit Name="UNIT_A"><Max_Health>100</Max_Health></Unit></GameObjectFiles>""",
            1, TestContext.Current.CancellationToken);

        Assert.Null(Assert.Single(result.Symbols).Behaviors);
    }

    // ── affiliation on the symbol (#286) ────────────────────────────────────
    //
    // The Mod Browser lists and filters objects by faction; resolving each object for it is not
    // affordable, so the parser carries the factions the object declares itself.

    [Fact]
    public async Task ParseAsync_Object_Carries_Its_Affiliation_Every_Occurrence_Added()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("units.xml", ["Unit"]);

        var result = await Build(schema, registry).ParseAsync("file:///units.xml",
            """<GameObjectFiles><Unit Name="UNIT_A"><Affiliation>Empire, Underworld</Affiliation><Max_Health>100</Max_Health><Affiliation>Rebel</Affiliation></Unit></GameObjectFiles>""",
            1, TestContext.Current.CancellationToken);

        Assert.Equal(["Empire", "Underworld", "Rebel"], Assert.Single(result.Symbols).Affiliation!);
    }

    [Fact]
    public async Task ParseAsync_Object_WithoutAffiliation_CarriesNone()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("units.xml", ["Unit"]);

        var result = await Build(schema, registry).ParseAsync("file:///units.xml",
            """<GameObjectFiles><Unit Name="UNIT_A"><Max_Health>100</Max_Health><Affiliation></Affiliation></Unit></GameObjectFiles>""",
            1, TestContext.Current.CancellationToken);

        Assert.Null(Assert.Single(result.Symbols).Affiliation);
    }

    // ── unit lists on the symbol (#347) ──────────────────────────────────────
    //
    // Which squadron or company names a unit decides its preview page; the lists the schema's kinds
    // name ride on the symbol, so membership never resolves an object.

    [Fact]
    public async Task ParseAsync_Object_Carries_The_Lists_A_Kind_Names()
    {
        var schema = new SchemaProviderBuilder()
            .WithKind(new ObjectKindDefinition { Kind = "SquadronUnit", MemberOf = ["Squadron_Units"] })
            .Build();
        schema.Add(Type("Unit"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("units.xml", ["Unit"]);

        var result = await Build(schema, registry).ParseAsync("file:///units.xml",
            """<GameObjectFiles><Unit Name="SQUADRON"><Squadron_Units>X_Wing, X_Wing</Squadron_Units><Company_Units>Trooper</Company_Units></Unit><Unit Name="X_Wing"><Max_Health>1</Max_Health></Unit></GameObjectFiles>""",
            1, TestContext.Current.CancellationToken);

        Assert.Equal(["X_Wing"], result.Symbols.Single(s => s.Id == "SQUADRON").MemberList("Squadron_Units")!);
        Assert.Null(result.Symbols.Single(s => s.Id == "SQUADRON").MemberList("Company_Units"));
        Assert.Empty(result.Symbols.Single(s => s.Id == "X_Wing").MemberLists!);
    }

    [Fact]
    public async Task ParseAsync_NonVariant_Object_Has_Null_VariantBaseId()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("units.xml", ["Unit"]);

        var result = await Build(schema, registry).ParseAsync("file:///units.xml",
            """<GameObjectFiles><Unit Name="UNIT_A"><Max_Health>100</Max_Health></Unit></GameObjectFiles>""",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Null(sym.VariantBaseId);
    }

    [Fact]
    public async Task ParseAsync_VariantParent_EmptyValue_NoBaseId_NoReference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SpaceUnit"));
        schema.Add(VariantTag());
        var registry = new FakeFileTypeRegistry();
        registry.Register("ships.xml", ["SpaceUnit"]);

        var result = await Build(schema, registry).ParseAsync("file:///ships.xml",
            """<GameObjectFiles><SpaceUnit Name="VARIANT_A"><Variant_Of_Existing_Type></Variant_Of_Existing_Type></SpaceUnit></GameObjectFiles>""",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Null(sym.VariantBaseId);
        Assert.Empty(result.References);
    }

    [Fact]
    public async Task ParseAsync_SubObject_VariantParent_Sets_VariantBaseId_And_Emits_Typed_Reference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(SubObjectListTag("Abilities"));
        schema.Add(Type("LuckyShotAttackAbility"));
        schema.Add(VariantTag());

        var result = await BuildListed(schema).ParseAsync("file:///f.xml",
            """<U><Abilities SubObjectList="Yes"><Lucky_Shot_Attack_Ability Name="My_Ability"><Variant_Of_Existing_Type>Base_Ability</Variant_Of_Existing_Type></Lucky_Shot_Attack_Ability></Abilities></U>""",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("Base_Ability", sym.VariantBaseId);

        var reference = Assert.Single(result.References);
        Assert.Equal("Base_Ability", reference.TargetId);
        Assert.Equal("LuckyShotAttackAbility", reference.ExpectedTypeName);
    }

    // ── robustness ───────────────────────────────────────────────────────────

    [Fact]
    public async Task ParseAsync_Malformed_Xml_Does_Not_Throw()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));

        // Unclosed tag - HtmlAgilityPack recovers gracefully
        var result = await Build(schema).ParseAsync("file:///f.xml", """<Unit Name="UNIT_A"><Spawn_Unit>UNIT_B""", 1,
            TestContext.Current.CancellationToken);

        // May return partial results - must not throw
        Assert.NotNull(result);
    }

    [Fact]
    public async Task ParseAsync_Empty_Document_Returns_Empty_Index()
    {
        var result = await Build().ParseAsync("file:///f.xml", "", 1, TestContext.Current.CancellationToken);

        Assert.Empty(result.Symbols);
        Assert.Empty(result.References);
    }

    [Fact]
    public async Task ParseAsync_Sets_DocumentUri_And_Version()
    {
        var result = await Build().ParseAsync("file:///f.xml", "<X/>", 7, TestContext.Current.CancellationToken);

        Assert.Equal("file:///f.xml", result.DocumentUri);
        Assert.Equal(7, result.Version);
    }

    // ── multi-value reference splitting ──────────────────────────────────────

    [Fact]
    public async Task ParseAsync_CommaSeparated_ListTag_Emits_One_Reference_Per_Name()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Squadron"));
        schema.Add(ListRefTag("Squadron_Units", "Unit"));

        var result = await Build(schema).ParseAsync("file:///f.xml",
            """<Squadron Name="SQ_1"><Squadron_Units>X_Wing, A_Wing, B_Wing</Squadron_Units></Squadron>""", 1,
            TestContext.Current.CancellationToken);

        Assert.Equal(3, result.References.Length);
        Assert.Contains(result.References, r => r.TargetId == "X_Wing");
        Assert.Contains(result.References, r => r.TargetId == "A_Wing");
        Assert.Contains(result.References, r => r.TargetId == "B_Wing");
    }

    [Fact]
    public async Task ParseAsync_SpaceSeparated_ListTag_Emits_One_Reference_Per_Name()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Squadron"));
        schema.Add(ListRefTag("Squadron_Units", "Unit"));

        var result = await Build(schema).ParseAsync("file:///f.xml",
            """<Squadron Name="SQ_1"><Squadron_Units>X_Wing A_Wing B_Wing</Squadron_Units></Squadron>""", 1,
            TestContext.Current.CancellationToken);

        Assert.Equal(3, result.References.Length);
        Assert.Contains(result.References, r => r.TargetId == "X_Wing");
        Assert.Contains(result.References, r => r.TargetId == "A_Wing");
        Assert.Contains(result.References, r => r.TargetId == "B_Wing");
    }

    // ── ListMap: a key, then the items it maps to ──────────────────────────────

    private static XmlTagDefinition ListMapTag(string tag, TupleSlotDefinition key)
    {
        return new XmlTagDefinition
        {
            Tag = tag, ValueType = XmlValueType.ListMap, MultipleAllowed = true,
            Slots =
            [
                key,
                new TupleSlotDefinition
                {
                    Label = "Object", ReferenceKind = ReferenceKind.XmlObject,
                    ObjectType = new GameObjectTypeDefinition { TypeName = "GameObjectType" }
                }
            ]
        };
    }

    [Fact]
    public async Task ParseAsync_ListMap_AnObjectKey_RecordsEveryItem_Untyped()
    {
        // A faction is told from an object by looking it up, and the parser builds the index it
        // would look in - so it cannot tell "Rebel" from "Ship_A" and types neither. Every name
        // still resolves, navigates and renames; the ListMap handler, which has the index, judges
        // which is which.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(ListMapTag("Tactical_Buildable_Objects_Multiplayer", new TupleSlotDefinition
        {
            Label = "Faction", ReferenceKind = ReferenceKind.XmlObject,
            ObjectType = new GameObjectTypeDefinition { TypeName = "Faction" }
        }));

        var result = await Build(schema).ParseAsync("file:///f.xml",
            """<U Name="U"><Tactical_Buildable_Objects_Multiplayer>Pirates, Ship_A, Rebel, Ship_B</Tactical_Buildable_Objects_Multiplayer></U>""",
            1, TestContext.Current.CancellationToken);

        Assert.Equal(["Pirates", "Ship_A", "Rebel", "Ship_B"], result.References.Select(r => r.TargetId));
        Assert.All(result.References, r => Assert.Null(r.ExpectedTypeName));
    }

    [Fact]
    public async Task ParseAsync_ListMap_AnEnumKey_IsNoReference_AndTheItemsAreTyped()
    {
        // An animation state is told apart from the schema alone - every key, wherever it sits.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(ListMapTag("Presence_Induced_Animations", new TupleSlotDefinition
        {
            Label = "Animation", ReferenceKind = ReferenceKind.Enum,
            Enum = new EnumDefinition
            {
                Name = "AnimationType", Kind = EnumKind.SchemaFixed,
                Values =
                [
                    new EnumValueDefinition { Name = "Attention" }, new EnumValueDefinition { Name = "Celebrate" }
                ]
            }
        }));

        var result = await Build(schema).ParseAsync("file:///f.xml",
            """<U Name="U"><Presence_Induced_Animations>Attention, Emperor_Palpatine, Celebrate, Darth_Vader,</Presence_Induced_Animations></U>""",
            1, TestContext.Current.CancellationToken);

        Assert.Equal(["Emperor_Palpatine", "Darth_Vader"], result.References.Select(r => r.TargetId));
        Assert.All(result.References, r => Assert.Equal("GameObjectType", r.ExpectedTypeName));
    }

    [Fact]
    public async Task ParseAsync_PrerequisiteExpression_Emits_Reference_Per_Name()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        schema.Add(ListRefTag("Required_Special_Structures", "GameObjectType",
            XmlValueType.GameObjectTypeReferenceList, TagSemanticType.PrerequisiteExpression));

        var result = await Build(schema).ParseAsync("file:///f.xml",
            """<Unit Name="UNIT_A"><Required_Special_Structures>A | B, C</Required_Special_Structures></Unit>""", 1,
            TestContext.Current.CancellationToken);

        Assert.Equal(3, result.References.Length);
        Assert.Contains(result.References, r => r.TargetId == "A");
        Assert.Contains(result.References, r => r.TargetId == "B");
        Assert.Contains(result.References, r => r.TargetId == "C");
    }

    [Fact]
    public async Task ParseAsync_Empty_ListTag_Value_Emits_No_References()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Squadron"));
        schema.Add(ListRefTag("Squadron_Units", "Unit"));

        var result = await Build(schema).ParseAsync("file:///f.xml",
            """<Squadron Name="SQ_1"><Squadron_Units></Squadron_Units></Squadron>""", 1,
            TestContext.Current.CancellationToken);

        Assert.Empty(result.References);
    }

    [Fact]
    public async Task ParseAsync_SingleValue_RefTag_Still_Emits_Exactly_One_Reference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        schema.Add(RefTag("Spawn_Unit", "Unit"));

        var result = await Build(schema).ParseAsync("file:///f.xml",
            """<Unit Name="UNIT_A"><Spawn_Unit>UNIT_B</Spawn_Unit></Unit>""", 1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("UNIT_B", reference.TargetId);
    }

    // ── EaW real XML format ───────────────────────────────────────────────────

    [Fact]
    public async Task ParseAsync_EaW_XmlDeclaration_And_Tab_IndentedElement_CorrectIdAndColumn()
    {
        // Mirrors the actual EaW XML format: <?xml?> header, tab-indented elements.
        // Verifies that HAP attribute parsing and column computation are both correct.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SpaceUnit"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("spaceunits.xml", ["SpaceUnit"]);

        const string xml =
            "<?xml version=\"1.0\"?>\n<GameObjectFiles>\n\t<SpaceUnit Name=\"Broadside_Class_Cruiser\">\n\t\t<Text_ID>TEST</Text_ID>\n\t</SpaceUnit>\n</GameObjectFiles>";

        var result = await Build(schema, registry)
            .ParseAsync("file:///spaceunits.xml", xml, 1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("Broadside_Class_Cruiser", sym.Id); // ID must not include ">
        var origin = Assert.IsType<FileOrigin>(sym.Origin);
        // Line 2 (0-based): "\t<SpaceUnit Name=\"Broadside_Class_Cruiser\">"
        // \t(1) + <(1) + SpaceUnit(9) + space(1) + Name(4) + =(1) + "(1) = 18 -> value at col 18
        Assert.Equal(2, origin.Line);
        Assert.Equal(18, origin.Column);
    }

    // ── symbol column in FileOrigin ──────────────────────────────────────────

    [Fact]
    public async Task ParseAsync_Symbol_FileOrigin_Column_IsNameAttributeValueStart()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SpaceUnit"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("ships.xml", ["SpaceUnit"]);

        // Line 1 (0-based): "<SpaceUnit Name="SHIP_A">..." - value "SHIP_A" starts at col 17
        // "<SpaceUnit Name=\"" = 17 chars (0-16), so value starts at col 17
        var result = await Build(schema, registry).ParseAsync("file:///ships.xml",
            "<GameObjectFiles>\n<SpaceUnit Name=\"SHIP_A\"><Hp>100</Hp></SpaceUnit>\n</GameObjectFiles>", 1,
            TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        var origin = Assert.IsType<FileOrigin>(sym.Origin);
        Assert.Equal(17, origin.Column);
    }

    [Fact]
    public async Task ParseAsync_Symbol_FileOrigin_Column_WithLeadingWhitespace()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SpaceUnit"));
        var registry = new FakeFileTypeRegistry();
        registry.Register("ships.xml", ["SpaceUnit"]);

        // Line 1 (0-based): "    <SpaceUnit Name="SHIP_B">..." - 4-space indent -> value at col 21
        var result = await Build(schema, registry).ParseAsync(
            "file:///ships.xml",
            "<GameObjectFiles>\n    <SpaceUnit Name=\"SHIP_B\"><Hp>50</Hp></SpaceUnit>\n</GameObjectFiles>",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        var origin = Assert.IsType<FileOrigin>(sym.Origin);
        Assert.Equal(21, origin.Column);
    }

    // ── no-registry-no-symbols ──────────────────────────────────────────────

    [Fact]
    public async Task ParseAsync_UnregisteredFile_EmitsNoSymbols_EvenWhenElementNameMatchesType()
    {
        // Files not registered in IFileTypeRegistry must produce no symbols.
        // The legacy element-name fallback must be gone.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit")); // element name matches type name - old code would emit a symbol

        var result = await Build(schema).ParseAsync( // no registry
            "file:///units.xml",
            """<Units><Unit Name="UNIT_A"/></Units>""",
            1, TestContext.Current.CancellationToken);

        Assert.Empty(result.Symbols);
    }

    // ── registry-first type detection ───────────────────────────────────────

    [Fact]
    public async Task ParseAsync_ArbitraryContainerName_WithRegisteredType_EmitsSymbol()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("HardPoint"));

        // "f.xml" is the key produced by IFileHelper.NormalizeUri("file:///f.xml")
        var registry = new FakeFileTypeRegistry();
        registry.Register("f.xml", ["HardPoint"]);

        var result = await Build(schema, registry).ParseAsync(
            "file:///f.xml",
            """<WhateverWrapper><SomeTag Name="HP_A"/></WhateverWrapper>""",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("HP_A", sym.Id);
        Assert.Equal("HardPoint", sym.TypeName);
    }

    [Fact]
    public async Task ParseAsync_RegisteredSingletonType_EmitsNoSymbol_NoException()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("BinkMovie", null)); // singleton: no NameTag

        var registry = new FakeFileTypeRegistry();
        registry.Register("movies.xml", ["BinkMovie"]);

        var result = await Build(schema, registry).ParseAsync(
            "file:///movies.xml",
            "<BinkMovies><BinkMovie/></BinkMovies>",
            1, TestContext.Current.CancellationToken);

        Assert.Empty(result.Symbols);
    }

    [Fact]
    public async Task ParseAsync_References_Collected_WithArbitraryContainerName()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("HardPoint"));
        schema.Add(RefTag("Attached_To", "Bone"));

        var registry = new FakeFileTypeRegistry();
        registry.Register("f.xml", ["HardPoint"]);

        var result = await Build(schema, registry).ParseAsync(
            "file:///f.xml",
            """<WhateverWrapper><SomeTag Name="HP_A"><Attached_To>BONE_X</Attached_To></SomeTag></WhateverWrapper>""",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("HP_A", sym.Id);

        var reference = Assert.Single(result.References);
        Assert.Equal("BONE_X", reference.TargetId);
    }

    // ── NameReferenceList splitting ───────────────────────────────────────────

    [Fact]
    public async Task ParseAsync_NameReferenceList_TwoTokens_CreatesTwoReferences()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        schema.Add(ListRefTag("Garrison_Units", "Unit", XmlValueType.NameReferenceList));

        var result = await Build(schema).ParseAsync(
            "file:///f.xml",
            """<Unit Name="UNIT_A"><Garrison_Units>X_Wing Y_Wing</Garrison_Units></Unit>""",
            1, TestContext.Current.CancellationToken);

        Assert.Equal(2, result.References.Length);
        Assert.Contains(result.References, r => r.TargetId == "X_Wing");
        Assert.Contains(result.References, r => r.TargetId == "Y_Wing");
    }

    [Fact]
    public async Task ParseAsync_NameReferenceList_SingleToken_CreatesOneReference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        schema.Add(ListRefTag("Garrison_Units", "Unit", XmlValueType.NameReferenceList));

        var result = await Build(schema).ParseAsync(
            "file:///f.xml",
            """<Unit Name="UNIT_A"><Garrison_Units>X_Wing</Garrison_Units></Unit>""",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("X_Wing", reference.TargetId);
    }

    [Fact]
    public async Task ParseAsync_NameReferenceList_CommaSeparated_SplitsCorrectly()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("Unit"));
        schema.Add(ListRefTag("Garrison_Units", "Unit", XmlValueType.NameReferenceList));

        var result = await Build(schema).ParseAsync(
            "file:///f.xml",
            """<Unit Name="UNIT_A"><Garrison_Units>X_Wing,Y_Wing</Garrison_Units></Unit>""",
            1, TestContext.Current.CancellationToken);

        Assert.Equal(2, result.References.Length);
        Assert.Contains(result.References, r => r.TargetId == "X_Wing");
        Assert.Contains(result.References, r => r.TargetId == "Y_Wing");
    }

    [Fact]
    public async Task ParseAsync_TypeReferenceList_Of_A_SchemaFixed_Enum_Does_Not_Emit_Reference()
    {
        var schema = new SchemaProviderBuilder().Build();
        var tag = new XmlTagDefinition
        {
            Tag = "Behavior",
            ValueType = XmlValueType.TypeReferenceList,
            ReferenceKind = ReferenceKind.Enum,
            Enum = new EnumDefinition
            {
                Name = "BehaviorModule", Kind = EnumKind.SchemaFixed,
                Values = [new EnumValueDefinition { Name = "SELECTABLE" }]
            }
        };
        schema.Add(tag);

        var result = await Build(schema).ParseAsync(
            "file:///f.xml",
            """<Unit Name="INFANTRY"><Behavior>BehaviorModule_AAGUN_Fire</Behavior></Unit>""",
            1, TestContext.Current.CancellationToken);

        Assert.Empty(result.References);
    }

    // ── ReferenceGroup - group membership emission ───────────────────────────

    [Fact]
    public async Task ParseAsync_ReferenceGroup_Tag_Does_Not_Emit_GameReference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SFXEvent"));
        schema.Add(GroupRefTag("Overlap_Test", "SFXEvent"));

        var result = await Build(schema).ParseAsync(
            "file:///sfx.xml",
            """<SFXEvents><SFXEvent Name="SFX_LASER"><Overlap_Test>Unit_AT_AT</Overlap_Test></SFXEvent></SFXEvents>""",
            1, TestContext.Current.CancellationToken);

        Assert.Empty(result.References);
    }

    [Fact]
    public async Task ParseAsync_ReferenceGroup_Tag_Emits_GroupMembership_WithGroupKey()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SFXEvent"));
        schema.Add(GroupRefTag("Overlap_Test", "SFXEvent"));

        var result = await Build(schema).ParseAsync(
            "file:///sfx.xml",
            """<SFXEvents><SFXEvent Name="SFX_LASER"><Overlap_Test>Unit_AT_AT</Overlap_Test></SFXEvent></SFXEvents>""",
            1, TestContext.Current.CancellationToken);

        var gm = Assert.Single(result.GroupMemberships);
        Assert.Equal("Unit_AT_AT", gm.Membership.GroupKey);
        Assert.Equal("SFXEvent", gm.Membership.MemberTypeName);
    }

    [Fact]
    public async Task ParseAsync_ReferenceGroup_MemberOrigin_PointsToParentNameAttribute()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SFXEvent"));
        schema.Add(GroupRefTag("Overlap_Test", "SFXEvent"));

        // Multi-line: SFXEvent is on line 1 (0-indexed)
        var result = await Build(schema).ParseAsync(
            "file:///sfx.xml",
            "<SFXEvents>\n<SFXEvent Name=\"SFX_LASER\"><Overlap_Test>Unit_AT_AT</Overlap_Test></SFXEvent>\n</SFXEvents>",
            1, TestContext.Current.CancellationToken);

        var gm = Assert.Single(result.GroupMemberships);
        var origin = Assert.IsType<FileOrigin>(gm.Membership.MemberOrigin);
        Assert.Equal("file:///sfx.xml", origin.Uri);
        Assert.Equal(1, origin.Line); // line 1 (0-indexed)
        // Column points into the Name attribute value "SFX_LASER":
        // "<SFXEvent Name=\"SFX_LASER\">" - 'N' of "Name" is at col 10; col = 10 + len("Name") + 2 = 16
        Assert.Equal(16, origin.Column);
    }

    [Fact]
    public async Task ParseAsync_ReferenceGroup_TagPosition_IsValueSpan()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SFXEvent"));
        schema.Add(GroupRefTag("Overlap_Test", "SFXEvent"));

        var result = await Build(schema).ParseAsync(
            "file:///sfx.xml",
            "<SFXEvents>\n<SFXEvent Name=\"SFX_LASER\"><Overlap_Test>Unit_AT_AT</Overlap_Test></SFXEvent>\n</SFXEvents>",
            1, TestContext.Current.CancellationToken);

        var gm = Assert.Single(result.GroupMemberships);
        Assert.Equal("Unit_AT_AT".Length, gm.TagLength);
    }

    [Fact]
    public async Task ParseAsync_ReferenceGroup_EmptyValue_EmitsNoMembership()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SFXEvent"));
        schema.Add(GroupRefTag("Overlap_Test", "SFXEvent"));

        var result = await Build(schema).ParseAsync(
            "file:///sfx.xml",
            """<SFXEvents><SFXEvent Name="SFX_LASER"><Overlap_Test></Overlap_Test></SFXEvent></SFXEvents>""",
            1, TestContext.Current.CancellationToken);

        Assert.Empty(result.GroupMemberships);
    }

    [Fact]
    public async Task ParseAsync_ReferenceGroup_TwoElements_EmitsTwoMemberships()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(Type("SFXEvent"));
        schema.Add(GroupRefTag("Overlap_Test", "SFXEvent"));

        var result = await Build(schema).ParseAsync(
            "file:///sfx.xml",
            """
            <SFXEvents>
              <SFXEvent Name="SFX_A"><Overlap_Test>Unit_AT_AT</Overlap_Test></SFXEvent>
              <SFXEvent Name="SFX_B"><Overlap_Test>Unit_AT_AT</Overlap_Test></SFXEvent>
            </SFXEvents>
            """,
            1, TestContext.Current.CancellationToken);

        Assert.Equal(2, result.GroupMemberships.Length);
        Assert.All(result.GroupMemberships, gm => Assert.Equal("Unit_AT_AT", gm.Membership.GroupKey));
    }

    // ── AbilityDefinitionSubObjectList sub-object list symbol indexing ───────────────────────────────

    private static XmlTagDefinition SubObjectListTag(string tag)
    {
        return new XmlTagDefinition
        {
            Tag = tag,
            ValueType = XmlValueType.AbilityDefinitionSubObjectList
        };
    }

    // A file a registry lists, as an object file is: the game reads the abilities nested in it.
    private static XmlGameDocumentParser BuildListed(FakeSchemaProvider schema)
    {
        var registry = new FakeFileTypeRegistry();
        registry.RegisterFile("file:///f.xml", ["GameObjectType"]);
        return Build(schema, registry);
    }

    // The game reads a nested ability only from a file it loads, and it loads only the files a
    // registry lists. Collecting them from every XML file resolved abilities the game never sees.
    [Fact]
    public async Task ParseAsync_AbilityDefinitionSubObjectList_InAFileNoRegistryLists_IsNotIndexed()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(SubObjectListTag("Abilities"));
        schema.Add(Type("LuckyShotAttackAbility"));

        var result = await Build(schema).ParseAsync(
            "file:///f.xml",
            """<U><Abilities SubObjectList="Yes"><Lucky_Shot_Attack_Ability Name="My_Ability"/></Abilities></U>""",
            1, TestContext.Current.CancellationToken);

        Assert.Empty(result.Symbols);
    }

    [Fact]
    public async Task ParseAsync_AbilityDefinitionSubObjectList_Child_With_NameAttribute_Is_Indexed_As_Symbol()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(SubObjectListTag("Abilities"));
        schema.Add(Type("LuckyShotAttackAbility"));

        var result = await BuildListed(schema).ParseAsync(
            "file:///f.xml",
            """<U><Abilities SubObjectList="Yes"><Lucky_Shot_Attack_Ability Name="My_Ability"/></Abilities></U>""",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("My_Ability", sym.Id);
        Assert.Equal("LuckyShotAttackAbility", sym.TypeName);
        Assert.Equal(GameSymbolKind.XmlObject, sym.Kind);
    }

    [Fact]
    public async Task ParseAsync_AbilityDefinitionSubObjectList_Multiple_Children_Index_All_As_Symbols()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(SubObjectListTag("Abilities"));
        schema.Add(Type("LuckyShotAttackAbility"));
        schema.Add(Type("ForceCloakAbility"));

        var result = await BuildListed(schema).ParseAsync(
            "file:///f.xml",
            """<U><Abilities SubObjectList="Yes"><Lucky_Shot_Attack_Ability Name="Ability_A"/><Force_Cloak_Ability Name="Ability_B"/></Abilities></U>""",
            1, TestContext.Current.CancellationToken);

        Assert.Equal(2, result.Symbols.Length);
        Assert.Contains(result.Symbols, s => s.Id == "Ability_A" && s.TypeName == "LuckyShotAttackAbility");
        Assert.Contains(result.Symbols, s => s.Id == "Ability_B" && s.TypeName == "ForceCloakAbility");
    }

    [Fact]
    public async Task ParseAsync_AbilityDefinitionSubObjectList_Child_With_Unknown_Type_Is_Silently_Skipped()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(SubObjectListTag("Abilities"));
        // No type registered for BasePowerAbility

        var result = await BuildListed(schema).ParseAsync(
            "file:///f.xml",
            """<U><Abilities SubObjectList="Yes"><Base_Power_Ability Name="My_Ability"/></Abilities></U>""",
            1, TestContext.Current.CancellationToken);

        Assert.Empty(result.Symbols);
    }

    [Fact]
    public async Task ParseAsync_AbilityDefinitionSubObjectList_Child_With_No_Name_Attribute_Is_Skipped()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(SubObjectListTag("Abilities"));
        schema.Add(Type("LuckyShotAttackAbility"));

        var result = await BuildListed(schema).ParseAsync(
            "file:///f.xml",
            """<U><Abilities SubObjectList="Yes"><Lucky_Shot_Attack_Ability/></Abilities></U>""",
            1, TestContext.Current.CancellationToken);

        Assert.Empty(result.Symbols);
    }

    [Fact]
    public async Task ParseAsync_AbilityDefinitionSubObjectList_Symbol_FileOrigin_Column_IsNameAttributeValueStart()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(SubObjectListTag("Abilities"));
        schema.Add(Type("CombatBonusAbility"));

        // Line 2 (0-based): "<Combat_Bonus_Ability Name="MY_BONUS"/>"
        // "<Combat_Bonus_Ability Name=\"" = 28 chars (0-27) -> value at col 28
        var result = await BuildListed(schema).ParseAsync(
            "file:///f.xml",
            "<U>\n<Abilities SubObjectList=\"Yes\">\n<Combat_Bonus_Ability Name=\"MY_BONUS\"/>\n</Abilities>\n</U>",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        var origin = Assert.IsType<FileOrigin>(sym.Origin);
        Assert.Equal(2, origin.Line);
        Assert.Equal(28, origin.Column);
    }

    // ── GUI_Activated_Ability_Name reference (GuiActivatedAbilityDefinitionSubObjectList cross-link) ─────────────

    [Fact]
    public async Task ParseAsync_GUI_Activated_Ability_Name_Emits_XmlObject_Reference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(new XmlTagDefinition
        {
            Tag = "GUI_Activated_Ability_Name",
            ValueType = XmlValueType.NameReference,
            ReferenceKind = ReferenceKind.XmlObject
        });

        var result = await Build(schema).ParseAsync(
            "file:///f.xml",
            """<U><Unit_Abilities_Data SubObjectList="Yes"><Unit_Ability><GUI_Activated_Ability_Name>My_Special_Ability</GUI_Activated_Ability_Name></Unit_Ability></Unit_Abilities_Data></U>""",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("My_Special_Ability", reference.TargetId);
        Assert.Equal(GameSymbolKind.XmlObject, reference.ExpectedKind);
        Assert.Null(reference.ExpectedTypeName);
    }

    // ── Owner-scoped ability symbol indexing ─────────────────────────────────

    [Fact]
    public async Task ParseAsync_AbilityDefinitionSubObjectList_Scopes_Symbol_To_Enclosing_Owner()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(SubObjectListTag("Abilities"));
        schema.Add(Type("LuckyShotAttackAbility"));
        schema.Add(new GameObjectTypeDefinition { TypeName = "GameObjectType", NameTag = "Name" });

        var result = await BuildListed(schema).ParseAsync(
            "file:///f.xml",
            """<GameObjectType Name="MY_UNIT"><Abilities SubObjectList="Yes"><Lucky_Shot_Attack_Ability Name="My_Ability"/></Abilities></GameObjectType>""",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("MY_UNIT$My_Ability", sym.Id);
        Assert.Equal("LuckyShotAttackAbility", sym.TypeName);
    }

    [Fact]
    public async Task ParseAsync_AbilityOwner_ElementNameNotASchemaType_ScopesViaNameAttribute()
    {
        // Real game files use concrete element names (<SpaceUnit>, <SpecialStructure>, ...) that are
        // NOT schema object types - the schema models one umbrella GameObjectType. Owner scoping
        // must fall back to the nearest ancestor with a Name attribute, or every ability id stays
        // bare and cross-object duplicates fire (SD_Tractor_Beam_Attack_Ability, 2026-07-05).
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(SubObjectListTag("Abilities"));
        schema.Add(Type("LuckyShotAttackAbility"));

        var result = await BuildListed(schema).ParseAsync(
            "file:///f.xml",
            """<SpaceUnit Name="MY_UNIT"><Abilities SubObjectList="Yes"><Lucky_Shot_Attack_Ability Name="My_Ability"/></Abilities></SpaceUnit>""",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("MY_UNIT$My_Ability", sym.Id);
    }

    [Fact]
    public async Task ParseAsync_TwoOwners_SameAbilityName_ProduceDistinctScopedIds()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(SubObjectListTag("Abilities"));
        schema.Add(Type("SystemSpyAbility"));

        var result = await BuildListed(schema).ParseAsync(
            "file:///f.xml",
            """
            <SpecialStructures>
              <SpecialStructure Name="Palace_E"><Abilities SubObjectList="Yes"><System_Spy_Ability Name="Spy"/></Abilities></SpecialStructure>
              <SpecialStructure Name="Palace_R"><Abilities SubObjectList="Yes"><System_Spy_Ability Name="Spy"/></Abilities></SpecialStructure>
            </SpecialStructures>
            """,
            1, TestContext.Current.CancellationToken);

        Assert.Contains(result.Symbols, s => s.Id == "Palace_E$Spy");
        Assert.Contains(result.Symbols, s => s.Id == "Palace_R$Spy");
        Assert.Equal(2, result.Symbols.Count(s => s.Id.EndsWith("$Spy", StringComparison.Ordinal)));
    }

    [Fact]
    public async Task ParseAsync_AbilityDefinitionSubObjectList_No_Owner_Id_Uses_Bare_Ability_Name()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(SubObjectListTag("Abilities"));
        schema.Add(Type("LuckyShotAttackAbility"));
        // No GameObjectType registered, so parent has no known NameTag

        var result = await BuildListed(schema).ParseAsync(
            "file:///f.xml",
            """<U><Abilities SubObjectList="Yes"><Lucky_Shot_Attack_Ability Name="My_Ability"/></Abilities></U>""",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("My_Ability", sym.Id);
    }

    [Fact]
    public async Task ParseAsync_AbilityVariantBase_Scoped_To_Same_Owner_As_Ability_Id()
    {
        // The ability's own id is owner-scoped ("MY_UNIT$My_Ability") specifically to prevent
        // cross-object collisions when two units share an ability name. Its Variant_Of_Existing_Type
        // base must be scoped the same way - otherwise a bare "Base_Ability" base id can coincidentally
        // resolve to some unrelated object's same-named ability elsewhere in the workspace.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(SubObjectListTag("Abilities"));
        schema.Add(Type("LuckyShotAttackAbility"));
        schema.Add(new GameObjectTypeDefinition { TypeName = "GameObjectType", NameTag = "Name" });
        schema.Add(VariantTag());

        var result = await BuildListed(schema).ParseAsync(
            "file:///f.xml",
            """<GameObjectType Name="MY_UNIT"><Abilities SubObjectList="Yes"><Lucky_Shot_Attack_Ability Name="My_Ability"><Variant_Of_Existing_Type>Base_Ability</Variant_Of_Existing_Type></Lucky_Shot_Attack_Ability></Abilities></GameObjectType>""",
            1, TestContext.Current.CancellationToken);

        var sym = Assert.Single(result.Symbols);
        Assert.Equal("MY_UNIT$My_Ability", sym.Id);
        Assert.Equal("MY_UNIT$Base_Ability", sym.VariantBaseId);

        var reference = Assert.Single(result.References);
        Assert.Equal("MY_UNIT$Base_Ability", reference.TargetId);
        Assert.Equal("LuckyShotAttackAbility", reference.ExpectedTypeName);
    }

    [Fact]
    public async Task ParseAsync_OwnerScopedReference_Prefixes_With_Enclosing_Object_Name()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(new XmlTagDefinition
        {
            Tag = "GUI_Activated_Ability_Name",
            ValueType = XmlValueType.NameReference,
            ReferenceKind = ReferenceKind.XmlObject,
            SemanticType = TagSemanticType.OwnerScopedReference
        });
        schema.Add(new GameObjectTypeDefinition { TypeName = "GameObjectType", NameTag = "Name" });

        var result = await Build(schema).ParseAsync(
            "file:///f.xml",
            """<GameObjectType Name="MY_UNIT"><Unit_Abilities_Data><Unit_Ability><GUI_Activated_Ability_Name>My_Special_Ability</GUI_Activated_Ability_Name></Unit_Ability></Unit_Abilities_Data></GameObjectType>""",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("MY_UNIT$My_Special_Ability", reference.TargetId);
    }

    [Fact]
    public async Task ParseAsync_OwnerScopedReference_ElementNameNotASchemaType_ScopesViaNameAttribute()
    {
        // Mirrors the symbol-side fallback: <SpaceUnit> is not a schema object type, but its Name
        // attribute still identifies the owner - the reference must match the scoped symbol id.
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(new XmlTagDefinition
        {
            Tag = "GUI_Activated_Ability_Name",
            ValueType = XmlValueType.NameReference,
            ReferenceKind = ReferenceKind.XmlObject,
            SemanticType = TagSemanticType.OwnerScopedReference
        });

        var result = await Build(schema).ParseAsync(
            "file:///f.xml",
            """<SpaceUnit Name="MY_UNIT"><Unit_Ability><GUI_Activated_Ability_Name>My_Special_Ability</GUI_Activated_Ability_Name></Unit_Ability></SpaceUnit>""",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("MY_UNIT$My_Special_Ability", reference.TargetId);
    }

    [Fact]
    public async Task ParseAsync_OwnerScopedReference_No_Enclosing_Owner_Uses_Bare_Name()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(new XmlTagDefinition
        {
            Tag = "GUI_Activated_Ability_Name",
            ValueType = XmlValueType.NameReference,
            ReferenceKind = ReferenceKind.XmlObject,
            SemanticType = TagSemanticType.OwnerScopedReference
        });
        // No GameObjectType registered

        var result = await Build(schema).ParseAsync(
            "file:///f.xml",
            """<U><Unit_Ability><GUI_Activated_Ability_Name>My_Special_Ability</GUI_Activated_Ability_Name></Unit_Ability></U>""",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("My_Special_Ability", reference.TargetId);
    }

    // ── tuple category enum reference extraction ────────────────────────────

    [Fact]
    public async Task ParseAsync_InaccuracyMap_CollectsCategoryEnumReferenceForSlot0()
    {
        // Fire_Inaccuracy_Distance is a (GameObjectCategoryType, float) tuple - slot 0 must be
        // recorded as an enum: reference so go-to-definition lands on the category's definition
        // (2026-07-05 smoketest report).
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(new XmlTagDefinition
        {
            Tag = "Fire_Inaccuracy_Distance", ValueType = XmlValueType.InaccuracyMap
        });

        var result = await Build(schema).ParseAsync(
            "file:///f.xml",
            """<HardPoint Name="HP_X"><Fire_Inaccuracy_Distance> Bomber, 15.0 </Fire_Inaccuracy_Distance></HardPoint>""",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("enum:GameObjectCategoryType/Bomber", reference.TargetId);
        Assert.Equal("Bomber".Length, reference.Length);
    }

    // ── enum reference extraction ────────────────────────────────────────────

    private static XmlTagDefinition DynamicEnumTag(string tag, string enumName)
    {
        return new XmlTagDefinition
        {
            Tag = tag,
            ValueType = XmlValueType.NameReference,
            ReferenceKind = ReferenceKind.Enum,
            Enum = new EnumDefinition { Name = enumName, Kind = EnumKind.DynamicXml, Values = [] }
        };
    }

    private static XmlTagDefinition SchemaFixedEnumTag(string tag, string enumName)
    {
        return new XmlTagDefinition
        {
            Tag = tag,
            ValueType = XmlValueType.NameReference,
            ReferenceKind = ReferenceKind.Enum,
            Enum = new EnumDefinition
            {
                Name = enumName, Kind = EnumKind.SchemaFixed,
                Values = [new EnumValueDefinition { Name = "VALUE_A" }]
            }
        };
    }

    [Fact]
    public async Task ParseAsync_DynamicEnum_Tag_Emits_Enum_Reference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(DynamicEnumTag("SurfaceFX_Name", "SurfaceFXTriggerType"));

        var result = await Build(schema).ParseAsync("file:///f.xml",
            "<Unit><SurfaceFX_Name>GENERIC_TRACK</SurfaceFX_Name></Unit>",
            1, TestContext.Current.CancellationToken);

        var reference = Assert.Single(result.References);
        Assert.Equal("enum:SurfaceFXTriggerType/GENERIC_TRACK", reference.TargetId);
        Assert.Equal("file:///f.xml", reference.DocumentUri);
    }

    [Fact]
    public async Task ParseAsync_DynamicEnum_Tag_Multi_Value_Emits_One_Reference_Per_Token()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(DynamicEnumTag("SurfaceFX_Name", "SurfaceFXTriggerType"));

        var result = await Build(schema).ParseAsync("file:///f.xml",
            "<Unit><SurfaceFX_Name>GENERIC_TRACK, INFANTRY_TERRAIN_MODIFIER</SurfaceFX_Name></Unit>",
            1, TestContext.Current.CancellationToken);

        Assert.Equal(2, result.References.Length);
        Assert.Contains(result.References, r => r.TargetId == "enum:SurfaceFXTriggerType/GENERIC_TRACK");
        Assert.Contains(result.References, r => r.TargetId == "enum:SurfaceFXTriggerType/INFANTRY_TERRAIN_MODIFIER");
    }

    [Fact]
    public async Task ParseAsync_SchemaFixed_Enum_Tag_Emits_No_Reference()
    {
        var schema = new SchemaProviderBuilder().Build();
        schema.Add(SchemaFixedEnumTag("Ship_Class", "ShipClassType"));

        var result = await Build(schema).ParseAsync("file:///f.xml",
            "<Unit><Ship_Class>Frigate</Ship_Class></Unit>",
            1, TestContext.Current.CancellationToken);

        Assert.Empty(result.References);
    }

    // ── FakeSchemaProvider ───────────────────────────────────────────────────

    private sealed class FakeFileTypeRegistry : IFileTypeRegistry
    {
        private readonly Dictionary<string, ImmutableArray<string>> _map =
            new(StringComparer.OrdinalIgnoreCase);

        public ImmutableArray<string> GetTypesForFile(string normalizedPath)
        {
            return _map.TryGetValue(normalizedPath, out var types) ? types : ImmutableArray<string>.Empty;
        }

        public void RegisterFile(string normalizedPath, ImmutableArray<string> typeNames)
        {
            _map[normalizedPath] = typeNames;
        }

        public void UnregisterFile(string normalizedPath)
        {
            _map.Remove(normalizedPath);
        }

        public IReadOnlyDictionary<string, ImmutableArray<string>> All => _map;

        public void Register(string key, ImmutableArray<string> types)
        {
            _map["file:///" + key] = types;
        }
    }
}