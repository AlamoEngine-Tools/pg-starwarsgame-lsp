// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Project;
using PG.StarWarsGame.LSP.Xml.Validation;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

/// <summary>
///     One id per category. A file the game drops is a Syntax error; everything the game reads is
///     an XML strictness warning, so silencing that group never hides a lost file.
/// </summary>
public sealed class XmlStructureHandlerTest
{
    private static readonly XmlStructureHandler Sut = new();

    public static TheoryData<XmlStrictnessCategory, DiagnosticId, DiagnosticLevel> Categories => new()
    {
        { XmlStrictnessCategory.MissingDeclaration, DiagnosticIds.XmlMissingDeclaration, DiagnosticLevel.Error },
        { XmlStrictnessCategory.EndTagMismatch, DiagnosticIds.XmlEndTagMismatch, DiagnosticLevel.Error },
        { XmlStrictnessCategory.EndTagCaseMismatch, DiagnosticIds.XmlEndTagCaseMismatch, DiagnosticLevel.Error },
        { XmlStrictnessCategory.StrayEndTag, DiagnosticIds.XmlStrayEndTag, DiagnosticLevel.Error },
        { XmlStrictnessCategory.EmptyRoot, DiagnosticIds.XmlEmptyRoot, DiagnosticLevel.Error },
        { XmlStrictnessCategory.MultipleRoots, DiagnosticIds.XmlMultipleRoots, DiagnosticLevel.Error },
        { XmlStrictnessCategory.AttributeSyntax, DiagnosticIds.XmlAttributeSyntax, DiagnosticLevel.Error },
        { XmlStrictnessCategory.CommentSyntax, DiagnosticIds.XmlCommentSyntax, DiagnosticLevel.Error },
        {
            XmlStrictnessCategory.UnexpectedEndOfFile, DiagnosticIds.XmlUnexpectedEndOfFile, DiagnosticLevel.Error
        },
        {
            XmlStrictnessCategory.MalformedDeclaration, DiagnosticIds.XmlMalformedDeclaration,
            DiagnosticLevel.Warning
        },
        { XmlStrictnessCategory.StrayAmpersand, DiagnosticIds.XmlStrayAmpersand, DiagnosticLevel.Warning },
        { XmlStrictnessCategory.StrictOnly, DiagnosticIds.XmlStrictOnly, DiagnosticLevel.Warning },
        {
            XmlStrictnessCategory.CharacterDataAfterChild, DiagnosticIds.XmlCharacterDataAfterChild,
            DiagnosticLevel.Warning
        },
        {
            XmlStrictnessCategory.UntrimmedValueCharacter, DiagnosticIds.XmlUntrimmedValueCharacter,
            DiagnosticLevel.Warning
        },
        { XmlStrictnessCategory.CommentInsideValue, DiagnosticIds.XmlCommentInsideValue, DiagnosticLevel.Warning }
    };

    [Theory]
    [MemberData(nameof(Categories))]
    public void EachCategory_HasItsOwnIdAndSeverity(XmlStrictnessCategory category, DiagnosticId id,
        DiagnosticLevel severity)
    {
        var fact = new XmlStructureFact("file:///test.xml", 3, 2, 5,
            new CatalogueText("XmlGameReader_NoRootElementGameDrops"), category);
        var d = Assert.Single(Sut.Handle(fact, XmlHandlerTestFixtures.EmptyCtx));
        Assert.Equal(id, d.Id);
        Assert.Equal(severity, d.Severity);
        Assert.Equal("No root element: The game drops the whole file.", d.Message);
    }

    // EaW reads a mismatched end tag with a message where FoC drops the file: the same id, a warning,
    // and a message that names both games.
    [Theory]
    [InlineData(XmlStrictnessCategory.EndTagMismatch, "XmlGameReader_EndTagDoesNotMatch",
        "End tag </Name> does not match <Unit>: Empire at War reads the file with a message, and Forces of Corruption drops the whole file.")]
    [InlineData(XmlStrictnessCategory.EndTagCaseMismatch, "XmlGameReader_EndTagDoesNotMatch",
        "End tag </Name> does not match <Unit>: Empire at War reads the file with a message, and Forces of Corruption drops the whole file.")]
    [InlineData(XmlStrictnessCategory.EndTagMismatch, "XmlGameReader_NeverClosedGameReadsWhere",
        "<Name> is never closed: Empire at War reads </Unit> in its place with a message, and Forces of Corruption drops the whole file.")]
    public void MismatchedEndTag_InAnEawProject_IsAWarningNamingBothGames(XmlStrictnessCategory category,
        string reason, string message)
    {
        var fact = new XmlStructureFact("file:///test.xml", 3, 2, 5, new CatalogueText(reason, "Name", "Unit"),
            category);
        var eaw = XmlHandlerTestFixtures.EmptyCtx with { Game = TargetGame.EAW };

        var d = Assert.Single(Sut.Handle(fact, eaw));

        Assert.Equal(XmlStructureHandler.IdOf(category), d.Id);
        Assert.Equal(DiagnosticLevel.Warning, d.Severity);
        Assert.Equal(message, d.Message);
    }

    [Fact]
    public void MismatchedEndTag_InAFocProject_StaysAnError()
    {
        var fact = new XmlStructureFact("file:///test.xml", 3, 2, 5,
            new CatalogueText("XmlGameReader_EndTagDoesNotMatch", "Name", "Unit"),
            XmlStrictnessCategory.EndTagMismatch);

        var d = Assert.Single(Sut.Handle(fact, XmlHandlerTestFixtures.EmptyCtx));

        Assert.Equal(DiagnosticLevel.Error, d.Severity);
    }

    [Fact]
    public void EveryCategory_IsMapped()
    {
        var mapped = Categories.Select(row => row.Data.Item1).ToHashSet();
        Assert.Equal(Enum.GetValues<XmlStrictnessCategory>().ToHashSet(), mapped);
    }

    [Fact]
    public void FileLevelErrors_AreInTheSyntaxGroup_TheRestInTheStrictnessGroup()
    {
        foreach (var row in Categories)
        {
            var id = row.Data.Item2;
            var severity = row.Data.Item3;
            Assert.Equal(
                (int)(severity == DiagnosticLevel.Error ? DiagnosticGroup.Syntax : DiagnosticGroup.XmlStrictness),
                id.Group);
        }
    }
}