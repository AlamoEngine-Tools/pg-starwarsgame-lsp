// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Diagnostics;
using System.Reflection;
using System.Text.Json;
using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Server.Tests;

/// <summary>
///     The rule catalogue the server writes for <c>--list-rules</c> (#464): what the documentation site
///     builds a page per rule from.
/// </summary>
public sealed class RuleCatalogueTest
{
    private static readonly IReadOnlyList<RuleEntry> s_rules = RuleCatalogue.Read(TestCatalogues.English);

    private static IReadOnlyList<(string Name, DiagnosticId Id)> Declared()
    {
        return typeof(DiagnosticIds)
            .GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.FieldType == typeof(DiagnosticId))
            .Select(f => (f.Name, (DiagnosticId)f.GetValue(null)!))
            .ToList();
    }

    private static RuleEntry Rule(string name)
    {
        return Assert.Single(s_rules, r => r.Name == name);
    }

    [Fact]
    public void EveryDeclaredRule_IsListedOnce_InTheOrderOfItsId()
    {
        Assert.Equal(
            Declared().Select(d => d.Id.ToString()).Order(StringComparer.Ordinal),
            s_rules.Select(r => r.Id));
    }

    [Fact]
    public void NoRule_HasAnEmptyField()
    {
        var empty = s_rules
            .Where(r => string.IsNullOrWhiteSpace(r.ShortDescription)
                        || string.IsNullOrWhiteSpace(r.FullDescription)
                        || string.IsNullOrWhiteSpace(r.Group.Id)
                        || string.IsNullOrWhiteSpace(r.Group.Name)
                        || string.IsNullOrWhiteSpace(r.Group.Description))
            .Select(r => r.Id)
            .ToList();

        Assert.Empty(empty);
    }

    // A retired rule is reported nowhere, so it has no level to give.
    [Fact]
    public void ARule_HasItsLevel_UnlessItIsRetired()
    {
        Assert.Contains(s_rules, r => r.Retired);
        Assert.All(s_rules, r => Assert.Equal(r.Retired, r.Level is null));
        Assert.Equal("hint", Rule(nameof(DiagnosticIds.LuaAnalyzerUnused)).Level);
        Assert.Equal("error", Rule(nameof(DiagnosticIds.AbilitySfxMap)).Level);
    }

    [Fact]
    public void ADescription_IsTheRulesDocComment_WithItsCodeMarked()
    {
        var rule = Rule(nameof(DiagnosticIds.LuaAnalyzerRedundantParameter));

        Assert.Equal("aetswg-016-0011", rule.Id);
        Assert.Equal("An argument past the parameters of the Lua function called.", rule.ShortDescription);
        // The summary, then the remarks, a paragraph each.
        var paragraphs = rule.FullDescription.Split("\n\n");
        Assert.Equal(3, paragraphs.Length);
        Assert.Equal(rule.ShortDescription, paragraphs[0]);
        Assert.StartsWith("Reported by the Lua analyzer, with its own message, on each surplus argument. Lua cuts",
            paragraphs[1]);
        Assert.Contains("a function with `...` takes any count", paragraphs[1]);
        Assert.Contains("`aetswg-011-0018`", paragraphs[2]);
    }

    [Fact]
    public void TheShortDescription_IsTheSummarysFirstSentence()
    {
        Assert.Equal("a.b is one sentence.", RuleCatalogue.FirstSentence("a.b is one sentence. This is the next."));
        Assert.Equal("No stop at all", RuleCatalogue.FirstSentence("No stop at all"));
        Assert.Equal("`1.5` is a number.", RuleCatalogue.FirstSentence("`1.5` is a number. Next."));
        Assert.All(s_rules, r => Assert.StartsWith(r.ShortDescription, r.FullDescription, StringComparison.Ordinal));
    }

    // A comment names another rule by its field, which says nothing to a reader of the site.
    [Fact]
    public void AReferenceToARuleOrAGroup_IsItsId()
    {
        Assert.Contains($"`{DiagnosticIds.DynamicEnumValue}`", Rule("UnknownHardcodedSetValue").FullDescription);
        Assert.Contains("`aetswg-015`", Rule("XmlStructure").FullDescription);
        Assert.DoesNotContain(s_rules, r => r.FullDescription.Contains("cref", StringComparison.Ordinal));
    }

    [Fact]
    public void AGroup_IsNamedAndDescribedAsInTheEditor()
    {
        var group = Rule(nameof(DiagnosticIds.LuaAnalyzerUnused)).Group;

        Assert.Equal("aetswg-016", group.Id);
        Assert.Equal(DiagnosticGroups.NameOf(DiagnosticGroup.LuaAnalyzer, TestCatalogues.English), group.Name);
        Assert.Equal(DiagnosticGroups.DescriptionOf(DiagnosticGroup.LuaAnalyzer, TestCatalogues.English),
            group.Description);
    }

    // The documentation site reads what the built server writes: the JSON and nothing else.
    [Fact]
    public async Task TheBuiltServer_WritesTheCatalogueAndExits()
    {
        var serverDll = Path.Combine(AppContext.BaseDirectory, "PG.StarWarsGame.LSP.Server.dll");
        using var process = Process.Start(new ProcessStartInfo("dotnet", $"\"{serverDll}\" --list-rules")
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        })!;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(TestContext.Current.CancellationToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(60));
        try
        {
            var errors = process.StandardError.ReadToEndAsync(timeout.Token);
            var output = await process.StandardOutput.ReadToEndAsync(timeout.Token);
            await process.WaitForExitAsync(timeout.Token);

            Assert.Equal(0, process.ExitCode);
            Assert.Equal("", await errors);
            using var json = JsonDocument.Parse(output);
            var rules = json.RootElement.GetProperty("rules");
            Assert.Equal(s_rules.Count, rules.GetArrayLength());
            var unused = rules.EnumerateArray().Single(r => r.GetProperty("id").GetString() == "aetswg-016-0001");
            Assert.Equal("LuaAnalyzerUnused", unused.GetProperty("name").GetString());
            Assert.Equal("hint", unused.GetProperty("level").GetString());
            Assert.False(unused.GetProperty("retired").GetBoolean());
            Assert.Equal("aetswg-016", unused.GetProperty("group").GetProperty("id").GetString());
            Assert.False(string.IsNullOrEmpty(unused.GetProperty("fullDescription").GetString()));
        }
        finally
        {
            if (!process.HasExited) process.Kill();
        }
    }
}
