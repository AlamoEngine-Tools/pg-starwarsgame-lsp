// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Core.Rename;

public static class XmlObjectRenameBuilder
{
    /// <summary>
    ///     Renames an object: its definition and every reference to it, in XML and Lua. Null when the
    ///     project does not own the object, so there is nothing of its own to rename.
    /// </summary>
    /// <param name="typeName">
    ///     The type whose object is renamed - every type is an id space of its own, so a same-named
    ///     object of another type and the references that mean it stay. Null renames the id in every
    ///     type, for a story symbol indexed under two types for one element.
    /// </param>
    /// <exception cref="RenameRefusedException">
    ///     A definition or a reference is not where the index has it, so the rename would be half done.
    /// </exception>
    public static WorkspaceEdit? Build(
        string id, string? typeName, string newName, GameIndex index, ISchemaProvider schema,
        IDocumentTextSource textSource, IMessageCatalog messages, ILogger logger)
    {
        if (!index.IsLeafOwned(id, typeName))
        {
            logger.LogDebug("Rename blocked: {Id} is not exclusively defined in the leaf layer", id);
            return null;
        }

        // An ability's id carries the object it belongs to; its files name the ability alone.
        var name = id[(id.LastIndexOf(GameIndex.OwnerScopeSeparator) + 1)..];
        var edits = new RenameEdits(name, newName, textSource, messages);

        foreach (var symbol in index.DefinitionsOf(id, typeName))
        {
            if (symbol.Origin is not FileOrigin origin) continue;
            var objectType = symbol.TypeName is not null ? schema.GetObjectType(symbol.TypeName) : null;
            if (objectType is { NameTag: null })
            {
                logger.LogDebug("Rename blocked: {Id} is a singleton, named by its type", id);
                return null;
            }

            if (objectType?.NameTag is { } nameTag)
                edits.ReplaceObjectName(origin, nameTag);
            // A symbol whose type is no schema object type (story events, flags, notifications) carries the
            // exact place of its name instead.
            else if (origin.Column is { } column && StoryReferenceTypes.IsStorySymbolType(symbol.TypeName))
                edits.Replace(origin.Uri, origin.Line, column, name.Length);
            else
                throw edits.Refusal(origin.Uri, origin.Line);
        }

        foreach (var reference in index.ReferencesTo(id, typeName))
            edits.Replace(reference.DocumentUri, reference.Line, reference.Column, reference.Length);

        logger.LogDebug("Rename XmlObject {Id} -> {NewName}: {Count} file(s)", id, newName, edits.Changes.Count);
        return edits.ToWorkspaceEdit();
    }
}