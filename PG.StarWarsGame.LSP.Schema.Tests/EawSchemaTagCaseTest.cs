// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Schema.Yaml;

namespace PG.StarWarsGame.LSP.Schema.Tests;

/// <summary>
///     How the engine matches a tag's name, as the schema records it (#458).
/// </summary>
/// <remarks>
///     Measured in the 2024 x64 build: the engine's tag tables upper-case every name when they are
///     built and upper-case the element's name before each lookup, so a tag read through them matches
///     in any case. The plot manifest has a parser of its own, which compares <c>Lua_Script</c> with
///     <c>_stricmp</c> and <c>Active_Plot</c> byte for byte. So one tag is case-sensitive, and a name
///     the schema spells two ways is one tag spelled twice.
/// </remarks>
public sealed class EawSchemaTagCaseTest
{
    [Fact]
    public void ATagFile_ReadsCaseSensitive()
    {
        var tags = YamlSchemaParser.ParseTagFile("""
                                                 tags:
                                                   - tag: Active_Plot
                                                     type: NameReference
                                                     caseSensitive: true
                                                   - tag: Lua_Script
                                                     type: NameReference
                                                 """);

        Assert.True(tags[0].CaseSensitive);
        Assert.False(tags[1].CaseSensitive);
    }

    [Fact]
    public void OnlyActivePlotIsCaseSensitive()
    {
        var caseSensitive = EawSchemaRepo.YamlFiles("tags")
            .SelectMany(file => YamlSchemaParser.ParseTagFile(EawSchemaRepo.Read(file)))
            .Where(tag => tag.CaseSensitive)
            .Select(tag => tag.Tag)
            .ToList();

        Assert.Equal(["Active_Plot"], caseSensitive);
    }

    /// <summary>
    ///     The engine does not tell <c>Texture_Name</c> from <c>texture_name</c>, so the schema spells
    ///     every name one way: title case, as the documentation site keys a tag page by its name.
    /// </summary>
    [Fact]
    public void NoTagNameIsSpelledInTwoCases()
    {
        var spellings = EawSchemaRepo.YamlFiles("tags")
            .SelectMany(file => YamlSchemaParser.ParseTagFile(EawSchemaRepo.Read(file))
                .Select(tag => (tag.Tag, File: file)))
            .GroupBy(t => t.Tag, StringComparer.OrdinalIgnoreCase)
            .Where(g => g.Select(t => t.Tag).Distinct(StringComparer.Ordinal).Count() > 1)
            .Select(g => string.Join(", ", g.Select(t => $"{t.Tag} ({t.File})").Distinct()))
            .ToList();

        Assert.True(spellings.Count == 0, "tag names spelled in more than one case:\n  "
                                          + string.Join("\n  ", spellings));
    }

    /// <summary>
    ///     The server words what a mis-cased tag does for some tags; each of them must be a tag the
    ///     schema marks, or the wording describes a check that never runs.
    /// </summary>
    [Fact]
    public void EveryWordedConsequenceNamesACaseSensitiveTag()
    {
        var caseSensitive = EawSchemaRepo.YamlFiles("tags")
            .SelectMany(file => YamlSchemaParser.ParseTagFile(EawSchemaRepo.Read(file)))
            .Where(tag => tag.CaseSensitive)
            .Select(tag => tag.Tag)
            .ToHashSet(StringComparer.Ordinal);

        Assert.All(CaseSensitiveTags.WordedTags, tag => Assert.Contains(tag, caseSensitive));
    }
}