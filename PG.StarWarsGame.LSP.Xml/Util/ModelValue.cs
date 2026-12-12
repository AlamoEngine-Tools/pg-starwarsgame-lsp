// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using HtmlAgilityPack;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Xml;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;
using LspRange = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Xml.Util;

/// <summary>One model name an XML value holds, with where it is written (0-based).</summary>
internal sealed record ModelName(string Name, int Line, int Column, int Length)
{
    /// <summary>The span the name is written at.</summary>
    public LspRange Range => new(new Position(Line, Column), new Position(Line, Column + Length));

    /// <summary>Whether <paramref name="position" /> is on the name.</summary>
    public bool Holds(Position position)
    {
        return position.Line == Line && position.Character >= Column && position.Character < Column + Length;
    }
}

/// <summary>
///     The model names of one XML value: the name of a model tag, or the model items of a slotted tuple.
/// </summary>
/// <remarks>
///     What "Preview model" and go-to-definition both read, so they cannot disagree about what a model
///     name is or where it sits. A model tag's names are split as the existence check splits them
///     (<see cref="AssetValueNames" />), so a name with a space in it stays one name.
/// </remarks>
/// <param name="Slotted">Whether the value is a tuple, of which only some items name a model.</param>
/// <param name="Names">The model names, in the order the value writes them.</param>
internal sealed record ModelValue(bool Slotted, IReadOnlyList<ModelName> Names)
{
    /// <summary>The name <paramref name="position" /> is on, or null when it is on none.</summary>
    public ModelName? At(Position position)
    {
        return Names.FirstOrDefault(n => n.Holds(position));
    }

    /// <summary>
    ///     The model names the value of <paramref name="node" /> holds; null for no element, one that has
    ///     children rather than a value, a tag the schema does not know and a tag that names no model.
    /// </summary>
    public static ModelValue? Of(ParsedXmlDocument parsed, HtmlNode? node, ISchemaProvider schema, GameIndex index)
    {
        if (node is null || node.ChildNodes.Any(c => c.NodeType == HtmlNodeType.Element))
            return null;

        if (schema.GetTag(node.Name) is not { } tag)
            return null;

        if (tag.Slots.Count > 0)
        {
            var isKey = tag.ValueType == XmlValueType.ListMap ? ListMapKeys.FromIndex(tag, index) : null;
            return new ModelValue(true,
            [
                .. TupleItems.Read(tag, node.InnerText, isKey)
                    .Where(item => item.Slot?.ReferenceKind == ReferenceKind.ModelFile)
                    .Select(item => NameAt(parsed, node, item.Text, item.Offset, item.Text.Length))
            ]);
        }

        if (tag.ReferenceKind != ReferenceKind.ModelFile)
            return null;

        return new ModelValue(false,
        [
            .. AssetValueNames.Of(node.InnerText, tag.ValueType)
                .Select(name => NameAt(parsed, node, name.Name, name.Offset, name.Length))
        ]);
    }

    private static ModelName NameAt(ParsedXmlDocument parsed, HtmlNode node, string name, int offset, int length)
    {
        var (line, column, _) = XmlUtility.GetInnerOffsetValuePosition(node, offset, length, parsed.LineIndex);
        return new ModelName(name, line, column, length);
    }
}