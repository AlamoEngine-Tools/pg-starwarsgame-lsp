// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.Localisation.Baseline;
using PG.StarWarsGame.Localisation.Data;
using PG.StarWarsGame.Localisation.Services;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Project;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Localisation;

namespace PG.StarWarsGame.LSP.Server.Tests.Localisation;

public sealed class GetBaselineEntriesHandlerTest
{
    [Fact]
    public async Task Handle_Always_ReturnsNonEmptyEntries()
    {
        var handler = BuildHandler();

        var result = await handler.Handle(new GetBaselineEntriesParams(), CancellationToken.None);

        Assert.NotEmpty(result.Entries);
    }

    [Fact]
    public async Task Handle_Always_AllEntryKeysAreNonEmpty()
    {
        var handler = BuildHandler();

        var result = await handler.Handle(new GetBaselineEntriesParams(), CancellationToken.None);

        Assert.All(result.Entries, e => Assert.NotEmpty(e.Key));
    }

    [Fact]
    public async Task Handle_Always_EnglishTranslationPresentOnEveryEntry()
    {
        var handler = BuildHandler();

        var result = await handler.Handle(new GetBaselineEntriesParams(), CancellationToken.None);

        Assert.All(result.Entries, e => Assert.True(
            e.Translations.ContainsKey("ENGLISH"),
            $"Entry '{e.Key}' is missing an ENGLISH translation"));
    }

    // The base game ships no expansion text, so an EaW project is offered none of it.
    [Fact]
    public async Task Handle_EawProject_OffersNoExpansionOnlyKey()
    {
        var focKeys = (await BuildHandler().Handle(new GetBaselineEntriesParams(), CancellationToken.None))
            .Entries.Select(e => e.Key).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var (eawHandler, _, _) = BuildHandlerWithRegistries(TargetGame.EAW);

        var eawKeys = (await eawHandler.Handle(new GetBaselineEntriesParams(), CancellationToken.None))
            .Entries.Select(e => e.Key).ToHashSet(StringComparer.OrdinalIgnoreCase);

        Assert.NotEmpty(eawKeys);
        Assert.True(eawKeys.IsProperSubsetOf(focKeys));
    }

    [Fact]
    public async Task Handle_Always_EachEntryHasAtLeastFiveLanguages()
    {
        var handler = BuildHandler();

        var result = await handler.Handle(new GetBaselineEntriesParams(), CancellationToken.None);

        var first = result.Entries.First();
        Assert.True(first.Translations.Count >= 5,
            $"Expected >= 5 language columns, got {first.Translations.Count}");
    }

    [Fact]
    public async Task Handle_Always_TranslationValuesAreStrings()
    {
        var handler = BuildHandler();

        var result = await handler.Handle(new GetBaselineEntriesParams(), CancellationToken.None);

        var entry = result.Entries.First();
        Assert.All(entry.Translations.Values, v => Assert.NotNull(v));
    }

    // ── dependency-aware "inherited" merge ───────────────────────────────────

    // The layer the loader keeps holds the configured language only; the dependency's German was
    // lost from what the grid compares a file with and fills it from.
    [Fact]
    public async Task Handle_WithProjectFilePath_IncludesLowerLayerTextInEveryLanguage()
    {
        var (handler, projectRegistry, layerRegistry) = BuildHandlerWithRegistries();
        projectRegistry.Set([
            new LocProjectInfo("MasterTextFile.csv", "/root/text/MasterTextFile.csv", "Csv", "Root", 1),
            new LocProjectInfo("core.csv", DepPath, "Csv", "Dep", 0)
        ]);
        SetDependencyLayer(layerRegistry);

        var result = await handler.Handle(
            new GetBaselineEntriesParams("/root/text/MasterTextFile.csv"), CancellationToken.None);

        var entry = Assert.Single(result.Entries, e => e.Key == "TEXT_FROM_DEP");
        Assert.Equal("From Dependency", entry.Translations["ENGLISH"]);
        Assert.Equal("Aus der Abhaengigkeit", entry.Translations["GERMAN"]);
    }

    [Fact]
    public async Task Handle_WithoutProjectFilePath_ExcludesLayerTranslations()
    {
        var (handler, projectRegistry, layerRegistry) = BuildHandlerWithRegistries();
        projectRegistry.Set([
            new LocProjectInfo("MasterTextFile.csv", "/root/text/MasterTextFile.csv", "Csv", "Root", 1),
            new LocProjectInfo("core.csv", DepPath, "Csv", "Dep", 0)
        ]);
        SetDependencyLayer(layerRegistry);

        var result = await handler.Handle(new GetBaselineEntriesParams(), CancellationToken.None);

        Assert.DoesNotContain(result.Entries, e => e.Key == "TEXT_FROM_DEP");
    }

    [Fact]
    public async Task Handle_ProjectFilePathIsTheDependencyItself_DoesNotIncludeOwnLayer()
    {
        // Querying with the dependency's own file (the lowest-ranked layer) must not merge in its
        // own database - only baseline, since there's nothing below rank 0.
        var (handler, projectRegistry, layerRegistry) = BuildHandlerWithRegistries();
        projectRegistry.Set([new LocProjectInfo("core.csv", DepPath, "Csv", "Dep", 0)]);
        SetDependencyLayer(layerRegistry);

        var result = await handler.Handle(
            new GetBaselineEntriesParams(DepPath), CancellationToken.None);

        Assert.DoesNotContain(result.Entries, e => e.Key == "TEXT_FROM_DEP");
    }

    [Fact]
    public async Task Handle_UnknownProjectFilePath_FallsBackToBaselineOnly()
    {
        var (handler, projectRegistry, layerRegistry) = BuildHandlerWithRegistries();
        projectRegistry.Set([new LocProjectInfo("core.csv", DepPath, "Csv", "Dep", 0)]);
        SetDependencyLayer(layerRegistry);

        var result = await handler.Handle(
            new GetBaselineEntriesParams("/not/a/registered/file.csv"), CancellationToken.None);

        Assert.DoesNotContain(result.Entries, e => e.Key == "TEXT_FROM_DEP");
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    /// <summary>A dependency's text file, in two languages.</summary>
    private const string DepPath = "/dep/text/core.csv";

    private const string DepContent =
        "key,ENGLISH,GERMAN\nTEXT_FROM_DEP,From Dependency,Aus der Abhaengigkeit\n";

    /// <summary>The dependency's layer, as the loader keeps it: its database in English only.</summary>
    private static void SetDependencyLayer(LocalisationLayerRegistry layerRegistry)
    {
        var services = new ServiceCollection();
        services.AddSingleton<IFileSystem>(new MockFileSystem());
        services.SupportPetroglyphHashing();
        services.SupportLocalisationBaseline();
        var sp = services.BuildServiceProvider();
        var english = sp.GetRequiredService<ILanguageService>().Default;
        var depDb = sp.GetRequiredService<ITranslationDatabaseFactory>().CreateKeyed([english]);
        depDb.SetTranslation("TEXT_FROM_DEP", english, "From Dependency");
        layerRegistry.Set([
            new LocalisationLayerEntry(new ProjectLayer(0, "Dep", [], [], ["/dep/text"], [], "Csv"), depDb)
        ]);
    }

    private static GetBaselineEntriesHandler BuildHandler()
    {
        var (handler, _, _) = BuildHandlerWithRegistries();
        return handler;
    }

    private static (GetBaselineEntriesHandler Handler, LocalisationProjectRegistry ProjectRegistry,
        LocalisationLayerRegistry LayerRegistry) BuildHandlerWithRegistries(TargetGame game = TargetGame.FOC)
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData> { [DepPath] = new(DepContent) });
        var services = new ServiceCollection();
        services.AddSingleton<IFileSystem>(fs);
        services.SupportPetroglyphHashing();
        services.SupportLocalisationBaseline();
        var sp = services.BuildServiceProvider();

        var projectRegistry = new LocalisationProjectRegistry();
        var layerRegistry = new LocalisationLayerRegistry();
        var fileHelper = new FileHelper(fs);
        var project = new ProjectOfGame(game);

        var handler = new GetBaselineEntriesHandler(
            sp.GetRequiredService<IBaselineTranslationProvider>(),
            sp.GetRequiredService<ILanguageService>(),
            new InheritedLocalisationText(
                sp.GetRequiredService<IBaselineTranslationProvider>(),
                sp.GetRequiredService<ITranslationDatabaseFactory>(),
                ActivatorUtilities.CreateInstance<LocalisationFileImporter>(sp, fileHelper,
                    new FakeLspConfigurationProvider()),
                fileHelper,
                projectRegistry,
                layerRegistry,
                project,
                NullLogger<InheritedLocalisationText>.Instance),
            fileHelper,
            projectRegistry,
            project);

        return (handler, projectRegistry, layerRegistry);
    }
}
