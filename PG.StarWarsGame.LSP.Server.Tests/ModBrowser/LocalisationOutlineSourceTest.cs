// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.Localisation.Baseline;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.LSP.Localisation.Rows;
using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     The Localisation outline (#383, #386): the project's texts and its credits, each a list of the
///     languages its files hold, a language once however many files hold it. A language holds its files
///     beneath it, and a file opens as the grid. A projection of what the registry and the row reader
///     already answer; nothing new is indexed.
/// </summary>
public sealed class LocalisationOutlineSourceTest
{
    private const string ModTexts = "/mod/text/MasterTextFile.csv";
    private const string ModCredits = "/mod/text/creditstext.csv";
    private const string CoreTexts = "/core/text/MasterTextFile.csv";
    private const string Unregistered = "/elsewhere/notes.csv";
    private const string Gone = "/mod/text/Removed.csv";

    private const string Texts = LocalisationOutlineSource.TextList;
    private const string Credits = LocalisationOutlineSource.CreditsList;
    private const string Files = LocalisationOutlineSource.FileEntries;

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
    ///     A mod over a core library. The mod's texts are in English and German, the library's in
    ///     English alone, and the mod's credits in English. A fourth file sits on disk and in no
    ///     registry.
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
        // The mod is the project; the library under it is a dependency.
        var layers = new ProjectLayerMap(provider.GetRequiredService<IFileHelper>());
        layers.SetLayers(
        [
            new ProjectLayer(0, "Core", [], [], ["/core/text"], [], "Csv"),
            new ProjectLayer(1, "Mod", [], [], ["/mod/text", "/set/text"], [], "Csv")
        ]);
        var source = new LocalisationOutlineSource(registry, reader, provider.GetRequiredService<IFileHelper>(),
            layers, ResxMessageCatalog.Server("en"), NullLogger<LocalisationOutlineSource>.Instance);
        return (source, files, reader, registry);
    }

    private static IReadOnlyList<SymbolRow> Rows(LocalisationOutlineSource source, string list)
    {
        return source.Page(new GetSymbolPageParams(list)).Rows;
    }

    /// <summary>What a language holds, as the rail lists it beneath the language.</summary>
    private static IReadOnlyList<SymbolRow> FilesOf(LocalisationOutlineSource source, string list, string language)
    {
        return new ModBrowserOutlines([source], DossierFilter.None).Page(new GetSymbolPageParams(list)
            { Parent = new SymbolParent(list, language, "files") }).Rows;
    }

    [Fact]
    public void TheSource_ServesTheLocalisationOutline()
    {
        Assert.Equal([SymbolOutlines.Localisation], Source().Outlines);
    }

    [Fact]
    public void TheOutline_IsTheTextsAndTheCredits_CountingTheirLanguages()
    {
        var pages = Source().Pages(SymbolOutlines.Localisation);

        Assert.Equal([(Texts, 2), (Credits, 1)], pages.Select(p => (p.Page, p.Count)));
        Assert.Empty(Source().Pages(SymbolOutlines.Assets));
    }

    /// <summary>Both lists stay for a project without one: a list of none says so.</summary>
    [Fact]
    public void AProjectWithNoCredits_StillHasTheList()
    {
        var (source, _, _, registry) = Build();
        registry.Set([.. registry.Projects.Where(p => p.Category != LocCategory.Credits)]);

        Assert.Equal([(Texts, 2), (Credits, 0)],
            source.Pages(SymbolOutlines.Localisation).Select(p => (p.Page, p.Count)));
    }

    [Fact]
    public void TheSource_OwnsItsListsAndItsFiles_AndNoOtherSourcesPage()
    {
        var source = Source();

        Assert.All([Texts, Credits, Files], page => Assert.True(source.Owns(page)));
        Assert.False(source.Owns("xml:GameObjectType"));
    }

    /// <summary>English is in the mod's file and the library's: one row, the file they share the name of once.</summary>
    [Fact]
    public void AList_HasARowPerLanguage_EachOnce_WithItsFiles()
    {
        var rows = Rows(Source(), Texts);

        Assert.Equal([("ENGLISH", "MasterTextFile.csv"), ("GERMAN", "MasterTextFile.csv")],
            rows.Select(r => (r.Name, r.Value)));
        Assert.All(rows, r => Assert.Equal(Texts, r.Page));
        // It comes from the highest project that has it.
        Assert.All(rows, r => Assert.Equal(("layer:1", "Mod"), (r.Origin, r.OriginName)));
    }

    [Fact]
    public void TheCredits_AreAListOfTheirOwn()
    {
        var row = Assert.Single(Rows(Source(), Credits));

        Assert.Equal(("ENGLISH", "creditstext.csv"), (row.Name, row.Value));
    }

    [Fact]
    public void AList_IsSearchedAndCut_LikeEveryOtherPage()
    {
        var source = Source();

        var found = source.Page(new GetSymbolPageParams(Texts) { Query = "ger" });
        var cut = source.Page(new GetSymbolPageParams(Texts) { Offset = 1, Limit = 1 });

        Assert.Equal("GERMAN", Assert.Single(found.Rows).Name);
        Assert.Equal(("GERMAN", 2), (Assert.Single(cut.Rows).Name, cut.Total));
    }

    /// <summary>A language of several files holds them, the project's own before a dependency's.</summary>
    [Fact]
    public void ALanguage_HoldsItsFiles_TheProjectsFirst()
    {
        var source = Source();

        var files = FilesOf(source, Texts, "ENGLISH");

        Assert.Equal([(ModTexts, "Mod"), (CoreTexts, "Core")], files.Select(f => (f.Id, f.OriginName)));
        Assert.Equal(["MasterTextFile.csv", "MasterTextFile.csv"], files.Select(f => f.Name));
        Assert.All(files, f => Assert.Equal(Files, f.Page));
        // Each with the languages it holds: the dependency's has English alone.
        Assert.Equal(["ENGLISH, GERMAN", "ENGLISH"], files.Select(f => f.Value));
        Assert.Empty(FilesOf(source, Texts, "FRENCH"));
    }

    /// <summary>The files stand in the relation's place, with no node of it between.</summary>
    [Fact]
    public void ALanguagesNode_ListsItsFilesInPlace()
    {
        var node = new ModBrowserOutlines([Source()], DossierFilter.None).Node(Texts, "english");

        Assert.Equal("ENGLISH", node.Entry?.Id);
        var files = Assert.Single(node.Relations);
        Assert.Equal(("files", 2, true), (files.Relation, files.Count, files.Inline));
        Assert.Equal(SymbolRoles.Page, files.Role);
    }

    /// <summary>A language in one file opens that file; one in several has a file to be picked first.</summary>
    [Fact]
    public void ALanguage_OpensItsOneFile_AndIsOnlySelectedWhenItHasSeveral()
    {
        var source = Source();

        var german = source.Node(Texts, "GERMAN");
        var english = source.Node(Texts, "ENGLISH");

        Assert.Equal(new SymbolStep(Files, ModTexts), german.Opens);
        Assert.Null(german.Open.Reason);
        Assert.Null(english.Opens);
        Assert.Equal("severalFiles", english.Open.Reason);
        Assert.Null(source.Node(Texts, "FRENCH").Entry);
    }

    [Fact]
    public void AFile_OpensAsTheGrid_AndSaysWhichLanguageItIsListedUnder()
    {
        var node = Source().Node(Files, ModTexts);

        Assert.Equal("MasterTextFile.csv", node.Entry?.Name);
        Assert.Equal(ModTexts, node.File);
        Assert.Equal("loc:" + ModTexts, node.Grid?.Page);
        Assert.Equal([ModTexts], node.Grid?.Files);
        Assert.Equal("MasterTextFile.csv", node.Grid?.Label);
        Assert.Equal(new SymbolStep(Texts, "ENGLISH"), node.ListedUnder);
        Assert.Null(node.Open.Reason);
    }

    private static IEnumerable<(string, string?)> ActionsOf(LocalisationOutlineSource source, string path)
    {
        return source.Node(Files, path).Actions.Select(a => (a.Action, a.Reason));
    }

    /// <summary>What the Localisation Editor view offered on a file (#386), each with why where it cannot.</summary>
    [Fact]
    public void AFile_OffersItsText_ItsDatAndAnotherFormat()
    {
        var source = Source();

        Assert.Equal([("openAsText", null), ("exportDat", null), ("convertFormat", null)],
            ActionsOf(source, ModTexts));
        // Both write beside the file, and a dependency's folder is not the project's to write.
        Assert.Equal([("openAsText", null), ("exportDat", "dependency"), ("convertFormat", "dependency")],
            ActionsOf(source, CoreTexts));
    }

    [Fact]
    public void ACompiledDat_HasNoText_AndIsWhatAnExportWouldWrite()
    {
        const string dat = "/mod/text/mastertextfile_english.dat";
        var (source, _, _, _) = Build([],
            [new LocProjectInfo("mastertextfile_english.dat", dat, "Dat", "Mod", 1, Language: "ENGLISH")]);

        Assert.Equal([("openAsText", "binary"), ("exportDat", "alreadyDat"), ("convertFormat", null)],
            ActionsOf(source, dat));
    }

    /// <summary>
    ///     An id comes from the client. Only a file the project registers is answered for, whatever sits
    ///     at any other path.
    /// </summary>
    [Fact]
    public void AFileOutsideTheRegistry_IsNoEntry()
    {
        var node = Source().Node(Files, Unregistered);

        Assert.Null(node.Entry);
        Assert.Null(node.Grid);
    }

    /// <summary>
    ///     A registry can name a file that is gone, or one nobody can read: what languages it holds is
    ///     not known. It stays listed, under a row of its own, and the grid says why when it is opened.
    /// </summary>
    [Fact]
    public void AFileWhoseLanguagesAreNotKnown_IsListedUnderNoLanguage()
    {
        var (source, _, _, registry) = Build();
        registry.Set([.. registry.Projects, new LocProjectInfo("Removed.csv", Gone, "Csv", "Mod", 1)]);

        var rows = Rows(source, Texts);

        Assert.Equal(["ENGLISH", "GERMAN", "No language"], rows.Select(r => r.Name));
        Assert.Equal(Gone, Assert.Single(FilesOf(source, Texts, rows[2].Id)).Id);
        Assert.Equal(new SymbolStep(Texts, rows[2].Id), source.Node(Files, Gone).ListedUnder);
    }

    /// <summary>
    ///     An outline is asked for, then a list, then an entry, and every one of them needs the files'
    ///     languages. A master text file runs to thousands of rows, so it is read once and its languages
    ///     kept while it does not change.
    /// </summary>
    [Fact]
    public void AFile_IsReadOnce_WhileItDoesNotChange()
    {
        var (source, _, reader, _) = Build();

        source.Pages(SymbolOutlines.Localisation);
        Rows(source, Texts);
        source.Node(Texts, "ENGLISH");
        source.Pages(SymbolOutlines.Localisation);

        Assert.Single(reader.FilesRead, f => f == ModTexts);
    }

    [Fact]
    public void AFileThatChanged_IsReadAgain()
    {
        var (source, files, _, _) = Build();
        Assert.Equal(2, Rows(source, Texts).Count);

        files.File.WriteAllText(ModTexts, "key,ENGLISH,GERMAN,FRENCH\nTEXT_ONLY,Only,Einzig,Seul\n");

        Assert.Equal(["ENGLISH", "FRENCH", "GERMAN"], Rows(source, Texts).Select(r => r.Name));
    }

    // ── language siblings: one file for the set ──────────────────────────────
    //
    // A format that holds one language per file spreads one logical file over several, named
    // <file>_<LANGUAGE>. The grid opens such a set as one table, a column per language (#384), so a
    // language of the set holds the set, and opening any of them opens the same table.

    private const string English = "/set/text/MasterTextFile_ENGLISH.properties";
    private const string German = "/set/text/MasterTextFile_GERMAN.properties";
    private const string Merged = "/set/text/All.csv";
    private const string Set = "/set/text/mastertextfile.properties";

    /// <summary>A CSV of English and German beside a properties file of each.</summary>
    private static (LocalisationOutlineSource Source, MockFileSystem Files, CountingReader Reader,
        LocalisationProjectRegistry Registry) BuildSet()
    {
        return Build(new Dictionary<string, MockFileData>
            {
                [English] = new("TEXT_A=Alpha\nTEXT_B=Beta\n"),
                [German] = new("TEXT_B=Beta auf Deutsch\nTEXT_C=Gamma auf Deutsch\n"),
                [Merged] = new("key,ENGLISH,GERMAN\nTEXT_D,Delta,\n")
            },
            [
                // Out of language order, as a directory listing may hand them over.
                new LocProjectInfo("MasterTextFile_GERMAN.properties", German, "Nls", "Mod", 1, Language: "GERMAN"),
                new LocProjectInfo("MasterTextFile_ENGLISH.properties", English, "Nls", "Mod", 1,
                    Language: "ENGLISH"),
                new LocProjectInfo("All.csv", Merged, "Csv", "Mod", 1)
            ]);
    }

    [Fact]
    public void ALanguage_IsOneRow_OverACsvAndItsOwnPropertiesFile()
    {
        var rows = Rows(BuildSet().Source, Texts);

        Assert.Equal(
            [
                ("ENGLISH", "MasterTextFile_ENGLISH.properties, All.csv"),
                ("GERMAN", "MasterTextFile_GERMAN.properties, All.csv")
            ],
            rows.Select(r => (r.Name, r.Value)));
    }

    [Fact]
    public void LanguageSiblings_AreOneFileBeneathEachOfTheirLanguages()
    {
        var source = BuildSet().Source;

        Assert.Equal([Set, Merged], FilesOf(source, Texts, "ENGLISH").Select(f => f.Id));
        Assert.Equal([Set, Merged], FilesOf(source, Texts, "GERMAN").Select(f => f.Id));
        Assert.Equal("mastertextfile.properties", FilesOf(source, Texts, "GERMAN")[0].Name);
        // What is done to the file beneath a language is done to the one in that language.
        Assert.Equal([German, Merged], FilesOf(source, Texts, "GERMAN").Select(f => f.File));
    }

    /// <summary>One table for the set, its files by language: the order the grid's columns take.</summary>
    [Fact]
    public void ASet_OpensAsOneTable_ByItsOwnNameOrAnyOfItsFiles()
    {
        var source = BuildSet().Source;

        Assert.Equal([English, German], source.Node(Files, Set).Grid?.Files);
        var german = source.Node(Files, German);
        Assert.Equal(Set, german.Entry?.Id);
        Assert.Equal([English, German], german.Grid?.Files);
        // Asked for by one of its files, it is listed under that file's language.
        Assert.Equal(new SymbolStep(Texts, "GERMAN"), german.ListedUnder);
    }

    /// <summary>
    ///     A credits file's rows go by their place and repeat their keys, so two languages' files have no
    ///     table in common: merged by key, one of nothing but CENTER rows comes down to one row.
    /// </summary>
    [Fact]
    public void CreditsFiles_AreNeverASet_EachOpensAlone()
    {
        const string english = "/set/text/CreditsText_ENGLISH.dat";
        const string german = "/set/text/CreditsText_GERMAN.dat";
        var (source, _, _, _) = Build([],
        [
            new LocProjectInfo("CreditsText_ENGLISH.dat", english, "Dat", "Mod", 1, LocCategory.Credits, "ENGLISH"),
            new LocProjectInfo("CreditsText_GERMAN.dat", german, "Dat", "Mod", 1, LocCategory.Credits, "GERMAN")
        ]);

        Assert.Equal([english], FilesOf(source, Credits, "ENGLISH").Select(f => f.Id));
        Assert.Equal([german], source.Node(Files, german).Grid?.Files);
    }

    /// <summary>The file name says the language, so nothing has to be read for it.</summary>
    [Fact]
    public void ASingleLanguageFile_IsNotRead()
    {
        var (source, _, reader, _) = BuildSet();

        Rows(source, Texts);

        Assert.Equal([Merged], reader.FilesRead);
    }
}
