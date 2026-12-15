// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Xml.Parsing;
using PG.StarWarsGame.LSP.Xml.Tests.Fakes;
using PG.StarWarsGame.LSP.Xml.Tests.Util;

namespace PG.StarWarsGame.LSP.Xml.Tests.Parsing;

/// <summary>
///     A reference is recorded where its name is written, whatever comments the value holds. Rename edits
///     that span: counted on the text without the comments, it turned <c>&lt;!--Old_Cruiser,--&gt;</c> into
///     <c>&lt;!--Heavy_Cruiser-&gt;</c>, and the rest of the file became a comment.
/// </summary>
public sealed class ReferencePositionsTest
{
    private const string Uri = "file:///c.xml";

    /// <summary>Every way the parser reads names out of a value, with a value of that shape.</summary>
    public static TheoryData<string, string> Shapes => new()
    {
        { "enum", "Alpha, Beta" },
        { "inaccuracy", "Alpha, 15.0" },
        { "planetMode", "Alpha, land, Beta, space" },
        { "factionAi", "Alpha, Beta" },
        { "sfxMap", "ATTACK, Beta" },
        { "spawnTable", "Alpha, 2" },
        { "slots", "Alpha, Beta" },
        { "deathClone", "Alpha, Beta" },
        { "planetValue", "Alpha, 3" },
        { "forces", "Alpha, Beta, Gamma" },
        { "markup", "Alpha, DefaultMarkup" },
        { "storyFile", "Alpha.xml" },
        { "storyPairs", "Alpha, Beta.xml" },
        { "reference", "Alpha" },
        { "list", "Alpha, Beta, Gamma" },
        { "variant", "Alpha" }
    };

    [Theory]
    [MemberData(nameof(Shapes))]
    public async Task AReference_IsPlacedOnItsName(string shape, string value)
    {
        var expected = (await Parse(shape, value)).Index.References.Select(Name).ToList();
        Assert.NotEmpty(expected);

        foreach (var written in CommentedValues.Of(value))
        {
            var (xml, index) = await Parse(shape, written);

            Assert.Equal(expected, index.References.Select(Name));
            Assert.All(index.References, r => Assert.Equal(Name(r),
                CommentedValues.TextAt(xml, r.Line, r.Column, r.Length), true));
        }
    }

    [Fact]
    public async Task AGroupKey_IsPlacedOnItsName()
    {
        foreach (var written in CommentedValues.Of("Alpha"))
        {
            var (xml, index) = await Parse("group", written);

            var member = Assert.Single(index.GroupMemberships);
            Assert.Equal("Alpha", CommentedValues.TextAt(xml, member.TagLine, member.TagColumn, member.TagLength));
        }
    }

    /// <summary>The game joins the text on both sides of a comment, so this is one name.</summary>
    [Fact]
    public async Task ANameWithACommentInside_IsOneName_AndItsSpanHoldsTheComment()
    {
        var (xml, index) = await Parse("list", "Al<!--x-->pha, Beta");

        Assert.Equal(["Alpha", "Beta"], index.References.Select(Name));
        Assert.Equal(["Al<!--x-->pha", "Beta"],
            index.References.Select(r => CommentedValues.TextAt(xml, r.Line, r.Column, r.Length)));
    }

    /// <summary>The name without the namespace its id carries: an enum, a file kind, an owner.</summary>
    private static string Name(GameReference reference)
    {
        return reference.TargetId[(reference.TargetId.LastIndexOfAny(['/', ':', '$']) + 1)..];
    }

    private static async Task<(string Xml, DocumentIndex Index)> Parse(string shape, string value)
    {
        var xml = $"<Root>\r\n\t<Unit Name=\"U\">\r\n\t\t<T>{value}</T>\r\n\t</Unit>\r\n</Root>";
        var parser = new XmlGameDocumentParser(new FileHelper(new MockFileSystem()),
            new SchemaProviderBuilder()
                .WithObjectType(new GameObjectTypeDefinition { TypeName = "Unit", NameTag = "Name" })
                .WithTag(Tag(shape)).Build(),
            new FakeFileTypeRegistry().With("c.xml", "Unit").With(Uri, "Unit"),
            NullLogger<XmlGameDocumentParser>.Instance,
            TestParseCache.For(new FakeGameWorkspaceHost()), new AllowAllEaWContext());
        return (xml, await parser.ParseAsync(Uri, xml, 1, TestContext.Current.CancellationToken));
    }

    private static XmlTagDefinition Tag(string shape)
    {
        var unit = new GameObjectTypeDefinition { TypeName = "Unit", NameTag = "Name" };
        var text = new XmlTagDefinition { Tag = "T", ValueType = XmlValueType.NameReference };
        var named = text with { ReferenceKind = ReferenceKind.XmlObject, ObjectType = unit };
        var file = text with { ReferenceKind = ReferenceKind.WorkspaceFile, ReferenceTypeName = "StoryPlotManifest" };
        return shape switch
        {
            "enum" => text with
            {
                ReferenceKind = ReferenceKind.Enum,
                Enum = new EnumDefinition { Name = "Category", Kind = EnumKind.DynamicXml, Values = [] }
            },
            "inaccuracy" => text with { ValueType = XmlValueType.InaccuracyMap },
            "planetMode" => named with { SemanticType = TagSemanticType.PlanetModePairList },
            "factionAi" => named with { SemanticType = TagSemanticType.FactionAiPlayerPairList },
            "sfxMap" => text with { ValueType = XmlValueType.AbilitySfxMap },
            "spawnTable" => text with { ValueType = XmlValueType.UnitSpawnTable },
            "slots" => text with { ValueType = XmlValueType.TupleList, Slots = [Slot("One"), Slot("Two")] },
            "deathClone" => text with { ValueType = XmlValueType.DeathCloneSpec },
            "planetValue" => named with { SemanticType = TagSemanticType.PlanetValuePair },
            "forces" => text with { ValueType = XmlValueType.ForceDeploymentList },
            "markup" => text with { SemanticType = TagSemanticType.FactionMarkupPairList },
            "storyFile" => file,
            "storyPairs" => file with { SemanticType = TagSemanticType.FactionPlotFilePairList },
            "reference" => named,
            "list" => named with { ValueType = XmlValueType.GameObjectTypeReferenceList },
            "variant" => named with { SemanticType = TagSemanticType.VariantParent },
            "group" => named with { SemanticType = TagSemanticType.ReferenceGroup },
            _ => throw new ArgumentOutOfRangeException(nameof(shape), shape, null)
        };

        TupleSlotDefinition Slot(string label)
        {
            return new TupleSlotDefinition
                { Label = label, ReferenceKind = ReferenceKind.XmlObject, ObjectType = unit };
        }
    }
}