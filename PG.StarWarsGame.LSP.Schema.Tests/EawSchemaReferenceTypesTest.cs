// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Schema.Providers;
using PG.StarWarsGame.LSP.Schema.Yaml;

namespace PG.StarWarsGame.LSP.Schema.Tests;

/// <summary>
///     <c>references.yaml</c> declares the names a <c>referenceType</c> may give that are neither a game
///     object type nor a kind: the story's own names (#457). The server resolves them in code, through
///     <see cref="StoryReferenceTypes" />; the schema declares them so a consumer that only reads the
///     schema - the documentation site, the Lua stubs - can resolve every reference too. The file holds
///     names and descriptions only; what defines a name stays in the server.
/// </summary>
public sealed partial class EawSchemaReferenceTypesTest
{
    private static readonly Lazy<IReadOnlyList<ReferenceTypeDefinition>> References =
        new(() => YamlSchemaParser.ParseReferenceTypeFile(EawSchemaRepo.Read("references.yaml")));

    [Fact]
    public void TheShippedSchemaDeclaresExactlyTheStoryReferenceTypesTheServerResolves()
    {
        Assert.Equal(
            StoryReferenceTypes.All.Order(StringComparer.Ordinal),
            References.Value.Select(r => r.Name).Order(StringComparer.Ordinal));
    }

    [Fact]
    public void EveryReferenceTypeIsDescribed()
    {
        var undescribed = References.Value
            .Where(r => !r.Description.TryGetValue("en", out var text) || string.IsNullOrWhiteSpace(text))
            .Select(r => r.Name)
            .ToList();

        Assert.True(undescribed.Count == 0, "reference types without an English description: "
                                            + string.Join(", ", undescribed));
    }

    /// <summary>
    ///     End to end on the shipped data: the file parses on its own above, which would still pass if
    ///     the provider never looked at <c>references.yaml</c>.
    /// </summary>
    [Fact]
    public void TheShippedSchemaDirectory_LoadsItsReferenceTypes()
    {
        using var provider = new LocalFileSchemaProvider(
            EawSchemaRepo.Root, new FileSystem(), NullLogger<LocalFileSchemaProvider>.Instance);

        Assert.Equal(References.Value.Count, provider.AllReferenceTypes.Count);
        Assert.NotNull(provider.GetReferenceType(StoryReferenceTypes.Flag));
    }

    /// <summary>
    ///     Every <c>---@aetref XmlObject:&lt;Name&gt;</c> in the Lua stubs names something the schema
    ///     defines: a type, a kind or a reference type. Two named no such thing before #457.
    /// </summary>
    [Fact]
    public void EveryLuaObjectReferenceNamesATypeAKindOrAReferenceType()
    {
        var known = YamlSchemaParser.ParseTypeFile(EawSchemaRepo.Read("types.yaml")).Select(t => t.TypeName)
            .Concat(YamlSchemaParser.ParseKindFile(EawSchemaRepo.Read("kinds.yaml")).Select(k => k.Kind))
            .Concat(References.Value.Select(r => r.Name))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        var luaDirectory = Path.Combine(Path.GetDirectoryName(EawSchemaRepo.Root)!, "lua");

        var dangling = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var file in Directory.EnumerateFiles(luaDirectory, "*.d.lua"))
        foreach (Match match in ObjectReference().Matches(File.ReadAllText(file)))
            if (!known.Contains(match.Groups[1].Value))
                dangling.Add($"{Path.GetFileName(file)} -> {match.Groups[1].Value}");

        Assert.True(dangling.Count == 0,
            "---@aetref targets that are no type, kind or reference type:\n  " + string.Join("\n  ", dangling));
    }

    [GeneratedRegex(@"^---@aetref XmlObject:(\w+)", RegexOptions.Multiline)]
    private static partial Regex ObjectReference();
}