// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>One entry of a damage or armour list, where it is written.</summary>
public sealed record DamageListEntry(string Name, int Line, int Column);

/// <summary>
///     The <c>Damage_Types</c> list of a document: every entry of every occurrence of the tag, in document
///     order. The position is the first occurrence's tag.
/// </summary>
public sealed record DamageTypeListFact(
    string DocumentUri,
    int Line,
    int Column,
    int Length,
    IReadOnlyList<DamageListEntry> Entries
) : XmlFact(DocumentUri, Line, Column, Length);

/// <summary>
///     The <c>Armor_Types</c> list of a document: every entry of every occurrence of the tag, in document
///     order. The position is the first occurrence's tag.
/// </summary>
public sealed record ArmorTypeListFact(
    string DocumentUri,
    int Line,
    int Column,
    int Length,
    IReadOnlyList<DamageListEntry> Entries
) : XmlFact(DocumentUri, Line, Column, Length);

/// <summary>
///     A <c>Damage_Types</c> or <c>Armor_Types</c> list longer than the game reads. The position is the
///     first entry it ignores.
/// </summary>
public sealed record DamageListOverflowFact(
    string DocumentUri,
    int Line,
    int Column,
    int Length,
    string Tag,
    int Count,
    string FirstIgnored
) : XmlFact(DocumentUri, Line, Column, Length);
