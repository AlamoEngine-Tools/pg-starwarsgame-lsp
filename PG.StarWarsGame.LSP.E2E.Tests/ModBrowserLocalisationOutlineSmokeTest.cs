// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     The Localisation outline against a real startup (#383): the pages are the files the loader
///     registered from the project on disk, which only a real load produces, and the keys and their
///     coverage are what the row reader finds in them.
/// </summary>
[Trait("Category", "E2E")]
public sealed class ModBrowserLocalisationOutlineSmokeTest(LocalisationServerFixture fixture)
    : IClassFixture<LocalisationServerFixture>
{
    private static CancellationTokenSource Timeout()
    {
        return new CancellationTokenSource(TimeSpan.FromSeconds(30));
    }

    private async Task<GetSymbolOutlineResult> OutlineAsync()
    {
        await fixture.ScanCompleted.WaitAsync(TimeSpan.FromSeconds(90));
        using var cts = Timeout();
        return await fixture.Client.SendRequest(new GetSymbolOutlineParams(SymbolOutlines.Localisation), cts.Token);
    }

    private static SymbolPageSummary PageOf(GetSymbolOutlineResult outline, string filePath)
    {
        var name = Path.GetFileName(filePath);
        return Assert.Single(outline.Pages, p => p.Page.EndsWith(name, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>The project's type is CSV, so its two CSV files are pages and its XML file is not.</summary>
    [Fact]
    public async Task TheOutline_HasAPagePerRegisteredFile_CountingItsKeysAsync()
    {
        var outline = await OutlineAsync();

        Assert.Equal(2, outline.Pages.Count);
        Assert.Equal(3, PageOf(outline, fixture.MasterTextPath).Count);
        // The credits repeat two keys over five rows.
        Assert.Equal(2, PageOf(outline, fixture.CreditsPath).Count);
        // A CSV holds every language itself, so each file is a page of its own and names itself.
        Assert.Equal(Path.GetFullPath(fixture.MasterTextPath),
            Path.GetFullPath(Assert.Single(PageOf(outline, fixture.MasterTextPath).Files!)), ignoreCase: true);
    }

    [Fact]
    public async Task APage_ListsTheFilesKeys_WithTheirCoverage_AndAKeyOpensWithItsFileAsync()
    {
        var master = PageOf(await OutlineAsync(), fixture.MasterTextPath);
        using var cts = Timeout();

        var page = await fixture.Client.SendRequest(new GetSymbolPageParams(master.Page), cts.Token);
        var node = await fixture.Client.SendRequest(new GetSymbolNodeParams(master.Page, "TEXT_E2E_BETA"),
            cts.Token);

        Assert.Equal(3, page.Total);
        Assert.Equal(["TEXT_E2E_ALPHA", "TEXT_E2E_BETA", "TEXT_E2E_GAMMA"], page.Rows.Select(r => r.Name));
        Assert.All(page.Rows, r => Assert.Equal("2/2", r.Value));
        Assert.Equal("TEXT_E2E_BETA", node.Entry?.Id);
        Assert.Equal(Path.GetFullPath(fixture.MasterTextPath), Path.GetFullPath(node.File ?? string.Empty),
            ignoreCase: true);
    }
}