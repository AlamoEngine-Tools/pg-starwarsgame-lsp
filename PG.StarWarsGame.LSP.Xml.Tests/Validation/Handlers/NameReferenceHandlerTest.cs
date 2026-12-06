// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

public sealed class NameReferenceHandlerTest
{
    private static readonly NameReferenceHandler Sut = new();

    private static readonly XmlTagDefinition Tag =
        XmlHandlerTestFixtures.MakeTag("Alt_Name", XmlValueType.NameReference);

    [Theory]
    [InlineData("SomeName")]
    [InlineData("Bone_Root")]
    public void Non_empty_values_return_no_diagnostics(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        Assert.Empty(results);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Empty_values_return_error(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        var d = Assert.Single(results);
        Assert.Equal(XmlDiagnosticSeverity.Error, d.Severity);
    }

    [Fact]
    public void Wrong_type_returns_no_diagnostics()
    {
        var floatTag = XmlHandlerTestFixtures.MakeTag("Speed", XmlValueType.Float);
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(floatTag, ""), XmlHandlerTestFixtures.EmptyCtx)
            .ToList();
        Assert.Empty(results);
    }

    /// <summary>
    ///     A name of a schema-fixed enum member is <see cref="DynamicEnumValueHandler" />'s to judge, with the
    ///     tag's value groups; this check reporting it too gave one misspelling two errors (#503).
    /// </summary>
    [Fact]
    public void AnUnknownEnumMemberName_IsNotThisChecksToReport()
    {
        var tag = new XmlTagDefinition
        {
            Tag = "Type",
            ValueType = XmlValueType.NameReference,
            ReferenceKind = ReferenceKind.Enum,
            Enum = new EnumDefinition
            {
                Name = "AbilityType", Kind = EnumKind.SchemaFixed,
                Values = [new EnumValueDefinition { Name = "HUNT" }]
            }
        };

        Assert.Empty(Sut.Handle(XmlHandlerTestFixtures.MakeFact(tag, "UNKNOWN_ABILITY"),
            XmlHandlerTestFixtures.EmptyCtx));
    }
}