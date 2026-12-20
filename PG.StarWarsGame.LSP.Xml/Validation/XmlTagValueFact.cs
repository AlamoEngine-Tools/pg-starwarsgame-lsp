// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using HtmlAgilityPack;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Xml;

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>Observation: a tag with a non-empty value was found at the given position.</summary>
/// <param name="OwningType">
///     The schema type that declares this tag on this element, where it is known. Needed because a
///     tag name alone does not identify a rule: the same name under two owners can carry different
///     bounds and different engine repairs. Null when the walk had no owning type in hand, which a
///     consumer must read as "cannot tell" rather than as a default.
/// </param>
public sealed record XmlTagValueFact(
    string DocumentUri,
    int Line,
    int Column,
    int Length,
    XmlTagDefinition Tag,
    string RawValue,
    string? OwningType = null) : XmlFact(DocumentUri, Line, Column, Length)
{
    /// <summary>
    ///     Where the value goes on after each comment inside it. <see cref="RawValue" /> is the value as
    ///     the game reads it, without them.
    /// </summary>
    private IReadOnlyList<(int Offset, int Line, int Column)> Continuations { get; init; } = [];

    /// <summary>The observation of <paramref name="node" />'s trimmed value; null when it has none.</summary>
    internal static XmlTagValueFact? Of(
        string documentUri, HtmlNode node, XmlTagDefinition tag, LineOffsetIndex lineIndex, string? owningType)
    {
        var value = node.InnerText.Trim();
        if (value.Length == 0) return null;

        var (line, column, length) = XmlUtility.GetValuePosition(node, lineIndex);
        return new XmlTagValueFact(documentUri, line, column, length, tag, value, owningType)
            { Continuations = XmlUtility.GetValueContinuations(node, lineIndex) };
    }

    /// <summary>Where the character at <paramref name="offset" /> of <see cref="RawValue" /> is written (0-based).</summary>
    public (int Line, int Column) PositionOf(int offset)
    {
        var (from, line, column) = (0, Line, Column);
        foreach (var continuation in Continuations)
            if (continuation.Offset <= offset)
                (from, line, column) = continuation;
        return XmlUtility.AdvancePosition(line, column, RawValue[from..], offset - from);
    }
}