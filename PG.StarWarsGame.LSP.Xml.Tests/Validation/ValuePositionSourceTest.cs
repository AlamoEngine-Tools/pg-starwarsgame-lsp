// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation;

/// <summary>
///     An offset into a value becomes a position in the file in one place, <c>XmlUtility</c>, because a
///     comment inside the value stands between the two. Thirteen readers counted for themselves, and Rename
///     wrote into the comment.
/// </summary>
public sealed partial class ValuePositionSourceTest
{
    /// <summary>The files that may read where an element's content starts, and why that is no value position.</summary>
    private static readonly Dictionary<string, string> Allowed = new(StringComparer.Ordinal)
    {
        ["XmlUtility.cs"] = "the one place",
        ["XmlTagValueFact.cs"] = "advances from the positions XmlUtility gave it",
        ["XmlOnTypeFormattingHandler.cs"] = "compares the start of the content with the cursor",
        ["ValueEditFactory.cs"] = "tells an element with no end tag from one with a value",
        ["StoryThreadParser.cs"] = "the empty range of an element without a value"
    };

    [Fact]
    public void APositionInAValue_ComesFromXmlUtility()
    {
        // The solution's own projects: a checkout may hold further copies of the repository below it.
        var found = Directory.EnumerateDirectories(RepositoryFiles.Root, "PG.StarWarsGame.LSP.*")
            .SelectMany(p => Directory.EnumerateFiles(p, "*.cs", SearchOption.AllDirectories))
            .Where(f => !Excluded().IsMatch(f) && CountsForItself().IsMatch(File.ReadAllText(f)))
            .Select(f => Path.GetFileName(f)).Order(StringComparer.Ordinal);

        Assert.Equal(Allowed.Keys.Order(StringComparer.Ordinal), found);
    }

    [GeneratedRegex(@"\.InnerStartIndex\b|\bAdvancePosition\(|WithOffsets\([^;\n]*\.InnerHtml\b")]
    private static partial Regex CountsForItself();

    [GeneratedRegex(@"[\\/](bin|obj|node_modules)[\\/]|[\\/][^\\/]*\.Tests[\\/]")]
    private static partial Regex Excluded();
}