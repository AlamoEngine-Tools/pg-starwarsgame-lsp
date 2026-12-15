// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Xml.Tests.Util;
using PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;
using PG.StarWarsGame.LSP.Xml.Validation;
using PG.StarWarsGame.LSP.Xml.Validation.CrossTagRules;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation;

/// <summary>
///     A finding about one part of a value underlines that part, whatever comments the value holds. See
///     <see cref="PG.StarWarsGame.LSP.Xml.Tests.Parsing.ReferencePositionsTest" /> for the references.
/// </summary>
public sealed class CommentedValueFactsTest
{
    private const string Uri = "file:///units.xml";

    private static readonly EnumDefinition Terrain = new()
    {
        Name = "TerrainType", Kind = EnumKind.SchemaFixed, Values = [new EnumValueDefinition { Name = "Arctic" }]
    };

    private static readonly TupleSlotDefinition TerrainSlot = new()
        { Label = "Terrain", ReferenceKind = ReferenceKind.Enum, Enum = Terrain };

    private static readonly TupleSlotDefinition ModelSlot = new()
        { Label = "Model", ReferenceKind = ReferenceKind.ModelFile };

    [Fact]
    public void AWholeValue_IsUnderlinedWithoutTheCommentsAroundIt()
    {
        var tag = new XmlTagDefinition { Tag = "T", ValueType = XmlValueType.NameReference };
        foreach (var (xml, facts) in Produce(tag, "Alpha"))
        {
            var fact = Assert.Single(facts.OfType<XmlTagValueFact>());
            Assert.Equal("Alpha", fact.RawValue);
            Assert.Equal("Alpha", CommentedValues.TextAt(xml, fact.Line, fact.Column, fact.Length));
        }
    }

    [Fact]
    public void AnItemOfATuple_IsUnderlinedWhereItIsWritten()
    {
        var tag = new XmlTagDefinition
            { Tag = "T", ValueType = XmlValueType.TupleList, Slots = [TerrainSlot, ModelSlot] };
        foreach (var (xml, facts) in Produce(tag, "Alpha, Beta, Gamma, Beta"))
        {
            var slots = facts.OfType<XmlTupleSlotFact>().ToList();
            Assert.Equal(["Alpha", "Beta", "Gamma", "Beta"], slots.Select(s => s.Value));
            Assert.All(slots, s => Assert.Equal(s.Value, CommentedValues.TextAt(xml, s.Line, s.Column, s.Length)));
        }
    }

    [Fact]
    public void AnItemOfAListMap_IsUnderlinedWhereItIsWritten()
    {
        var tag = new XmlTagDefinition
            { Tag = "T", ValueType = XmlValueType.ListMap, Slots = [TerrainSlot, ModelSlot] };
        foreach (var (xml, facts) in Produce(tag, "Alpha, Beta, Gamma"))
        {
            var items = Assert.Single(Assert.Single(facts.OfType<XmlListMapFact>()).Occurrences).Items;
            Assert.Equal(["Alpha", "Beta", "Gamma"], items.Select(i => i.Text));
            Assert.All(items, i => Assert.Equal(i.Text, CommentedValues.TextAt(xml, i.Line, i.Column, i.Text.Length)));
        }
    }

    /// <summary>The handlers place a part of a value by its offset in it.</summary>
    [Fact]
    public void AnUnknownNameInAList_IsUnderlinedWhereItIsWritten()
    {
        var tag = new XmlTagDefinition
        {
            Tag = "T", ValueType = XmlValueType.NameReferenceList, ReferenceKind = ReferenceKind.Enum, Enum = Terrain
        };
        foreach (var (xml, facts) in Produce(tag, "Arctic, Beta, Gamma"))
        {
            var found = new DynamicEnumValueHandler()
                .Handle(Assert.Single(facts.OfType<XmlTagValueFact>()), XmlHandlerTestFixtures.EmptyCtx).ToList();
            Assert.Equal(["Beta", "Gamma"], found.Select(r =>
                CommentedValues.TextAt(xml, r.OverrideLine!.Value, r.OverrideColumn!.Value, r.OverrideLength!.Value)));
        }
    }

    [Fact]
    public void AStoryFileOfACampaign_IsUnderlinedWhereItIsWritten()
    {
        foreach (var written in CommentedValues.Of("Alpha, A.xml, Alpha, B.xml"))
        {
            var xml =
                $"<Campaigns>\r\n<Campaign Name=\"C\">\r\n<Story_Name>{written}</Story_Name>\r\n</Campaign>\r\n</Campaigns>";
            var facts = Facts(xml, new SchemaProviderBuilder(), new CampaignStoryAttachmentRule())
                .OfType<CampaignStoryAttachmentFact>().ToList();

            Assert.Equal(["A.xml", "B.xml"],
                facts.Select(f => CommentedValues.TextAt(xml, f.Line, f.Column, f.Length)).Distinct());
        }
    }

    /// <summary>The repair writes the value alone: the comments beside it stay where they are.</summary>
    [Fact]
    public void ASwapOfTwoValues_LeavesTheirComments()
    {
        const string xml = "<Root>\n<Spawn_Ability Name='A'>\n" +
                           "  <Min_Respawn_Time><!-- was 5 -->30.0</Min_Respawn_Time>\n" +
                           "  <Max_Respawn_Time>10.0 <!-- tuned --></Max_Respawn_Time>\n" +
                           "</Spawn_Ability>\n</Root>";

        var fact = Assert.Single(Facts(xml, new SchemaProviderBuilder(), new RespawnTimeOrderRule())
            .OfType<TagComparisonFact>());
        var repair = Assert.Single(new TagComparisonHandler().Handle(fact, XmlHandlerTestFixtures.EmptyCtx))
            .EngineRepair!;

        Assert.Equal(["10.0", "30.0"], repair.Edits.Select(e => e.NewText));
        Assert.Equal(["30.0", "10.0"],
            repair.Edits.Select(e => CommentedValues.TextAt(xml, e.Line, e.Column, e.Length)));
    }

    /// <summary>The facts of every commented spelling of a value, each with its document.</summary>
    private static IEnumerable<(string Xml, IReadOnlyList<XmlFact> Facts)> Produce(XmlTagDefinition tag, string value)
    {
        foreach (var written in CommentedValues.Of(value))
        {
            var xml = $"<Root>\r\n\t<Unit Name=\"U\">\r\n\t\t<T>{written}</T>\r\n\t</Unit>\r\n</Root>";
            yield return (xml, Facts(xml, new SchemaProviderBuilder()
                .WithObjectType(new GameObjectTypeDefinition { TypeName = "Unit", NameTag = "Name" })
                .WithTags("Unit", tag)));
        }
    }

    private static IReadOnlyList<XmlFact> Facts(string xml, SchemaProviderBuilder schema,
        params IXmlCrossTagRule[] rules)
    {
        return new XmlDocumentFactProducer(new FileHelper(new MockFileSystem()), schema.Build(),
            new FakeFileTypeRegistry().With(Uri, "Unit"), new XmlStructuralValidator(), rules).Produce(xml, Uri);
    }
}