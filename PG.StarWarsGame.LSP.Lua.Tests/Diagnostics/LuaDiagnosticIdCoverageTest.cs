// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Lua.Diagnostics;

namespace PG.StarWarsGame.LSP.Lua.Tests.Diagnostics;

/// <summary>
///     The Lua counterpart of the XML id-coverage rule: a diagnostic that reaches the client
///     without a parseable id cannot be suppressed, and the user has no way to discover why.
///     <para>
///         Source-level, like the XML publisher check it mirrors, because Lua's diagnostics are
///         built inline by the publisher and its analyzers rather than by registered handlers -
///         there is no runtime seam that enumerates them.
///     </para>
/// </summary>
public sealed class LuaDiagnosticIdCoverageTest
{
    // Every source file of the project, not a list: a list left LuaVersionSyntaxAnalyzer out.
    private static IEnumerable<string> SourceFiles(string root)
    {
        var separator = Path.DirectorySeparatorChar;
        return Directory.EnumerateFiles(root, "*.cs", SearchOption.AllDirectories)
            .Where(p => !p.Contains($"{separator}bin{separator}", StringComparison.Ordinal)
                        && !p.Contains($"{separator}obj{separator}", StringComparison.Ordinal));
    }

    private static string LuaProjectDirectory()
    {
        var dir = AppContext.BaseDirectory;
        while (dir is not null && !Directory.Exists(Path.Combine(dir, "PG.StarWarsGame.LSP.Lua")))
            dir = Path.GetDirectoryName(dir);

        Assert.NotNull(dir);
        return Path.Combine(dir, "PG.StarWarsGame.LSP.Lua");
    }

    // Each `new LspDiagnostic { ... }` object initialiser must assign Code - the same source-level
    // approach the XML coverage test uses.
    [Fact]
    public void EveryLuaDiagnostic_SetsACode()
    {
        var root = LuaProjectDirectory();
        var uncoded = new List<string>();
        var scanned = 0;

        foreach (var path in SourceFiles(root))
        {
            var relative = Path.GetRelativePath(root, path);
            var bodies = ObjectInitialisers.Bodies(File.ReadAllText(path), "LspDiagnostic");
            scanned += bodies.Count;
            for (var i = 0; i < bodies.Count; i++)
                if (!bodies[i].Contains("Code =", StringComparison.Ordinal))
                    uncoded.Add($"{relative} #{i + 1}");
        }

        // A scan that finds nothing passes for the wrong reason.
        Assert.NotEqual(0, scanned);
        Assert.Empty(uncoded);
    }

    // The reserved band is what keeps the Loretta mapping and any hand-assigned syntax id from
    // ever colliding. Nothing in the catalogue may sit below it in the Syntax group.
    [Fact]
    public void NoCataloguedSyntaxId_SitsInTheBandReservedForLoretta()
    {
        var offenders = typeof(DiagnosticIds)
            .GetFields()
            .Where(f => f.FieldType == typeof(DiagnosticId))
            .Select(f => (f.Name, Id: (DiagnosticId)f.GetValue(null)!))
            .Where(x => x.Id.Group == (int)DiagnosticGroup.Syntax
                        && x.Id.Number < LorettaDiagnosticIds.FirstOwnSyntaxNumber)
            .Select(x => $"{x.Name} = {x.Id}")
            .ToList();

        Assert.Empty(offenders);
    }
}