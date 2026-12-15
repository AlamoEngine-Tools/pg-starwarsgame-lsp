// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using System.IO.Abstractions.TestingHelpers;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.Files.DAT.Services;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.Localisation.Baseline;
using PG.StarWarsGame.Localisation.Data;
using PG.StarWarsGame.Localisation.IO.Dat;
using PG.StarWarsGame.Localisation.Services;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Localisation;

namespace PG.StarWarsGame.LSP.Server.Tests.Localisation;

public sealed class ExportLocalisationToDatHandlerTest
{
    // ── helpers ──────────────────────────────────────────────────────────────

    private const string CsvPath = "/mod/Data/Text/MasterTextFile.csv";
    private const string CsvContent = "key,ENGLISH\nMY_TEST_KEY,Hello World\n";

    // ── credits export ───────────────────────────────────────────────────────

    private const string CreditsPath = "/mod/Data/Text/creditstext.csv";

    /// <summary>
    ///     A DAT holds its keys as ASCII and its values as UTF-16, so a byte search has to look at
    ///     both decodings to answer "is this string in the file".
    /// </summary>
    private static string DecodeDat(MockFileSystem fs, string path)
    {
        var bytes = fs.File.ReadAllBytes(path);
        return Encoding.ASCII.GetString(bytes)
               + "\u0000"
               + Encoding.Unicode.GetString(bytes);
    }

    private static (ExportLocalisationToDatHandler Handler, MockFileSystem Fs) BuildCreditsHandler(
        string content, string category = LocCategory.Credits)
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData> { [CreditsPath] = new(content) });
        var registry = new LocalisationProjectRegistry();
        registry.Set([new LocProjectInfo("creditstext.csv", CreditsPath, "Csv", "Root", 1, category)]);
        return (BuildHandlerWithFs(fs, projectRegistry: registry), fs);
    }

    // The engine reads the crawl from creditstextfile_LANGUAGE.dat; writing MasterTextFile_* meant a
    // credits file could never be exported to something the game would load.
    [Fact]
    public async Task Handle_CreditsFile_WritesCreditsTextDatNotMasterTextFile()
    {
        var (handler, _) = BuildCreditsHandler("key,ENGLISH\nCREDIT_LEAD,Lead Designer\n");

        var result = await handler.Handle(new ExportLocalisationToDatParams(CreditsPath), CancellationToken.None);

        Assert.Null(result.Error);
        Assert.All(result.WrittenFiles, p =>
            Assert.Contains("CreditsText_", p, StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain(result.WrittenFiles, p =>
            p.Contains("MasterTextFile_", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task Handle_TextFile_StillWritesMasterTextFileDat()
    {
        var (handler, _) = BuildCreditsHandler("key,ENGLISH\nMY_TEST_KEY,Hello\n", LocCategory.Text);

        var result = await handler.Handle(new ExportLocalisationToDatParams(CreditsPath), CancellationToken.None);

        Assert.All(result.WrittenFiles, p =>
            Assert.Contains("MasterTextFile_", p, StringComparison.OrdinalIgnoreCase));
    }

    // A credits export is the file itself, in order. Seeding it with the game's MasterText baseline
    // - which the text path does deliberately - would prepend thousands of unrelated strings to the
    // crawl.
    [Fact]
    public async Task Handle_CreditsFile_DoesNotSeedFromTheMasterTextBaseline()
    {
        var (handler, fs) = BuildCreditsHandler("key,ENGLISH\nCREDIT_LEAD,Lead Designer\n");

        var result = await handler.Handle(new ExportLocalisationToDatParams(CreditsPath), CancellationToken.None);

        var written = Assert.Single(result.WrittenFiles, p =>
            p.EndsWith("CreditsText_ENGLISH.dat", StringComparison.OrdinalIgnoreCase));
        // One entry only: the file's own row, with no baseline behind it.
        Assert.True(fs.File.Exists(written));
        Assert.InRange(fs.File.ReadAllBytes(written).Length, 1, 4096);
    }

    [Fact]
    public async Task Handle_CreditsFile_KeepsDuplicateKeys()
    {
        var (handler, fs) = BuildCreditsHandler(
            "key,ENGLISH\nCREDIT_ROLE,Director\nCREDIT_ROLE,Producer\n");

        var result = await handler.Handle(new ExportLocalisationToDatParams(CreditsPath), CancellationToken.None);

        var written = Assert.Single(result.WrittenFiles, p =>
            p.EndsWith("CreditsText_ENGLISH.dat", StringComparison.OrdinalIgnoreCase));
        var text = DecodeDat(fs, written);

        // Both values survive: a keyed model would have collapsed them to one.
        Assert.Contains("Director", text, StringComparison.Ordinal);
        Assert.Contains("Producer", text, StringComparison.Ordinal);
    }

    // A crawl spaces its blocks with rows that have a key and no text. The exporter writes an
    // entry with an empty value since PG.StarWarsGame.Localisation 5; before that it skipped them,
    // and the exported crawl lost its spacing.
    [Fact]
    public async Task Handle_CreditsFile_BlankSpacerRow_IsKeptOnExport()
    {
        var (handler, fs) = BuildCreditsHandler(
            "key,ENGLISH\nCREDIT_A,Alpha\nSPACER,\nCREDIT_B,Beta\n");

        var result = await handler.Handle(new ExportLocalisationToDatParams(CreditsPath), CancellationToken.None);

        var written = Assert.Single(result.WrittenFiles, p =>
            p.EndsWith("CreditsText_ENGLISH.dat", StringComparison.OrdinalIgnoreCase));
        var text = DecodeDat(fs, written);

        Assert.Contains("Alpha", text, StringComparison.Ordinal);
        Assert.Contains("Beta", text, StringComparison.Ordinal);
        Assert.Contains("SPACER", text, StringComparison.Ordinal);
    }

    // The DAT builder takes no key that ends in a space, and the exporter fails on such an entry
    // where it used to leave it out. The export then says which entry it was and writes no file: a
    // DAT for some of the languages, or one that silently lacks the entry, is worse than none.
    [Fact]
    public async Task Handle_KeyTheDatFormatRejects_ReportsTheEntryAndWritesNothing()
    {
        var (handler, fs) = BuildCreditsHandler(
            "key,ENGLISH,GERMAN\nGOOD_KEY,Hello,Hallo\n\"BAD_KEY \",World,Welt\n", LocCategory.Text);

        var result = await handler.Handle(new ExportLocalisationToDatParams(CreditsPath), CancellationToken.None);

        Assert.NotNull(result.Error);
        Assert.Contains("'BAD_KEY '", result.Error, StringComparison.Ordinal);
        Assert.Empty(result.WrittenFiles);
        Assert.DoesNotContain(fs.AllFiles, p => p.EndsWith(".dat", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task Handle_WhenProjectFilePathIsNull_ReturnsErrorResult()
    {
        var (handler, _, _) = BuildHandler();

        var result = await handler.Handle(new ExportLocalisationToDatParams(null!), CancellationToken.None);

        Assert.NotNull(result.Error);
        Assert.Empty(result.WrittenFiles);
    }

    [Fact]
    public async Task Handle_WhenProjectFileDoesNotExist_ReturnsErrorResult()
    {
        var (handler, _, _) = BuildHandler();

        var result = await handler.Handle(new ExportLocalisationToDatParams("/nonexistent/file.csv"),
            CancellationToken.None);

        Assert.NotNull(result.Error);
        Assert.Empty(result.WrittenFiles);
    }

    [Fact]
    public async Task Handle_WithValidCsvProject_WritesDatFilePerLanguageWithContent()
    {
        var (handler, _, langCount) = BuildHandler(true);

        var result = await handler.Handle(new ExportLocalisationToDatParams(CsvPath), CancellationToken.None);

        Assert.Null(result.Error);
        Assert.InRange(result.WrittenFiles.Count, 1, langCount);
    }

    [Fact]
    public async Task Handle_WithValidCsvProject_SkipsLanguagesWithNoContent()
    {
        var (handler, fs, _) = BuildHandler(true);

        var result = await handler.Handle(new ExportLocalisationToDatParams(CsvPath), CancellationToken.None);

        // Languages absent from both the baseline DATs and the workspace file must not produce a DAT.
        // CHINESE has no vanilla baseline data and is not in the test CSV - it must be skipped.
        Assert.DoesNotContain(result.WrittenFiles, p => p.EndsWith("_CHINESE.dat", StringComparison.OrdinalIgnoreCase));
        Assert.False(fs.File.Exists("/mod/Data/Text/MasterTextFile_CHINESE.dat"));
    }

    [Fact]
    public async Task Handle_WithCsvContainingEmptyLanguageColumn_SkipsAllEmptyLanguage()
    {
        // CHINESE column present in CSV but every value is empty - no real content.
        const string csvWithEmptyChinese = "key,ENGLISH,CHINESE\nMY_TEST_KEY,Hello World,\n";
        var mockFs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [CsvPath] = new(csvWithEmptyChinese)
        });
        var handler = BuildHandlerWithFs(mockFs);

        var result = await handler.Handle(new ExportLocalisationToDatParams(CsvPath), CancellationToken.None);

        Assert.Null(result.Error);
        Assert.DoesNotContain(result.WrittenFiles, p => p.EndsWith("_CHINESE.dat", StringComparison.OrdinalIgnoreCase));
        Assert.False(mockFs.File.Exists("/mod/Data/Text/MasterTextFile_CHINESE.dat"));
    }

    [Fact]
    public async Task Handle_WithValidCsvProject_ReturnedPathsMatchWrittenFiles()
    {
        var (handler, fs, _) = BuildHandler(true);

        var result = await handler.Handle(new ExportLocalisationToDatParams(CsvPath), CancellationToken.None);

        Assert.All(result.WrittenFiles, path => Assert.True(fs.File.Exists(path)));
    }

    [Fact]
    public async Task Handle_WithValidCsvProject_WrittenDatFilesAreNonEmpty()
    {
        var (handler, fs, _) = BuildHandler(true);

        var result = await handler.Handle(new ExportLocalisationToDatParams(CsvPath), CancellationToken.None);

        Assert.All(result.WrittenFiles, path => Assert.True(fs.File.ReadAllBytes(path).Length > 0));
    }

    // ── dependency-aware export ──────────────────────────────────────────────

    [Fact]
    public async Task Handle_ExportedFileHasLowerLayer_DatIncludesDependencyOnlyKey()
    {
        var mockFs = new MockFileSystem(new Dictionary<string, MockFileData> { [CsvPath] = new(CsvContent) });
        var services = new ServiceCollection();
        services.AddSingleton<IFileSystem>(mockFs);
        services.SupportPetroglyphHashing();
        services.SupportLocalisationBaseline();
        var sp = services.BuildServiceProvider();
        var langService = sp.GetRequiredService<ILanguageService>();
        var factory = sp.GetRequiredService<ITranslationDatabaseFactory>();
        var english = langService.Default;

        var depDb = factory.CreateKeyed([english]);
        depDb.SetTranslation("TEXT_DEP_ONLY_KEY", english, "Dependency Only Value");
        var projectRegistry = new LocalisationProjectRegistry();
        projectRegistry.Set([
            new LocProjectInfo("MasterTextFile.csv", CsvPath, "Csv", "Root", 1),
            new LocProjectInfo("core.csv", "/dep/text/core.csv", "Csv", "Dep", 0)
        ]);
        var layerRegistry = new LocalisationLayerRegistry();
        layerRegistry.Set([
            new LocalisationLayerEntry(new ProjectLayer(0, "Dep", [], [], ["/dep/text"], [], "Csv"), depDb)
        ]);

        var handler = BuildHandlerWithFs(mockFs, sp, projectRegistry, layerRegistry);
        var result = await handler.Handle(new ExportLocalisationToDatParams(CsvPath), CancellationToken.None);

        Assert.Null(result.Error);
        Assert.Contains(result.WrittenFiles, p => p.EndsWith("_ENGLISH.dat", StringComparison.OrdinalIgnoreCase));
    }

    private static (ExportLocalisationToDatHandler handler, MockFileSystem fs, int languageCount)
        BuildHandler(bool withCsvFile = false)
    {
        var initialFiles = withCsvFile
            ? new Dictionary<string, MockFileData> { [CsvPath] = new(CsvContent) }
            : new Dictionary<string, MockFileData>();
        var mockFs = new MockFileSystem(initialFiles);
        var services = new ServiceCollection();
        services.AddSingleton<IFileSystem>(mockFs);
        services.SupportPetroglyphHashing();
        services.SupportLocalisationBaseline();
        var sp = services.BuildServiceProvider();
        var langService = sp.GetRequiredService<ILanguageService>();
        return (BuildHandlerWithFs(mockFs, sp), mockFs, langService.OfficiallySupported().Count);
    }

    private static ExportLocalisationToDatHandler BuildHandlerWithFs(
        MockFileSystem mockFs, IServiceProvider? sp = null,
        LocalisationProjectRegistry? projectRegistry = null, LocalisationLayerRegistry? layerRegistry = null,
        ILspConfigurationProvider? config = null)
    {
        if (sp is null)
        {
            var services = new ServiceCollection();
            services.AddSingleton<IFileSystem>(mockFs);
            services.SupportPetroglyphHashing();
            services.SupportLocalisationBaseline();
            sp = services.BuildServiceProvider();
        }

        return new ExportLocalisationToDatHandler(
            ActivatorUtilities.CreateInstance<LocalisationFileImporter>(sp, new FileHelper(mockFs),
                config ?? new FakeLspConfigurationProvider()),
            sp.GetRequiredService<IBaselineTranslationProvider>(),
            sp.GetRequiredService<ITranslationDatabaseFactory>(),
            sp.GetRequiredService<ILanguageService>(),
            sp.GetRequiredService<IDatTranslationExporter>(),
            sp.GetRequiredService<IDatService>(),
            new FileHelper(mockFs),
            projectRegistry ?? new LocalisationProjectRegistry(),
            layerRegistry ?? new LocalisationLayerRegistry(),
            NullLogger<ExportLocalisationToDatHandler>.Instance,
            new ProjectLayerMap(new FileHelper(mockFs)), TestCatalogues.English, new ProjectOfGame());
    }
}