// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Xml;

namespace PG.StarWarsGame.LSP.Core.Tests.Rename;

/// <summary>What a document says after a rename, which is what the author gets to see.</summary>
internal static class RenamedTexts
{
    public static string Apply(string text, WorkspaceEdit edit, string uri)
    {
        if (!edit.Changes!.TryGetValue(DocumentUri.From(uri), out var edits)) return text;
        foreach (var e in edits.OrderByDescending(e => e.Range.Start.Line)
                     .ThenByDescending(e => e.Range.Start.Character))
        {
            var start = XmlUtility.PositionToOffset(text, e.Range.Start.Line, e.Range.Start.Character);
            var end = XmlUtility.PositionToOffset(text, e.Range.End.Line, e.Range.End.Character);
            text = text[..start] + e.NewText + text[end..];
        }

        return text;
    }
}