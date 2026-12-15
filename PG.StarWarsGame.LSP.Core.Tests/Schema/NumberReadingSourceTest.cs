// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;

namespace PG.StarWarsGame.LSP.Core.Tests.Schema;

/// <summary>
///     A number or a switch written in a tag is read by <c>EngineNumber</c> and <c>EngineBoolean</c>, so it reads
///     the same everywhere and as the game reads it. About 40 readers parsed for themselves: a German Windows
///     read 0.66 as 66, <c>2.0f</c> passed the number check and was then skipped, and <c>Yes</c> turned no
///     switch on.
/// </summary>
public sealed partial class NumberReadingSourceTest
{
    /// <summary>The files that parse a number themselves, how often, and why what they parse is no tag value.</summary>
    private static readonly Dictionary<string, (int Count, string Why)> Allowed = new(StringComparer.Ordinal)
    {
        ["EngineNumber.cs"] = (7, "the one reader"),
        ["AnimationClipFiles.cs"] = (1, "the take number in an animation's file name"),
        ["DiagnosticId.cs"] = (2, "the group and number of a diagnostic id"),
        ["SuppressionMatcher.cs"] = (1, "the group of a diagnostic id in a suppression"),
        ["ModelLevelTag.cs"] = (1, "the number a bone or mesh name ends in"),
        ["WeaponSectionBuilder.cs"] = (1, "the number a bone name ends in"),
        ["CallstackParser.cs"] = (1, "a line number in the debugger's call stack"),
        ["LuaAnalyzerInstances.cs"] = (1, "a process id, the name of a folder"),
        ["LuaStoryMachineExtractor.cs"] = (1, "a number literal in Lua"),
        ["LorettaDiagnosticIds.cs"] = (1, "the code of a Lua parser diagnostic"),
        ["SymbolPageFilter.cs"] = (1, "a layer rank in an origin key"),
        ["Program.cs"] = (1, "the port on the command line"),
        ["DialogArgValueHandler.cs"] = (1,
            "whether a dialog argument is written as a plain number; the dialog reads it with its own atoi"),
        ["StoryThreadParser.cs"] = (1, "the slot number in a tag name such as Event_Param3"),
        ["StoryDocumentSymbolCollector.cs"] = (1, "the slot number in a tag name such as Event_Param3"),
        ["StoryXmlWriter.cs"] = (1, "the slot number in a tag name such as Event_Param3"),
        ["XmlCompletionHandler.cs"] = (1, "the slot number in the tag name being typed")
    };

    [Fact]
    public void ANumberInATag_IsReadByTheEngineReaders()
    {
        // The solution's own projects: a checkout may hold further copies of the repository below it.
        var found = Directory.EnumerateDirectories(RepositoryFiles.Root, "PG.StarWarsGame.LSP.*")
            .SelectMany(p => Directory.EnumerateFiles(p, "*.cs", SearchOption.AllDirectories))
            .Where(f => !Excluded().IsMatch(f))
            .Select(f => (Name: Path.GetFileName(f), Count: BareParse().Count(File.ReadAllText(f))))
            .Where(f => f.Count > 0)
            .OrderBy(f => f.Name, StringComparer.Ordinal)
            .Select(f => $"{f.Name} {f.Count}");

        Assert.Equal(Allowed.OrderBy(a => a.Key, StringComparer.Ordinal).Select(a => $"{a.Key} {a.Value.Count}"),
            found);
    }

    [GeneratedRegex(@"\b(int|uint|long|ulong|short|ushort|byte|sbyte|float|double|decimal|bool)\.(Try)?Parse\b")]
    private static partial Regex BareParse();

    [GeneratedRegex(@"[\\/](bin|obj|node_modules)[\\/]|[\\/][^\\/]*\.(Tests|Testing)[\\/]")]
    private static partial Regex Excluded();
}