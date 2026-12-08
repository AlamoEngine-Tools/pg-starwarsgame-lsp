// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Schema.Providers;
using PG.StarWarsGame.LSP.Story.Dialog;

namespace PG.StarWarsGame.LSP.Story.Tests.Dialog;

/// <summary>
///     The game's dialog keyword table (FoC x64, measured) and the schema's <c>StoryDialogCommand</c> enum
///     describe the same commands: a command the schema lacks reads as unknown, and one the game lacks drops
///     the whole script.
/// </summary>
public sealed class StoryDialogKeywordsTest
{
    private static readonly Lazy<EnumDefinition> Schema = new(() =>
    {
        var provider = new LocalFileSchemaProvider(SchemaRoot(), new FileSystem(),
            NullLogger<LocalFileSchemaProvider>.Instance);
        provider.Load();
        return provider.GetEnum("StoryDialogCommand")
               ?? throw new InvalidOperationException("The schema has no StoryDialogCommand enum.");
    });

    private static IEnumerable<StoryDialogKeyword> Commands =>
        StoryDialogKeywords.All.Where(k => k.Name != StoryDialogKeywords.ChapterHeader);

    [Fact]
    public void TheTable_IsTheGames()
    {
        Assert.Equal(21, StoryDialogKeywords.All.Count);
        Assert.Equal(StoryDialogKeywords.ChapterHeader, StoryDialogKeywords.All[^1].Name);
        Assert.Equal(StoryDialogArgKind.Colour, StoryDialogKeywords.Find("textcolor")!.Kind);
        Assert.Null(StoryDialogKeywords.Find("CLEAR_TEXT"));
    }

    [Fact]
    public void TheSchemaEnum_NamesEveryCommandOfTheGame_AndNoOther()
    {
        Assert.Equal(Commands.Select(k => k.Name).Order(), Schema.Value.Values.Select(v => v.Name).Order());
    }

    // A colour's fourth value is optional because the game reads it only when a word follows.
    [Fact]
    public void TheSchemaParameters_AreTheWordsEachCommandReads()
    {
        foreach (var keyword in Commands)
        {
            var value = Schema.Value.Values.Single(v => v.Name == keyword.Name);
            var parameters = value.Params ?? [];

            Assert.True(keyword.RequiredArgs == parameters.Count(p => !p.Optional), keyword.Name);
            Assert.True((keyword.Kind == StoryDialogArgKind.Colour ? 1 : 0) == parameters.Count(p => p.Optional),
                keyword.Name);
            if (keyword.Kind is StoryDialogArgKind.Int or StoryDialogArgKind.Colour)
                Assert.All(parameters, p => Assert.Contains(p.ValueType,
                    new[] { XmlValueType.Int, XmlValueType.UInt, XmlValueType.Boolean }));
        }
    }

    private static string SchemaRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !dir.EnumerateFiles("*.slnx").Any())
            dir = dir.Parent;
        return dir is null
            ? throw new InvalidOperationException("No solution above the test binaries.")
            : Path.Combine(dir.FullName, "schema", "eaw");
    }
}
