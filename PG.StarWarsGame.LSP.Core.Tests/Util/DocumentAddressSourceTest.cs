// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;

namespace PG.StarWarsGame.LSP.Core.Tests.Util;

/// <summary>
///     Two spellings of one path are one document, as the game reads one file, so document addresses are
///     compared through <c>DocumentUris</c>. Compared letter by letter, a story file opened under another
///     spelling got no story diagnostics, and a story edit under two spellings wrote the file twice.
/// </summary>
public sealed partial class DocumentAddressSourceTest
{
    /// <summary>The files that compare addresses letter by letter on purpose, how often, and why.</summary>
    private static readonly Dictionary<string, (int Count, string Why)> Allowed = new(StringComparer.Ordinal)
    {
        ["FileReferenceRenameBuilder.cs"] = (1, "a rename that changes only the case still renames the file"),
        ["ProjectIndexSerializer.cs"] = (2,
            "whether rebasing changed the string, not whether two addresses name one document")
    };

    [Fact]
    public void ADocumentAddress_IsComparedThroughDocumentUris()
    {
        // The solution's own projects: a checkout may hold further copies of the repository below it.
        var found = Directory.EnumerateDirectories(RepositoryFiles.Root, "PG.StarWarsGame.LSP.*")
            .SelectMany(p => Directory.EnumerateFiles(p, "*.cs", SearchOption.AllDirectories))
            .Where(f => !Excluded().IsMatch(f))
            .Select(f => (Name: Path.GetFileName(f), Count: LetterByLetter().Count(File.ReadAllText(f))))
            .Where(f => f.Count > 0)
            .OrderBy(f => f.Name, StringComparer.Ordinal)
            .Select(f => $"{f.Name} {f.Count}");

        Assert.Equal(Allowed.OrderBy(a => a.Key, StringComparer.Ordinal).Select(a => $"{a.Key} {a.Value.Count}"),
            found);
    }

    /// <summary>
    ///     An address named <c>...Uri</c> in an ordinal <c>string.Equals</c>, on both sides of <c>==</c> or
    ///     <c>!=</c>, or as the key of an ordinal grouping, set or dictionary.
    /// </summary>
    [GeneratedRegex(@"string\.Equals\([^;]*?[uU]ri\b[^;]*?StringComparison\.Ordinal\)"
                    + @"|[\w.]*[uU]ri\s*[!=]=\s*[\w.]*[uU]ri\b"
                    + @"|[uU]ri\w*\)?\s*,\s*StringComparer\.Ordinal\)")]
    private static partial Regex LetterByLetter();

    [GeneratedRegex(@"[\\/](bin|obj|node_modules)[\\/]|[\\/][^\\/]*\.(Tests|Testing)[\\/]")]
    private static partial Regex Excluded();
}