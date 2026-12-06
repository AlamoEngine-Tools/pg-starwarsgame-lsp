// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Schema;

public enum ReferenceKind
{
    /// <summary>Non-reference type - no semantic constraint on the value.</summary>
    None,

    /// <summary>
    ///     Name attribute of an XML-defined object. See <see cref="XmlTagDefinition.ObjectType" /> for the resolved
    ///     target pool (e.g. Faction, SFXEvent, GameObjectType).
    /// </summary>
    XmlObject,

    /// <summary>
    ///     A reference to a workspace file registered in the file-type registry (or resolved by the
    ///     owning language layer). The tag's <c>referenceType</c> names the target file-type (e.g.
    ///     <c>StoryPlotManifest</c>, <c>StoryParser</c>, <c>LuaScript</c>). Drives go-to /
    ///     find-references / rename to the referenced file; the value is a file path (or, for
    ///     scripts, an extensionless name), not an object name.
    /// </summary>
    WorkspaceFile,

    /// <summary>.alo 3D model asset filename.</summary>
    ModelFile,

    /// <summary>.dds / .tga / .png texture or icon asset filename.</summary>
    TextureFile,

    /// <summary>Audio sample filename resolved by the engine SFX system.</summary>
    AudioFile,

    /// <summary>Alamo Engine tactical map file (.ted).</summary>
    MapFile,

    /// <summary>Animation bone name embedded in a 3D model.</summary>
    BoneName,

    /// <summary>Localisation string key (TEXT_xxx format).</summary>
    LocalisationKey,

    /// <summary>
    ///     Enum value, of the enum <see cref="XmlTagDefinition.Enum" /> resolves: schema-fixed or harvested
    ///     from game data. On a tag that names members by name, every token (see <see cref="EnumTokens" />).
    ///     Schema 3.0.0 folded the hardcoded sets, a reference kind of their own until then, into it (#503).
    /// </summary>
    Enum,

    /// <summary>Reference kind cannot be classified; LSP skips validation for this tag.</summary>
    Unknown
}