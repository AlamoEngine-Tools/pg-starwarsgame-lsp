// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Xml;
using PG.StarWarsGame.LSP.Xml.Validation;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation;

/// <summary>
///     <c>Land_Damage_Alternates</c> against the model that has to draw those stages.
/// </summary>
/// <remarks>
///     <para>
///         One direction only, which is the whole design. A model may tag more stages than the XML
///         uses and that is never reported - it is an asset carrying more than this object asks of
///         it, the same shape as a <c>PTE_</c> effect on a unit with no TURBO, or a stealth shell on
///         a unit that cannot cloak. The reverse is a unit that reaches a damage state and does not
///         change, which nothing else in the toolchain would ever tell the author.
///     </para>
///     <para>
///         Measured across foc: 219 objects declare the table, 212 have every stage tagged, one names
///         no model, and 6 declare a stage the model has nothing for. A first pass at that count said
///         222 and 9 because it matched the raw text and several objects keep a damage table inside an
///         XML COMMENT - which the parser, correctly, does not see.
///     </para>
/// </remarks>
public sealed class XmlDamageStageFactProducerTest
{
    private const string Uri = "file:///structures.xml";

    [Fact]
    public void DeclaredStageTheModelTagsNothingFor_IsFlagged()
    {
        // `Gas_Collection_Droid` in miniature: the table names three stages and the model stages none.
        var facts = Produce(
            """<X><GroundStructure Name="BUNKER"><Land_Model_Name>bunker.alo</Land_Model_Name>"""
            + """<Land_Damage_Alternates>0, 1, 2</Land_Damage_Alternates></GroundStructure></X>""",
            ["Root", "hull"]);

        var fact = Assert.Single(facts.OfType<DamageStageNotOnModelFact>());

        Assert.Equal("BUNKER", fact.ObjectId);
        Assert.Equal("bunker.alo", fact.ModelName);
        Assert.Equal([1, 2], fact.MissingStages);
        Assert.Empty(fact.TaggedStages);
    }

    /// <summary>A stage written <c>1.0</c> is stage 1 to the game and to the preview's damage table.</summary>
    [Fact]
    public void AStageWrittenAsAFloat_ReadsAsTheGame()
    {
        var facts = Produce(
            """<X><GroundStructure Name="BUNKER"><Land_Model_Name>bunker.alo</Land_Model_Name>"""
            + """<Land_Damage_Alternates>0, 1.0, 2</Land_Damage_Alternates></GroundStructure></X>""",
            ["Root", "hull"]);

        Assert.Equal([1, 2], Assert.Single(facts.OfType<DamageStageNotOnModelFact>()).MissingStages);
    }

    [Fact]
    public void EveryDeclaredStageTagged_IsSilent()
    {
        var facts = Produce(
            """<X><GroundStructure Name="BUNKER"><Land_Model_Name>bunker.alo</Land_Model_Name>"""
            + """<Land_Damage_Alternates>0, 1, 2</Land_Damage_Alternates></GroundStructure></X>""",
            ["Root", "hull_ALT1", "p_smoke_ALT2"]);

        Assert.Empty(facts.OfType<DamageStageNotOnModelFact>());
    }

    // The user's rule, stated: the model supporting more than the XML uses is FINE.
    [Fact]
    public void ModelTaggingMoreThanIsDeclared_IsSilent()
    {
        var facts = Produce(
            """<X><GroundStructure Name="BUNKER"><Land_Model_Name>bunker.alo</Land_Model_Name>"""
            + """<Land_Damage_Alternates>0, 1</Land_Damage_Alternates></GroundStructure></X>""",
            ["Root", "hull_ALT1", "hull_ALT2", "hull_ALT3"]);

        Assert.Empty(facts.OfType<DamageStageNotOnModelFact>());
    }

    // Stage 0 is the undamaged state a model opens in - every untagged mesh IS it. Demanding an
    // `_ALT0` would fire on almost every object that declares the table at all.
    [Fact]
    public void StageZero_IsNeverAskedFor()
    {
        var facts = Produce(
            """<X><GroundStructure Name="BUNKER"><Land_Model_Name>bunker.alo</Land_Model_Name>"""
            + """<Land_Damage_Alternates>0</Land_Damage_Alternates></GroundStructure></X>""",
            ["Root"]);

        Assert.Empty(facts.OfType<DamageStageNotOnModelFact>());
    }

    // The catalogue holds bones UNION mesh names and no proxy names. Measured across the 1957 shipped
    // models, that costs nothing: of the 149 carrying an ALT-tagged proxy, not one tags a level no
    // bone or mesh also tags - because a proxy rides a bone named after it.
    [Fact]
    public void AStageTaggedOnlyByAProxyBone_Counts()
    {
        var facts = Produce(
            """<X><GroundStructure Name="BUNKER"><Land_Model_Name>bunker.alo</Land_Model_Name>"""
            + """<Land_Damage_Alternates>0, 1, 2</Land_Damage_Alternates></GroundStructure></X>""",
            ["Root", "p_smoke_small_thin_ALT1", "p_electricalstatic_ALT2"]);

        Assert.Empty(facts.OfType<DamageStageNotOnModelFact>());
    }

    [Fact]
    public void UncataloguedModel_IsSilentRatherThanWrong()
    {
        // Undecidable: with no entry the model's tags are unknown, and the warning would be about the
        // index rather than about the file.
        var facts = Produce(
            """<X><GroundStructure Name="BUNKER"><Land_Model_Name>bunker.alo</Land_Model_Name>"""
            + """<Land_Damage_Alternates>0, 1, 2</Land_Damage_Alternates></GroundStructure></X>""",
            null, otherModel: ["Root"]);

        Assert.Empty(facts.OfType<DamageStageNotOnModelFact>());
    }

    [Fact]
    public void ObjectWithNoModel_IsSilent()
    {
        var facts = Produce(
            """<X><GroundStructure Name="BUNKER">"""
            + """<Land_Damage_Alternates>0, 1, 2</Land_Damage_Alternates></GroundStructure></X>""",
            ["Root"], false);

        Assert.Empty(facts.OfType<DamageStageNotOnModelFact>());
    }

    [Fact]
    public void NoAlternatesDeclared_IsSilent()
    {
        // Every space unit. Nothing to check against, and nothing to say.
        var facts = Produce(
            """<X><GroundStructure Name="BUNKER"><Land_Model_Name>bunker.alo</Land_Model_Name>"""
            + """</GroundStructure></X>""",
            ["Root"]);

        Assert.Empty(facts.OfType<DamageStageNotOnModelFact>());
    }

    [Fact]
    public void Fact_AnchorsOnTheMissingStage_NotTheWholeList()
    {
        // The list is POSITIONAL and sits beside Land_Damage_Thresholds and Land_Damage_SFX, so
        // underlining all of it says the table is wrong when one entry is.
        const string text =
            """<X><GroundStructure Name="BUNKER"><Land_Model_Name>bunker.alo</Land_Model_Name>"""
            + """<Land_Damage_Alternates>0, 1, 2</Land_Damage_Alternates></GroundStructure></X>""";

        var fact = Assert.Single(
            Produce(text, ["Root", "hull_ALT1"]).OfType<DamageStageNotOnModelFact>());

        Assert.Equal(1, fact.Length);

        var lines = text.Split('\n');
        Assert.Equal("2", lines[fact.Line].Substring(fact.Column, fact.Length));
    }

    /// <summary>The list as it was, kept in a comment: the stage underlined is the one the game reads.</summary>
    [Fact]
    public void Fact_AnchorsOnTheLiveStage_NotOnTheSameNumberInAComment()
    {
        const string text =
            """<X><GroundStructure Name="BUNKER"><Land_Model_Name>bunker.alo</Land_Model_Name>"""
            + """<Land_Damage_Alternates><!--0, 2, 3--> 0, 1, 2</Land_Damage_Alternates></GroundStructure></X>""";

        var fact = Assert.Single(
            Produce(text, ["Root", "hull_ALT1"]).OfType<DamageStageNotOnModelFact>());

        Assert.Equal((0, text.LastIndexOf('2'), 1), (fact.Line, fact.Column, fact.Length));
    }

    // ── fixture ───────────────────────────────────────────────────────────────

    private static IReadOnlyList<XmlFact> Produce(
        string text,
        IEnumerable<string>? model,
        bool declaresModel = true,
        IEnumerable<string>? otherModel = null)
    {
        var symbol = new GameSymbol("BUNKER", GameSymbolKind.XmlObject, "GameObjectType",
            new FileOrigin(Uri, 0, 0), null);

        var tags = new List<VariantTag>();
        if (declaresModel)
            tags.Add(new VariantTag("Land_Model_Name", "bunker.alo", "", 0));

        var source = new StageTagSource().With("BUNKER", [.. tags]);

        // Never empty: an empty catalogue is the producer's "nothing was indexed" guard, and a test
        // for an UNCATALOGUED model has to get past it to mean anything.
        var bones = ImmutableDictionary<string, ImmutableArray<string>>.Empty
            .Add("other.alo", [.. otherModel ?? ["Root"]]);

        if (model is not null)
            bones = bones.Add("bunker.alo", [.. model]);

        var index = GameIndex.Empty with
        {
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(Uri, new DocumentIndex(Uri, 1, [symbol], ImmutableArray<GameReference>.Empty)),
            WorkspaceDefinitions = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
                .Add("BUNKER", [symbol]),
            ModelBones = bones
        };

        return new XmlDamageStageFactProducer(ModelSchema("Land_Model_Name"), source)
            .Produce(Uri, ParsedXmlDocument.Parse(text), index);
    }

    private sealed class StageTagSource : IVariantTagSource
    {
        private readonly Dictionary<string, IReadOnlyList<VariantTag>> _byId =
            new(StringComparer.OrdinalIgnoreCase);

        public IReadOnlyList<VariantTag>? TryGetTags(string objectId)
        {
            return _byId.GetValueOrDefault(objectId);
        }

        public StageTagSource With(string id, params VariantTag[] tags)
        {
            _byId[id] = tags;
            return this;
        }
    }

    /// <summary>A schema in which these tags, and only these, name a model file.</summary>
    private static FakeSchemaProvider ModelSchema(params string[] modelTags)
    {
        var builder = new SchemaProviderBuilder();
        foreach (var tag in modelTags)
            builder.WithTag(new XmlTagDefinition
            {
                Tag = tag, ValueType = XmlValueType.NameReference, ReferenceKind = ReferenceKind.ModelFile
            });
        return builder.Build();
    }
}