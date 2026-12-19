// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Core.Rename;

/// <summary>
///     Builds a <see cref="WorkspaceEdit" /> for renaming a dynamic-enum value (e.g. an Armor_Type or
///     GameObjectCategoryType entry), covering both its definition site and every referencing
///     occurrence. Separate from <see cref="XmlObjectRenameBuilder" /> because dynamic enum values are
///     tracked in <see cref="GameIndex.WorkspaceEnumValueDefinitions" />, a different shape than the
///     id-based <see cref="GameIndex.WorkspaceDefinitions" />/<see cref="GameIndex.WorkspaceReferences" />
///     model that builder relies on.
/// </summary>
public static class DynamicEnumValueRenameBuilder
{
    /// <exception cref="RenameRefusedException">
    ///     The value or a reference to it is not where the index has it, so the rename would be half done.
    /// </exception>
    public static WorkspaceEdit? Build(string enumName, string valueName, string newName, GameIndex index,
        IDocumentTextSource textSource, IMessageCatalog messages, ILogger logger)
    {
        if (!index.WorkspaceEnumValueDefinitions.TryGetValue(enumName, out var valueMap) ||
            !valueMap.TryGetValue(valueName, out var origin) || !origin.IsNavigable)
        {
            logger.LogDebug("Rename blocked: Enum value {Enum}/{Value} has no navigable workspace definition",
                enumName, valueName);
            return null;
        }

        if (index.LayerRankOfUri(origin.Uri) != index.LeafLayerRank)
        {
            logger.LogDebug(
                "Rename blocked: Enum value {Enum}/{Value} is defined in a dependency layer, not the leaf project",
                enumName, valueName);
            return null;
        }

        var edits = new RenameEdits(valueName, newName, textSource, messages);

        // A text list (gameconstants.xml's <Armor_Types>...</Armor_Types>) records where the value stands.
        // In an <EnumDefinition> file (gameobjectcategorytype.xml) the value IS the name of an element, and
        // only its line is recorded - see DynamicEnumExtractor.ParseEnumDefinitionFileWithLocations.
        if (origin.Column is { } column)
            edits.Replace(origin.Uri, origin.Line, column, valueName.Length);
        else
            edits.ReplaceElementName(origin);

        // Reference edits - every occurrence recorded as a GameReference with the synthetic
        // "enum:{EnumName}/{ValueName}" target id (see XmlGameDocumentParser.CollectEnumReferences).
        var id = $"enum:{enumName}/{valueName}";
        if (index.WorkspaceReferences.TryGetValue(id, out var refs))
            foreach (var r in refs)
                edits.Replace(r.DocumentUri, r.Line, r.Column, r.Length);

        logger.LogDebug("Rename enum value {Enum}/{Value} -> {NewName}: {Count} file(s)",
            enumName, valueName, newName, edits.Changes.Count);
        return edits.ToWorkspaceEdit();
    }
}