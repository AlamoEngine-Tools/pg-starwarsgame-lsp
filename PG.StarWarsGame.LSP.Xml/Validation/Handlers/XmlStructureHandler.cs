// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     Publishes the structural findings of <see cref="XmlStructuralValidator" />, one id per
///     category. A file the game drops is an Error in the Syntax group; everything the game reads
///     is a Warning in the XML strictness group.
/// </summary>
public sealed class XmlStructureHandler : XmlDiagnosticsHandler<XmlStructureFact>
{
    // The level is each id's own: Error for the Syntax ids, Warning for the XML strictness ones.
    private static readonly IReadOnlyDictionary<XmlStrictnessCategory, DiagnosticId> ByCategory =
        new Dictionary<XmlStrictnessCategory, DiagnosticId>
        {
            [XmlStrictnessCategory.MissingDeclaration] = DiagnosticIds.XmlMissingDeclaration,
            [XmlStrictnessCategory.EndTagMismatch] = DiagnosticIds.XmlEndTagMismatch,
            [XmlStrictnessCategory.EndTagCaseMismatch] = DiagnosticIds.XmlEndTagCaseMismatch,
            [XmlStrictnessCategory.StrayEndTag] = DiagnosticIds.XmlStrayEndTag,
            [XmlStrictnessCategory.EmptyRoot] = DiagnosticIds.XmlEmptyRoot,
            [XmlStrictnessCategory.MultipleRoots] = DiagnosticIds.XmlMultipleRoots,
            [XmlStrictnessCategory.AttributeSyntax] = DiagnosticIds.XmlAttributeSyntax,
            [XmlStrictnessCategory.CommentSyntax] = DiagnosticIds.XmlCommentSyntax,
            [XmlStrictnessCategory.UnexpectedEndOfFile] = DiagnosticIds.XmlUnexpectedEndOfFile,
            [XmlStrictnessCategory.MalformedDeclaration] = DiagnosticIds.XmlMalformedDeclaration,
            [XmlStrictnessCategory.StrayAmpersand] = DiagnosticIds.XmlStrayAmpersand,
            [XmlStrictnessCategory.StrictOnly] = DiagnosticIds.XmlStrictOnly,
            [XmlStrictnessCategory.CharacterDataAfterChild] = DiagnosticIds.XmlCharacterDataAfterChild,
            [XmlStrictnessCategory.UntrimmedValueCharacter] = DiagnosticIds.XmlUntrimmedValueCharacter,
            [XmlStrictnessCategory.CommentInsideValue] = DiagnosticIds.XmlCommentInsideValue
        };

    /// <inheritdoc />
    /// <remarks>Every result carries its own id; this is only the registry's fallback.</remarks>
    public override DiagnosticId? DefaultId => DiagnosticIds.XmlStrictOnly;

    /// <summary>The category a published diagnostic code stands for; false for any other code.</summary>
    public static bool TryGetCategory(string? code, out XmlStrictnessCategory category)
    {
        foreach (var (c, id) in ByCategory)
            if (string.Equals(id.ToString(), code, StringComparison.OrdinalIgnoreCase))
            {
                category = c;
                return true;
            }

        category = default;
        return false;
    }

    /// <summary>The id a category is published under.</summary>
    public static DiagnosticId IdOf(XmlStrictnessCategory category)
    {
        return ByCategory[category];
    }

    protected override IEnumerable<XmlDiagnosticResult> Handle(XmlStructureFact fact, DiagnosticsContext ctx)
    {
        return [new XmlDiagnosticResult(ctx.Messages.Format(fact.Reason), Id: ByCategory[fact.Category])];
    }
}