// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Reflection;
using System.Text.RegularExpressions;
using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Core.Tests.Diagnostics;

/// <summary>
///     Guards the central id catalogue. Ids end up in suppression comments that users commit, so a
///     duplicate or a silently reassigned id would suppress the wrong diagnostic in their files -
///     these are the checks that make the catalogue safe to grow.
/// </summary>
public sealed class DiagnosticIdCatalogueTest
{
    private static IReadOnlyList<(string Name, DiagnosticId Id)> All()
    {
        return typeof(DiagnosticIds)
            .GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.FieldType == typeof(DiagnosticId))
            .Select(f => (f.Name, (DiagnosticId)f.GetValue(null)!))
            .ToList();
    }

    [Fact]
    public void Catalogue_IsNotEmpty()
    {
        Assert.NotEmpty(All());
    }

    // The failure this prevents: two diagnostics sharing an id means suppressing one silences the
    // other, in a file the user already committed.
    [Fact]
    public void Ids_AreUnique()
    {
        var duplicates = All()
            .GroupBy(e => e.Id)
            .Where(g => g.Count() > 1)
            .Select(g => $"{g.Key} <- {string.Join(", ", g.Select(e => e.Name))}")
            .ToList();

        Assert.Empty(duplicates);
    }

    [Fact]
    public void EveryId_RoundTripsThroughItsWireFormat()
    {
        foreach (var (name, id) in All())
        {
            Assert.True(DiagnosticId.TryParse(id.ToString(), out var parsed), name);
            Assert.Equal(id, parsed);
        }
    }

    // An id whose group is not in the enum cannot be described to the user or offered as a
    // "suppress this whole group" action.
    [Fact]
    public void EveryGroup_IsADeclaredDiagnosticGroup()
    {
        var declared = Enum.GetValues<DiagnosticGroup>().Select(g => (int)g).ToHashSet();

        var orphans = All()
            .Where(e => !declared.Contains(e.Id.Group))
            .Select(e => $"{e.Name} ({e.Id})")
            .ToList();

        Assert.Empty(orphans);
    }

    // ── default levels ───────────────────────────────────────────────────────

    // The level a rule is reported at unless its call site promotes or demotes it. A retired id is
    // raised nowhere, so it has none to declare.
    [Fact]
    public void EveryIdStillRaised_DeclaresADefaultLevel()
    {
        var undeclared = typeof(DiagnosticIds)
            .GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.FieldType == typeof(DiagnosticId))
            .Where(f => f.GetCustomAttribute<ObsoleteAttribute>() is null)
            .Where(f => f.GetCustomAttribute<DefaultLevelAttribute>() is null)
            .Select(f => f.Name)
            .ToList();

        Assert.Empty(undeclared);
    }

    // A suppression comment or a client hands the id back as text; the level belongs to the id, not
    // to the instance that happened to be declared.
    [Fact]
    public void DefaultLevel_IsFoundForAParsedId()
    {
        var declared = typeof(DiagnosticIds).GetField(nameof(DiagnosticIds.LuaStateRegisteredTwice))!
            .GetCustomAttribute<DefaultLevelAttribute>()!.Level;

        Assert.True(DiagnosticId.TryParse(DiagnosticIds.LuaStateRegisteredTwice.ToString(), out var parsed));
        Assert.Equal(declared, parsed.DefaultLevel);
    }

    [Fact]
    public void DefaultLevel_IsNullForAnIdNoRuleDeclares()
    {
        Assert.Null(new DiagnosticId(999, 9999).DefaultLevel);
    }

    [Fact]
    public void EveryGroup_HasAHumanReadableName()
    {
        foreach (var group in Enum.GetValues<DiagnosticGroup>())
            Assert.False(string.IsNullOrWhiteSpace(DiagnosticGroups.NameOf(group, TestCatalogues.English)));
    }

    // One line per group saying what it covers, next to its name, so a reader deciding whether to
    // silence a whole group knows what goes with it.
    [Fact]
    public void EveryGroup_HasADescription()
    {
        foreach (var group in Enum.GetValues<DiagnosticGroup>())
        {
            var description = DiagnosticGroups.DescriptionOf(group, TestCatalogues.English);
            Assert.False(string.IsNullOrWhiteSpace(description), group.ToString());
            Assert.NotEqual(group.ToString(), description);
        }
    }

    // ── rule descriptions ────────────────────────────────────────────────────

    // The documentation site builds a page per rule from these doc comments: its short description
    // is the summary's first sentence, its full description the summary and the remarks together.
    // Groups join this set as their rules are written up; every group is in it once #464 is done.
    private static readonly IReadOnlySet<DiagnosticGroup> DescribedGroups = new HashSet<DiagnosticGroup>
    {
        DiagnosticGroup.References,
        DiagnosticGroup.Enums,
        DiagnosticGroup.Structure,
        DiagnosticGroup.CrossTag,
        DiagnosticGroup.Variants,
        DiagnosticGroup.Values,
        DiagnosticGroup.Assets,
        DiagnosticGroup.Localisation,
        DiagnosticGroup.Story,
        DiagnosticGroup.Symbols,
        DiagnosticGroup.Engine,
        DiagnosticGroup.Syntax,
        DiagnosticGroup.XmlStrictness,
        DiagnosticGroup.Suppression,
        DiagnosticGroup.Preview,
        DiagnosticGroup.LuaAnalyzer
    };

    [Fact]
    public void EveryRuleOfADescribedGroup_HasASummaryAndADescription()
    {
        var undescribed = DocComments()
            .Where(d => !d.Retired && DescribedGroups.Contains((DiagnosticGroup)d.Id.Group))
            .Where(d => string.IsNullOrWhiteSpace(d.Summary) || string.IsNullOrWhiteSpace(d.Remarks))
            .Select(d => d.Name)
            .ToList();

        Assert.Empty(undescribed);
    }

    // The site marks a rule retired only when its summary opens with one of these words; without
    // them a retired id is listed as a live rule.
    [Fact]
    public void EveryRetiredRule_SaysSoInItsSummary()
    {
        var unmarked = DocComments()
            .Where(d => d.Retired)
            .Where(d => !d.Summary.StartsWith("No longer raised", StringComparison.Ordinal)
                        && !d.Summary.StartsWith("RETIRED", StringComparison.Ordinal))
            .Select(d => d.Name)
            .ToList();

        Assert.Empty(unmarked);
    }

    private sealed record DocComment(string Name, DiagnosticId Id, bool Retired, string Summary, string Remarks);

    // Reads the source as the site does: the /// block directly above a declaration, with the
    // attributes between them skipped, a wrapped one to its closing bracket.
    private static IReadOnlyList<DocComment> DocComments()
    {
        var ids = All().ToDictionary(e => e.Name, e => e.Id);
        var retired = typeof(DiagnosticIds)
            .GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.GetCustomAttribute<ObsoleteAttribute>() is not null)
            .Select(f => f.Name)
            .ToHashSet();
        var path = Path.Combine(RepositoryRoot(), "PG.StarWarsGame.LSP.Core", "Diagnostics", "DiagnosticIds.cs");

        var comments = new List<DocComment>();
        var doc = new List<string>();
        var attributeDepth = 0;
        foreach (var raw in File.ReadLines(path))
        {
            var line = raw.Trim();
            if (attributeDepth > 0 || line.StartsWith('['))
            {
                attributeDepth += line.Count(c => c == '[') - line.Count(c => c == ']');
                continue;
            }

            if (line.StartsWith("///", StringComparison.Ordinal))
            {
                doc.Add(line[3..]);
                continue;
            }

            var declaration = Regex.Match(line, @"public static readonly DiagnosticId (\w+)\s*=");
            if (declaration.Success)
            {
                var name = declaration.Groups[1].Value;
                var block = string.Join("\n", doc);
                comments.Add(new DocComment(name, ids[name], retired.Contains(name),
                    Section(block, "summary"), Section(block, "remarks")));
            }

            doc.Clear();
        }

        Assert.Equal(ids.Count, comments.Count);
        return comments;
    }

    private static string Section(string block, string tag)
    {
        var match = Regex.Match(block, $"<{tag}>(.*?)</{tag}>", RegexOptions.Singleline);
        return match.Success ? Regex.Replace(match.Groups[1].Value, @"\s+", " ").Trim() : "";
    }

    private static string RepositoryRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !dir.EnumerateFiles("*.slnx").Any())
            dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("No solution above the test binaries.");
    }
}