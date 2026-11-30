// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.Localisation.Baseline;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.LSP.Localisation.Rows;
using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     The Localisation outline (#383): a page per localisation file the project registers, an entry
///     per key, each with how many of the file's languages hold a text for it. A projection of what
///     the registry and the row reader already answer; nothing new is indexed.
/// </summary>
public sealed class LocalisationOutlineSourceTest
{
    private const string ModTexts = "/mod/text/MasterTextFile.csv";
    private const string ModCredits = "/mod/text/creditstext.csv";
    private const string CoreTexts = "/core/text/MasterTextFile.csv";
    private const string Unregistered = "/elsewhere/notes.csv";
    private const string Gone = "/mod/text/Removed.csv";

    private const string ModPage = LocalisationOutlineSource.PagePrefix + ModTexts;
    private const string CreditsPage = LocalisationOutlineSource.PagePrefix + ModCredits;
    private const string CorePage = LocalisationOutlineSource.PagePrefix + CoreTexts;
    private const string GonePage = LocalisationOutlineSource.PagePrefix + Gone;

    /// <summary>The row reader, with every file it is asked to read noted.</summary>
    private sealed class CountingReader(ILocalisationRowReader inner) : ILocalisationRowReader
    {
        public List<string> FilesRead { get; } = [];

        public LocDocument Read(string text, string extension, string? fileName = null)
        {
            return inner.Read(text, extension, fileName);
        }

        public LocDocument ReadFile(string filePath)
        {
            FilesRead.Add(filePath);
            return inner.ReadFile(filePath);
        }
    }

    /// <summary>
    ///     A mod over a core library. The mod's texts are out of name order and half translated:
    ///     TEXT_B lacks its German, TEXT_C has no text at all. Its credits repeat a key, as a
    ///     credits file does. A fourth file sits on disk and in no registry.
    /// </summary>
    private static LocalisationOutlineSource Source()
    {
        return Build().Source;
    }

    private static (LocalisationOutlineSource Source, MockFileSystem Files, CountingReader Reader,
        LocalisationProjectRegistry Registry) Build()
    {
        return Build(new Dictionary<string, MockFileData>
            {
                [ModTexts] = new("key,ENGLISH,GERMAN\nTEXT_B,Beta,\nTEXT_A,Alpha,Alfa\nTEXT_C,,\n"),
                [ModCredits] = new("key,ENGLISH\nCREDIT_ROLE,Director\nCREDIT_ROLE,Producer\n"),
                [CoreTexts] = new("key,ENGLISH\nTEXT_CORE,Core\n"),
                [Unregistered] = new("key,ENGLISH\nTEXT_NOTE,Note\n")
            },
            [
                // Highest layer first, as the loader lists them.
                new LocProjectInfo("MasterTextFile.csv", ModTexts, "Csv", "Mod", 1),
                new LocProjectInfo("creditstext.csv", ModCredits, "Csv", "Mod", 1, LocCategory.Credits),
                new LocProjectInfo("MasterTextFile.csv", CoreTexts, "Csv", "Core", 0)
            ]);
    }

    private static (LocalisationOutlineSource Source, MockFileSystem Files, CountingReader Reader,
        LocalisationProjectRegistry Registry) Build(Dictionary<string, MockFileData> onDisk,
            IReadOnlyList<LocProjectInfo> registered)
    {
        var files = new MockFileSystem(onDisk);
        var services = new ServiceCollection();
        services.AddSingleton<IFileSystem>(files);
        services.SupportPetroglyphHashing();
        services.SupportLocalisationBaseline();
        services.AddSingleton<IFileHelper>(sp => new FileHelper(sp.GetRequiredService<IFileSystem>()));
        services.TryAddSingleton<ILspConfigurationProvider>(new FakeLspConfigurationProvider());
        services.AddSingleton<ILocalisationRowReader, LocalisationRowReader>();
        var provider = services.BuildServiceProvider();

        var registry = new LocalisationProjectRegistry();
        registry.Set(registered);
        var reader = new CountingReader(provider.GetRequiredService<ILocalisationRowReader>());
        var source = new LocalisationOutlineSource(registry, reader, provider.GetRequiredService<IFileHelper>(),
            NullLogger<LocalisationOutlineSource>.Instance);
        return (source, files, reader, registry);
    }

    private static GetSymbolPageResult Page(string page, string? query = null, int offset = 0, int limit = 200,
        string? sort = null)
    {
        return Source().Page(new GetSymbolPageParams(page)
            { Query = query, Offset = offset, Limit = limit, Sort = sort });
    }

    [Fact]
    public void TheSource_ServesTheLocalisationOutline()
    {
        Assert.Equal([SymbolOutlines.Localisation], Source().Outlines);
    }

    [Fact]
    public void TheOutline_HasAPagePerRegisteredFile_InRegistryOrder_CountingItsKeys()
    {
        var pages = Source().Pages(SymbolOutlines.Localisation);

        Assert.Equal([(ModPage, 3), (CreditsPage, 1), (CorePage, 1)], pages.Select(p => (p.Page, p.Count)));
    }

    [Fact]
    public void TheSource_OwnsALocalisationPage_AndNoOtherSourcesPage()
    {
        var source = Source();

        Assert.True(source.Owns(ModPage));
        Assert.False(source.Owns("xml:GameObjectType"));
    }

    /// <summary>File order, not name order: it is the order the grid shows, and a credits file's meaning.</summary>
    [Fact]
    public void APage_ListsOneEntryPerKey_InFileOrder()
    {
        var page = Page(ModPage);

        Assert.Equal(3, page.Total);
        Assert.Equal(["TEXT_B", "TEXT_A", "TEXT_C"], page.Rows.Select(r => r.Name));
        Assert.Equal(["TEXT_B", "TEXT_A", "TEXT_C"], page.Rows.Select(r => r.Id));
        Assert.All(page.Rows, r => Assert.Equal(ModPage, r.Page));
    }

    /// <summary>Coverage is filled languages of the file's languages, per key.</summary>
    [Fact]
    public void AnEntry_CarriesItsCoverage()
    {
        var coverage = Page(ModPage).Rows.ToDictionary(r => r.Name, r => r.Value);

        Assert.Equal("1/2", coverage.GetValueOrDefault("TEXT_B"));
        Assert.Equal("2/2", coverage.GetValueOrDefault("TEXT_A"));
        Assert.Equal("0/2", coverage.GetValueOrDefault("TEXT_C"));
    }

    [Fact]
    public void AnEntry_ComesFromItsFilesLayer()
    {
        var mod = Assert.Single(Page(ModPage, "TEXT_A").Rows);
        var core = Assert.Single(Page(CorePage).Rows);

        Assert.Equal(("layer:1", "Mod"), (mod.Origin, mod.OriginName));
        Assert.Equal(("layer:0", "Core"), (core.Origin, core.OriginName));
    }

    [Fact]
    public void APage_IsSearchedByKey_LikeEveryOtherPage()
    {
        var page = Page(ModPage, "text_a");

        Assert.Equal(1, page.Total);
        Assert.Equal("TEXT_A", Assert.Single(page.Rows).Name);
    }

    [Fact]
    public void APage_IsCutByOffsetAndLimit_AndStillCountsEveryMatch()
    {
        var page = Page(ModPage, offset: 1, limit: 1);

        Assert.Equal(3, page.Total);
        Assert.Equal("TEXT_A", Assert.Single(page.Rows).Name);
    }

    [Fact]
    public void APage_IsSortedByAColumn_LikeEveryOtherPage()
    {
        var page = Page(ModPage, sort: "name");

        Assert.Equal(["TEXT_A", "TEXT_B", "TEXT_C"], page.Rows.Select(r => r.Name));
    }

    /// <summary>A credits file repeats its keys row after row; the outline lists a key once.</summary>
    [Fact]
    public void ACreditsFile_ListsARepeatedKeyOnce()
    {
        var page = Page(CreditsPage);

        Assert.Equal(1, page.Total);
        Assert.Equal("CREDIT_ROLE", Assert.Single(page.Rows).Name);
    }

    /// <summary>What the page needs to open the grid on the key: the entry and the file it is in.</summary>
    [Fact]
    public void ANode_IsTheKeysEntry_WithItsFile_AndNoEntryForAKeyTheFileLacks()
    {
        var source = Source();

        var node = source.Node(ModPage, "TEXT_A");
        var missing = source.Node(ModPage, "TEXT_NOWHERE");

        Assert.Equal("TEXT_A", node.Entry?.Id);
        Assert.Equal("2/2", node.Entry?.Value);
        Assert.Equal(ModTexts, node.File);
        Assert.Empty(node.Relations);
        Assert.Null(missing.Entry);
    }

    /// <summary>
    ///     A key has no preview of its own: its page is the file's (#384). Opening one only selects
    ///     it, where a tab with its name alone would show nothing.
    /// </summary>
    [Fact]
    public void ANode_SaysAKeyHasNoPreview()
    {
        var node = Source().Node(ModPage, "TEXT_A");

        Assert.Equal(new SymbolAction("open", "noPreview"), node.Open);
    }

    /// <summary>
    ///     A page key comes from the client. Only a file the project registers is read: a key naming
    ///     any other path lists nothing, whatever sits there.
    /// </summary>
    [Fact]
    public void APageOfAFileOutsideTheRegistry_ListsNothing()
    {
        var page = Page(LocalisationOutlineSource.PagePrefix + Unregistered);

        Assert.Equal(0, page.Total);
        Assert.Empty(page.Rows);
    }

    /// <summary>
    ///     A registry can name a file that is gone by the time it is asked for. Its page stays, empty -
    ///     the grid says why when it is opened - and the other files are listed as they are.
    /// </summary>
    [Fact]
    public void AFileThatCannotBeRead_ListsNothing_AndTheOtherFilesStillDo()
    {
        var (source, _, _, registry) = Build();
        registry.Set([.. registry.Projects, new LocProjectInfo("Removed.csv", Gone, "Csv", "Mod", 1)]);

        var pages = source.Pages(SymbolOutlines.Localisation);

        Assert.Contains((GonePage, 0), pages.Select(p => (p.Page, p.Count)));
        Assert.Contains((ModPage, 3), pages.Select(p => (p.Page, p.Count)));
        Assert.Equal(0, source.Page(new GetSymbolPageParams(GonePage)).Total);
    }

    /// <summary>
    ///     An outline is asked for, then a page, then an entry, and every one of them needs the file's
    ///     rows. A master text file runs to thousands of them, so a file is read once and its rows
    ///     kept while it does not change.
    /// </summary>
    [Fact]
    public void AFile_IsReadOnce_WhileItDoesNotChange()
    {
        var (source, _, reader, _) = Build();

        source.Pages(SymbolOutlines.Localisation);
        source.Page(new GetSymbolPageParams(ModPage));
        source.Node(ModPage, "TEXT_A");
        source.Pages(SymbolOutlines.Localisation);

        Assert.Single(reader.FilesRead, f => f == ModTexts);
    }

    [Fact]
    public void AFileThatChanged_IsReadAgain()
    {
        var (source, files, _, _) = Build();
        Assert.Equal(3, source.Page(new GetSymbolPageParams(ModPage)).Total);

        files.File.WriteAllText(ModTexts, "key,ENGLISH,GERMAN\nTEXT_ONLY,Only,Einzig\n");

        var page = source.Page(new GetSymbolPageParams(ModPage));
        Assert.Equal("TEXT_ONLY", Assert.Single(page.Rows).Name);
    }

    // ── language siblings: one page for the set ──────────────────────────────
    //
    // A format that holds one language per file spreads one logical file over several, named
    // <file>_<LANGUAGE>. The grid opens such a set as one table, a column per language, and the
    // navigator lists it as one entry (#384). The outline's page is that set, so the page and the
    // table it opens into are the same thing, and coverage is counted across the set's languages.

    private const string English = "/set/text/MasterTextFile_ENGLISH.properties";
    private const string German = "/set/text/MasterTextFile_GERMAN.properties";
    private const string LoneFrench = "/set/other/Tips_FRENCH.properties";
    private const string SetPage = LocalisationOutlineSource.PagePrefix + "/set/text/mastertextfile.properties";
    private const string LonePage = LocalisationOutlineSource.PagePrefix + LoneFrench;

    /// <summary>
    ///     English holds TEXT_A and TEXT_B, German TEXT_B and TEXT_C. A French file sits alone in
    ///     another folder: a set of one is no set.
    /// </summary>
    private static (LocalisationOutlineSource Source, MockFileSystem Files, CountingReader Reader,
        LocalisationProjectRegistry Registry) BuildSet()
    {
        return Build(new Dictionary<string, MockFileData>
            {
                [English] = new("TEXT_A=Alpha\nTEXT_B=Beta\n"),
                [German] = new("TEXT_B=Beta auf Deutsch\nTEXT_C=Gamma auf Deutsch\n"),
                [LoneFrench] = new("TEXT_TIP=Astuce\n")
            },
            [
                // Out of language order, as a directory listing may hand them over.
                new LocProjectInfo("MasterTextFile_GERMAN.properties", German, "Nls", "Mod", 1, Language: "GERMAN"),
                new LocProjectInfo("MasterTextFile_ENGLISH.properties", English, "Nls", "Mod", 1,
                    Language: "ENGLISH"),
                new LocProjectInfo("Tips_FRENCH.properties", LoneFrench, "Nls", "Mod", 1, Language: "FRENCH")
            ]);
    }

    [Fact]
    public void LanguageSiblings_AreOnePage_NamedForTheFileWithoutItsLanguage_WithTheSetsFiles()
    {
        var pages = BuildSet().Source.Pages(SymbolOutlines.Localisation);

        var set = Assert.Single(pages, p => p.Page == SetPage);
        Assert.Equal(3, set.Count);
        // The set's files by language, the order the grid's columns take.
        Assert.Equal([English, German], set.Files);
    }

    [Fact]
    public void AFileWithNoSibling_KeepsItsOwnPage()
    {
        var pages = BuildSet().Source.Pages(SymbolOutlines.Localisation);

        var lone = Assert.Single(pages, p => p.Page == LonePage);
        Assert.Equal(1, lone.Count);
        Assert.Equal([LoneFrench], lone.Files);
        Assert.Equal(2, pages.Count);
    }

    /// <summary>Keys in first-seen order across the set's files: the order the grid's merged table has.</summary>
    [Fact]
    public void ASetsPage_ListsEveryKeyOfItsFiles_WithCoverageAcrossTheSetsLanguages()
    {
        var page = BuildSet().Source.Page(new GetSymbolPageParams(SetPage));

        Assert.Equal(["TEXT_A", "TEXT_B", "TEXT_C"], page.Rows.Select(r => r.Name));
        Assert.Equal(["1/2", "2/2", "1/2"], page.Rows.Select(r => r.Value));
        Assert.All(page.Rows, r => Assert.Equal(SetPage, r.Page));
    }

    [Fact]
    public void AKeyOfASet_OpensWithTheFirstOfTheSetsFilesThatHoldsIt()
    {
        var source = BuildSet().Source;

        Assert.Equal(English, source.Node(SetPage, "TEXT_B").File);
        Assert.Equal(German, source.Node(SetPage, "TEXT_C").File);
    }

    [Fact]
    public void ASet_IsReadAgain_WhenOneOfItsFilesChanged()
    {
        var (source, files, reader, _) = BuildSet();
        source.Page(new GetSymbolPageParams(SetPage));
        source.Pages(SymbolOutlines.Localisation);
        Assert.Single(reader.FilesRead, f => f == German);

        files.File.WriteAllText(German, "TEXT_B=Beta auf Deutsch\n");

        var page = source.Page(new GetSymbolPageParams(SetPage));
        Assert.Equal(["TEXT_A", "TEXT_B"], page.Rows.Select(r => r.Name));
    }

    /// <summary>A single-file page says which file it is, as a set's page says its files.</summary>
    [Fact]
    public void AFilesPage_NamesItsOneFile()
    {
        var pages = Source().Pages(SymbolOutlines.Localisation);

        Assert.Equal([ModTexts], Assert.Single(pages, p => p.Page == ModPage).Files);
    }
}