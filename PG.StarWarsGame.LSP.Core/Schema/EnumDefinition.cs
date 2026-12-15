// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Core.Schema;

public sealed record EnumDefinition
{
    public required string Name { get; init; }
    public EnumKind Kind { get; init; }
    public bool IsBitfield { get; init; }

    /// <summary>
    ///     Archive-root-relative path to the XML file that defines this enum at runtime (e.g.
    ///     "data/xml/enum/gameobjectcategorytype.xml").
    ///     Non-null only when <see cref="Kind" /> is <see cref="EnumKind.DynamicXml" />.
    /// </summary>
    public string? SourceFile { get; init; }

    /// <summary>
    ///     The file of <see cref="SourceFile" />, its anchor cut off: <c>data/xml/gameconstants.xml</c> of
    ///     <c>data/xml/gameconstants.xml$Armor_Types</c>. Null without a source.
    /// </summary>
    public string? SourcePath => SourceFile is { } source && source.IndexOf('$') is var at and >= 0
        ? source[..at]
        : SourceFile;

    /// <summary>
    ///     The element whose text lists the values, written after <c>$</c> in <see cref="SourceFile" />; null
    ///     when the elements of the file are the values themselves.
    /// </summary>
    public string? SourceAnchor => SourceFile is { } source && source.IndexOf('$') is var at and >= 0
        ? source[(at + 1)..]
        : null;

    /// <summary>The bare file name of <see cref="SourcePath" />, which the source is found by in a mod.</summary>
    public string? SourceFileName => SourcePath is { } path ? GamePaths.FileName(path) : null;

    public IReadOnlyDictionary<string, string> Description { get; init; } = new Dictionary<string, string>();
    public IReadOnlyList<SchemaNote> Notes { get; init; } = [];
    public required IReadOnlyList<EnumValueDefinition> Values { get; init; }
}