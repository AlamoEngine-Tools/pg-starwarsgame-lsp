// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Xml.Linq;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.Files.DAT.Services;
using PG.StarWarsGame.Localisation.Baseline;
using PG.StarWarsGame.Localisation.Data;
using PG.StarWarsGame.Localisation.IO.Csv;
using PG.StarWarsGame.Localisation.IO.Dat;
using PG.StarWarsGame.Localisation.IO.Properties;
using PG.StarWarsGame.Localisation.IO.Xml;
using PG.StarWarsGame.Localisation.Languages;
using PG.StarWarsGame.Localisation.Services;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Localisation;

public sealed class LocalisationLoader : ILocalisationLoader
{
    private readonly IBaselineTranslationProvider _baselineProvider;
    private readonly ILspConfigurationProvider _configProvider;
    private readonly ICsvTranslationImporter _csvImporter;
    private readonly IDatService _datFileService;
    private readonly IDatTranslationImporter _datImporter;
    private readonly ITranslationDatabaseFactory _factory;
    private readonly IFileHelper _fileHelper;
    private readonly IGameIndexService _indexService;
    private readonly ILanguageService _langService;
    private readonly LocalisationLayerRegistry _layerRegistry;
    private readonly ILogger<LocalisationLoader> _logger;
    private readonly IPropertiesTranslationImporter _nlsImporter;
    private readonly LocalisationProjectRegistry _registry;
    private readonly IXmlTranslationImporter _xmlImporter;

    public LocalisationLoader(
        IBaselineTranslationProvider baselineProvider,
        ITranslationDatabaseFactory factory,
        ICsvTranslationImporter csvImporter,
        IXmlTranslationImporter xmlImporter,
        IPropertiesTranslationImporter nlsImporter,
        IDatTranslationImporter datImporter,
        IDatService datFileService,
        ILanguageService langService,
        ILspConfigurationProvider configProvider,
        IFileHelper fileHelper,
        IGameIndexService indexService,
        LocalisationProjectRegistry registry,
        LocalisationLayerRegistry layerRegistry,
        ILogger<LocalisationLoader> logger)
    {
        _baselineProvider = baselineProvider;
        _factory = factory;
        _csvImporter = csvImporter;
        _xmlImporter = xmlImporter;
        _nlsImporter = nlsImporter;
        _datImporter = datImporter;
        _datFileService = datFileService;
        _langService = langService;
        _configProvider = configProvider;
        _fileHelper = fileHelper;
        _indexService = indexService;
        _registry = registry;
        _layerRegistry = layerRegistry;
        _logger = logger;
    }

    public async Task LoadAsync(WorkspaceConfiguration workspaceConfig, CancellationToken ct)
    {
        var config = _configProvider.Current;
        var locConfig = config.Localisation;

        // The GAME's language, not the LSP's own. config.Locale is ISO 639-1 and names the language
        // this server writes hover text and diagnostics in; it must never decide which string table
        // resolves.
        var language = LocalisationFileNameLanguageResolver.Configured(_langService, locConfig);

        // The project's game decides which shipped master texts resolve: the base game ships none
        // of the expansion's.
        var baselineDbs = BaselineMasterTexts.Contexts(workspaceConfig.Game)
            .Select(c => _baselineProvider.GetMasterText(c, language))
            .ToList();

        var registryEntries = new List<LocProjectInfo>();
        var layerDbs = new List<IKeyedTranslationDatabase>();
        var layerEntries = new List<LocalisationLayerEntry>();

        // pgproj mode is driven by the resolved project layers (or flat TextRoots as a single
        // synthetic layer). Each layer is loaded with its OWN resource type so a dependency's CSV is
        // never skipped because the root project declares a different type. Higher layers come first
        // so they win under the index's first-wins lookup.
        var textLayers = ResolveTextLayers(workspaceConfig);
        if (textLayers.Count > 0)
        {
            foreach (var layer in textLayers)
            {
                var layerType = layer.TextResourceType ?? locConfig.ResourceType;
                var paths = EnumerateFromTextRoots(layer.TextRoots, layerType);
                if (paths.Count == 0) continue;

                var db = _factory.CreateKeyed([language]);
                foreach (var path in paths)
                {
                    var category = CreditsFileClassifier.Classify(path, layer.Credits);

                    // Credits files are listed so the editor can offer them, but deliberately not
                    // imported: their keys are consumed by the engine's crawl, never referenced from
                    // XML, Lua or dialog. In the index they would make the unknown-key diagnostic
                    // accept a typo colliding with a credits line, and duplicate keys would make
                    // GetValue non-deterministic.
                    if (category == LocCategory.Text)
                        await TryImportFileAsync(path, layerType, language, db, ct);

                    registryEntries.Add(new LocProjectInfo(
                        Path.GetFileName(path), path, layerType, layer.Name, layer.Rank, category,
                        FileNameLanguageOf(path, layerType)));
                }

                layerDbs.Add(db);
                layerEntries.Add(new LocalisationLayerEntry(layer, db));
            }
        }
        else
        {
            // Fallback for a workspace with no resolved project: honour explicitly configured paths.
            var resourceType = locConfig.ResourceType;
            var sourcePaths = locConfig.SourcePaths;

            if (sourcePaths.Count > 0)
            {
                var db = _factory.CreateKeyed([language]);
                foreach (var path in sourcePaths)
                {
                    await TryImportFileAsync(path, resourceType, language, db, ct);
                    registryEntries.Add(
                        new LocProjectInfo(Path.GetFileName(path), path, resourceType, "workspace", 0));
                }

                layerDbs.Add(db);
            }
        }

        _registry.Set(registryEntries);
        _layerRegistry.Set(layerEntries);

        // Workspace layers (highest precedence first) shadow the shipped baseline.
        var databases = new List<IKeyedTranslationDatabase>(layerDbs);
        databases.AddRange(baselineDbs);
        _indexService.ApplyLocalisation(new TranslationDatabaseLocalisationIndex(databases, language));
    }

    // Project layers that carry text, highest precedence first. Falls back to a single synthetic
    // layer when only flat TextRoots are present (older callers / no resolved layers). An empty
    // result means heuristic mode.
    private static IReadOnlyList<ProjectLayer> ResolveTextLayers(WorkspaceConfiguration workspaceConfig)
    {
        if (workspaceConfig.Layers.Count > 0)
            return workspaceConfig.Layers.OrderByDescending(l => l.Rank).ToList();

        if (workspaceConfig.TextRoots.Count > 0)
            return
            [
                new ProjectLayer(0, "workspace", [], [], workspaceConfig.TextRoots, [],
                    workspaceConfig.TextResourceType)
            ];

        return [];
    }

    /// <summary>
    ///     The language a file's name declares, for the formats that declare one there.
    ///     <para>
    ///         Null for the multi-language formats, and also null when a single-language file does not
    ///         name a language: reporting the assumed fallback would let the Mod Browser show a language
    ///         the file never claimed, which is the invisible-language problem in a new place.
    ///     </para>
    /// </summary>
    private string? FileNameLanguageOf(string path, string resourceType)
    {
        if (!LocalisationFileNameLanguageResolver.CarriesLanguageInFileName(
                ResourceTypeToExtension(resourceType)))
            return null;

        return LocalisationFileNameLanguageResolver.TryResolve(path, _langService, out var language)
            ? language!.LanguageIdentifier
            : null;
    }

    private IReadOnlyList<string> EnumerateFromTextRoots(IReadOnlyList<string> textRoots, string resourceType)
    {
        var ext = ResourceTypeToExtension(resourceType);
        var results = new List<string>();
        foreach (var dir in textRoots)
        {
            if (!_fileHelper.FileSystem.Directory.Exists(dir)) continue;

            // Enumerated wide and filtered here rather than globbed on "*<ext>": .NET's glob matching
            // is case-insensitive on Windows but case-sensitive elsewhere, so a ".CSV" file was
            // invisible on Linux and macOS - and MockFileSystem does not reproduce that, so no test
            // would have caught it.
            results.AddRange(_fileHelper.FileSystem.Directory
                .EnumerateFiles(dir, "*", SearchOption.TopDirectoryOnly)
                .Where(p => string.Equals(
                    _fileHelper.FileSystem.Path.GetExtension(p), ext, StringComparison.OrdinalIgnoreCase)));
        }

        return results;
    }

    private async Task TryImportFileAsync(
        string path, string resourceType, IAlamoLanguageDefinition language,
        IKeyedTranslationDatabase db, CancellationToken ct)
    {
        // A single-language file (.dat, .properties) names its language in its file name and holds
        // nothing else. One that holds a different language than the index resolves contributes
        // nothing, so it is skipped rather than imported as though its text were the index language -
        // which is how German strings used to end up served as English translations.
        if (LocalisationFileNameLanguageResolver.CarriesLanguageInFileName(ResourceTypeToExtension(resourceType)))
        {
            var fileLanguage = LocalisationFileNameLanguageResolver.Resolve(
                path, _langService, language, out var resolvedFromFileName);

            if (!resolvedFromFileName)
                _logger.LogWarning(
                    "{Path} does not say which language it holds; assuming {Language}. Rename it to " +
                    "'..._{LanguageSuffix}{Extension}' to make it explicit.",
                    path, language.LanguageIdentifier, language.LanguageIdentifier,
                    ResourceTypeToExtension(resourceType));

            if (!fileLanguage.Equals(language))
            {
                _logger.LogDebug(
                    "Skipping {Path}: it holds {FileLanguage} and the index resolves {IndexLanguage}.",
                    path, fileLanguage.LanguageIdentifier, language.LanguageIdentifier);
                return;
            }
        }

        // DAT is binary - it never goes through the text-read path below.
        if (string.Equals(resourceType, "dat", StringComparison.OrdinalIgnoreCase))
        {
            try
            {
                using var datFile = _datFileService.LoadFile(path);
                _datImporter.Import(datFile.Content, language, db);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to import DAT localisation file {Path}", path);
            }

            return;
        }

        string content;
        try
        {
            content = await _fileHelper.FileSystem.File.ReadAllTextAsync(path, ct);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not read localisation file {Path}", path);
            return;
        }

        try
        {
            switch (resourceType.ToLowerInvariant())
            {
                case "csv":
                    using (var reader = new StringReader(content))
                    {
                        _csvImporter.Import(reader, db);
                    }

                    break;
                case "xml":
                    var xdoc = XDocument.Parse(content);
                    _xmlImporter.Import(xdoc, db);
                    break;
                case "nls":
                    using (var reader = new StringReader(content))
                    {
                        _nlsImporter.Import(reader, language, db);
                    }

                    break;
                default:
                    _logger.LogWarning("Unknown localisation ResourceType '{Type}'; skipping {Path}",
                        resourceType, path);
                    break;
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to import localisation file {Path}", path);
        }
    }

    private static string ResourceTypeToExtension(string resourceType)
    {
        return resourceType.ToLowerInvariant() switch
        {
            "csv" => ".csv",
            "xml" => ".xml",
            "nls" => ".properties",
            "dat" => ".dat",
            _ => ".csv"
        };
    }
}
