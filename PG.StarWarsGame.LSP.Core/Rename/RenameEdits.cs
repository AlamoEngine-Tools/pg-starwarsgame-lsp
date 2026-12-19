// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using HtmlAgilityPack;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Core.Xml;
using LspRange = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Core.Rename;

/// <summary>
///     The edits of one rename, all of them or none. Each place is checked against what its file says: a
///     position the index holds may be older than the text, and an edit there would write the new name over
///     something else. A place that does not hold the name ends the rename with a
///     <see cref="RenameRefusedException" />, since a name left behind names nothing any more.
/// </summary>
/// <param name="name">The name as the index has it. Files may write it in another case.</param>
internal sealed class RenameEdits(
    string name,
    string newName,
    IDocumentTextSource textSource,
    IMessageCatalog messages)
{
    private readonly Dictionary<DocumentUri, List<TextEdit>> _changes = new();
    private readonly Dictionary<string, string[]?> _lines = new(StringComparer.Ordinal);
    private readonly Dictionary<string, ParsedXmlDocument?> _parsed = new(StringComparer.Ordinal);

    /// <summary>The edits by document; empty when there was nothing to rename.</summary>
    public IReadOnlyDictionary<DocumentUri, List<TextEdit>> Changes => _changes;

    /// <summary>The edits as the protocol sends them; null when there was nothing to rename.</summary>
    public WorkspaceEdit? ToWorkspaceEdit()
    {
        return _changes.Count == 0
            ? null
            : new WorkspaceEdit
            {
                Changes = _changes.ToDictionary(kvp => kvp.Key, kvp => (IEnumerable<TextEdit>)kvp.Value)
            };
    }

    /// <summary>
    ///     Renames the span the index recorded. A document that cannot be read is edited unchecked: the
    ///     editor, which applies the edit, may still hold it.
    /// </summary>
    public void Replace(string uri, int line, int column, int length)
    {
        if (Lines(uri) is { } lines && !Says(lines, line, column, length)) throw Refusal(uri, line);

        var range = new LspRange(new Position(line, column), new Position(line, column + length));
        var key = DocumentUri.From(uri);
        if (!_changes.TryGetValue(key, out var edits)) _changes[key] = edits = [];
        // One place once: a story event is indexed both as a StoryEvent and as a StoryParser object, and
        // the client rejects the whole edit when a document carries the same span twice.
        if (!edits.Any(e => e.Range.Equals(range)))
            edits.Add(new TextEdit { NewText = newName, Range = range });
    }

    /// <summary>Renames the object on the origin's line whose <paramref name="nameTag" /> attribute is the name.</summary>
    public void ReplaceObjectName(FileOrigin origin, string nameTag)
    {
        var document = Parsed(origin.Uri);
        var node = ElementOnLine(document, origin.Line,
            n => name.Equals(XmlUtility.GetNameAttributeValue(n, nameTag), StringComparison.OrdinalIgnoreCase));
        if (node is null || XmlUtility.FindAttributeValue(node, nameTag, document!.LineIndex) is not { } value)
            throw Refusal(origin.Uri, origin.Line);
        Replace(origin.Uri, value.Line, value.Column, value.Length);
    }

    /// <summary>Renames the element on the origin's line that is itself called the name, in both of its tags.</summary>
    public void ReplaceElementName(FileOrigin origin)
    {
        var document = Parsed(origin.Uri);
        var node = ElementOnLine(document, origin.Line, n => name.Equals(n.Name, StringComparison.OrdinalIgnoreCase));
        if (node is null) throw Refusal(origin.Uri, origin.Line);

        ReplaceAt(node.StreamPosition + "<".Length);
        if (node.EndNode is { } end && !ReferenceEquals(end, node) && end.Line >= node.Line)
            ReplaceAt(end.StreamPosition + "</".Length);
        return;

        void ReplaceAt(int offset)
        {
            var (line, column) = document!.LineIndex.GetPosition(offset);
            Replace(origin.Uri, line, column, name.Length);
        }
    }

    /// <summary>The refusal that names the place that should have held the name.</summary>
    /// <param name="line">0-based, as everywhere but in the message.</param>
    public RenameRefusedException Refusal(string uri, int line)
    {
        return new RenameRefusedException(messages.Format("Rename_NameNotOnLine", name, line + 1,
            Uri.UnescapeDataString(uri[(uri.LastIndexOf('/') + 1)..])));
    }

    private bool Says(string[] lines, int line, int column, int length)
    {
        return line < lines.Length && column + length <= lines[line].Length &&
               lines[line].AsSpan(column, length).Equals(name, StringComparison.OrdinalIgnoreCase);
    }

    private static HtmlNode? ElementOnLine(ParsedXmlDocument? document, int line, Func<HtmlNode, bool> wanted)
    {
        return document?.Html.DocumentNode.Descendants().FirstOrDefault(n =>
            n.NodeType == HtmlNodeType.Element && XmlUtility.GetLine(n) == line && wanted(n));
    }

    private string[]? Lines(string uri)
    {
        if (!_lines.TryGetValue(uri, out var lines))
            _lines[uri] = lines = textSource.GetText(uri)?.Text.Split('\n');
        return lines;
    }

    private ParsedXmlDocument? Parsed(string uri)
    {
        if (!_parsed.TryGetValue(uri, out var parsed))
            _parsed[uri] = parsed = textSource.GetText(uri) is { } text ? ParsedXmlDocument.Parse(text.Text) : null;
        return parsed;
    }
}