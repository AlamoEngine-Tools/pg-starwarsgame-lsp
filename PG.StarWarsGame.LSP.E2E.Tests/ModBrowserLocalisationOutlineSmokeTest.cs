// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     The Localisation outline against a real startup (#383, #386): the texts and the credits, each a
///     list of their languages, a language holding the files the project's format registers, and a file
///     opening as the grid.
/// </summary>
[Trait("Category", "E2E")]
public sealed class ModBrowserLocalisationOutlineSmokeTest(LocalisationServerFixture fixture)
    : IClassFixture<LocalisationServerFixture>
{
    private static CancellationTokenSource Timeout()
    {
        return new CancellationTokenSource(TimeSpan.FromSeconds(30));
    }

    /// <summary>The project's type is CSV, so its two CSV files are listed and its XML file is not.</summary>
    [Fact]
    public async Task TheOutline_ListsTheLanguagesOfTheTextsAndOfTheCreditsAsync()
    {
        await fixture.ScanCompleted.WaitAsync(TimeSpan.FromSeconds(90));
        using var cts = Timeout();

        var outline = await fixture.Client.SendRequest(new GetSymbolOutlineParams(SymbolOutlines.Localisation),
            cts.Token);
        var texts = await fixture.Client.SendRequest(new GetSymbolPageParams("loc:text"), cts.Token);
        var credits = await fixture.Client.SendRequest(new GetSymbolPageParams("loc:credits"), cts.Token);

        Assert.Equal([("loc:text", 2), ("loc:credits", 1)], outline.Pages.Select(p => (p.Page, p.Count)));
        Assert.Equal([("ENGLISH", "MasterTextFile.csv"), ("GERMAN", "MasterTextFile.csv")],
            texts.Rows.Select(r => (r.Name, r.Value)));
        Assert.Equal([("ENGLISH", "creditstext_english.csv")], credits.Rows.Select(r => (r.Name, r.Value)));
    }

    [Fact]
    public async Task ALanguage_OpensItsFile_AndTheFileSaysWhatTheGridReadsAsync()
    {
        await fixture.ScanCompleted.WaitAsync(TimeSpan.FromSeconds(90));
        using var cts = Timeout();

        var german = await fixture.Client.SendRequest(new GetSymbolNodeParams("loc:text", "GERMAN"), cts.Token);
        var file = await fixture.Client.SendRequest(new GetSymbolNodeParams(german.Opens!.Page, german.Opens.Id),
            cts.Token);

        Assert.Equal("files", Assert.Single(german.Relations).Relation);
        Assert.Equal(Path.GetFullPath(fixture.MasterTextPath),
            Path.GetFullPath(Assert.Single(file.Grid!.Files)), ignoreCase: true);
        // Listed under the first language that holds it.
        Assert.Equal(new SymbolStep("loc:text", "ENGLISH"), file.ListedUnder);
    }
}
