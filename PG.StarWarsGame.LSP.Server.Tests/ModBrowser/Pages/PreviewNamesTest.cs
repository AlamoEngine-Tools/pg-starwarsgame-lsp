// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;
using PG.StarWarsGame.LSP.Server.ModBrowser.Pages;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser.Pages;

/// <summary>
///     Every page and every tile of the server's catalogue has a name in the client (#347). The server sends
///     ids and the client words them: one it has no words for showed its id - <c>hierarchy</c>,
///     <c>waveform</c> - on its tile and in Add tile.
/// </summary>
public sealed class PreviewNamesTest
{
    private static readonly string s_model = File.ReadAllText(Path.Combine(RepoRoot(),
        "PG.StarWarsGame.LSP.Client.VSCode", "aet-eaw-edit", "src", "webview", "modBrowserModel.ts"));

    private static string RepoRoot()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "PG.StarWarsGame.LSP.slnx")))
            directory = directory.Parent;
        return directory?.FullName ?? throw new InvalidOperationException("No solution above the test binaries.");
    }

    // The ids a function of the client's model has a case for.
    private static HashSet<string> Worded(string function)
    {
        var start = s_model.IndexOf($"export function {function}(", StringComparison.Ordinal);
        Assert.True(start >= 0, $"modBrowserModel.ts has no {function}");
        var body = s_model[start..s_model.IndexOf("\n}", start, StringComparison.Ordinal)];
        return
        [
            .. Regex.Matches(body, "case \"([^\"]+)\":").Select(m => m.Groups[1].Value),
            // The client's constants for the ids it uses more than once.
            .. Regex.Matches(body, "case ([A-Z_]+):").Select(m =>
                Regex.Match(s_model, $"const {m.Groups[1].Value} = \"([^\"]+)\"").Groups[1].Value)
        ];
    }

    [Fact]
    public void EveryPage_HasAName()
    {
        var worded = Worded("pageDefinitionLabel");

        Assert.Empty(PreviewPages.All.Select(p => p.Id).Where(id => !worded.Contains(id)));
    }

    [Fact]
    public void EveryTile_HasAName()
    {
        // A tile that lists a relation goes by the relation's name.
        var worded = Worded("tileLabel").Union(Worded("relationLabel")).ToHashSet();

        Assert.Empty(PreviewPages.All.Append(PreviewPages.XmlType("xml:Faction"))
            .SelectMany(p => p.DefaultLayout.Tiles).Select(t => t.Id).Distinct()
            .Where(id => !worded.Contains(id)));
    }
}