// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.Files.DAT.Data;
using PG.StarWarsGame.Files.DAT.Services;
using PG.StarWarsGame.LSP.Localisation.Rows;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.Localisation.Baseline;
using PG.StarWarsGame.Localisation.Data;
using PG.StarWarsGame.Localisation.IO.Dat;
using PG.StarWarsGame.Localisation.Languages;
using PG.StarWarsGame.LSP.Server.Project;
using PG.StarWarsGame.Localisation.Services;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Server.Localisation;

public sealed class ExportLocalisationToDatHandler
    : IJsonRpcRequestHandler<ExportLocalisationToDatParams, ExportLocalisationToDatResult>
{
    private readonly IBaselineTranslationProvider _baselineProvider;
    private readonly IMessageCatalog _messages;
    private readonly IDatTranslationExporter _datExporter;
    private readonly IDatService _datFileService;
    private readonly ITranslationDatabaseFactory _factory;
    private readonly IFileHelper _fileHelper;
    private readonly ILocalisationFileImporter _importer;
    private readonly ILanguageService _langService;
    private readonly ILocalisationLayerRegistry _layerRegistry;
    private readonly IProjectLayerMap _layers;
    private readonly ILogger<ExportLocalisationToDatHandler> _logger;
    private readonly ILocalisationProjectRegistry _projectRegistry;
    private readonly IModProjectReloadService _project;

    public ExportLocalisationToDatHandler(
        ILocalisationFileImporter importer,
        IBaselineTranslationProvider baselineProvider,
        ITranslationDatabaseFactory factory,
        ILanguageService langService,
        IDatTranslationExporter datExporter,
        IDatService datFileService,
        IFileHelper fileHelper,
        ILocalisationProjectRegistry projectRegistry,
        ILocalisationLayerRegistry layerRegistry,
        ILogger<ExportLocalisationToDatHandler> logger,
        IProjectLayerMap layers,
        IMessageCatalog messages,
        IModProjectReloadService project)
    {
        _project = project;
        _importer = importer;
        _baselineProvider = baselineProvider;
        _factory = factory;
        _langService = langService;
        _datExporter = datExporter;
        _datFileService = datFileService;
        _fileHelper = fileHelper;
        _projectRegistry = projectRegistry;
        _layerRegistry = layerRegistry;
        _logger = logger;
        _messages = messages;
        _layers = layers;
    }

    public async Task<ExportLocalisationToDatResult> Handle(
        ExportLocalisationToDatParams request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.ProjectFilePath))
            return new ExportLocalisationToDatResult([],
                _messages.Format("LocExportDat_NoProjectFilePathProvided"));

        var fs = _fileHelper.FileSystem;
        if (!fs.File.Exists(request.ProjectFilePath))
            return new ExportLocalisationToDatResult([],
                _messages.Format("LocExportDat_FileNotFound", request.ProjectFilePath));

        // The DAT files are written beside the source - into the dependency's own directory when
        // the source is its file (#276).
        if (LocalisationLayerGuard.ReadOnlyObjection(
                _layers, _fileHelper, request.ProjectFilePath, _messages) is { } readOnly)
            return new ExportLocalisationToDatResult([], readOnly);

        // A DAT is what this builds, never its source.
        var ext = fs.Path.GetExtension(request.ProjectFilePath).ToLowerInvariant();
        if (LocalisationFormat.FromExtension(ext) is not { IsText: true } format)
            return new ExportLocalisationToDatResult([],
                _messages.Format("LocExportDat_UnsupportedFormat", ext));

        var languages = _langService.OfficiallySupported();
        var isCredits = LocalisationCategoryResolver.Resolve(
            _projectRegistry, _fileHelper, request.ProjectFilePath) == LocCategory.Credits;

        // A credits export is the file itself, in order: an ordered database (which makes
        // DatTranslationExporter pick the credits builder over the CRC-sorted MasterText one), with
        // no baseline or layer seeding. Inheritance is a keyed idea - prepending the game's
        // MasterText to a crawl would be nonsense, and merging by key would collapse the duplicate
        // keys the format is built on.
        ITranslationDatabase merged;
        if (isCredits)
        {
            merged = _factory.CreateOrdered(languages);
        }
        else
        {
            // Seed with baseline + every dependency layer below the exported file's own layer, so a
            // patch mod's export includes translations it inherits from a base-translation dependency,
            // not just the shipped game text - then the selected file is imported on top below.
            // The shipped text is the project's game's only: the base game ships none of the expansion's.
            var keyed = _factory.CreateKeyed(languages);
            LocalisationLayerMerge.MergeBaselineAndLowerLayers(
                keyed,
                [
                    .. BaselineMasterTexts.Contexts(_project.Game)
                        .Select(g => _baselineProvider.GetMasterText(g, languages))
                ],
                _layerRegistry.Layers, ResolveBelowRank(request.ProjectFilePath));
            merged = keyed;
        }

        try
        {
            await _importer.ImportAsync(request.ProjectFilePath, format, merged, ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to load workspace file '{Path}'", request.ProjectFilePath);
            return new ExportLocalisationToDatResult([],
                _messages.Format("LocExportDat_FailedLoadFile", ex.Message));
        }

        var dir = fs.Path.GetDirectoryName(request.ProjectFilePath)!;

        // Every language is exported before a file is written. The exporter fails on an entry the
        // DAT builder does not take, a key that ends in a space for one, and a failed export must
        // not leave the files of the languages before it behind.
        List<(IAlamoLanguageDefinition Language, IDatModel Model)> exported;
        try
        {
            exported = languages
                .Select(lang => (Language: lang, Model: _datExporter.Export(merged, lang)))
                .Where(export => export.Model.Count > 0)
                .ToList();
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogError(ex, "Failed to export '{Path}' to DAT", request.ProjectFilePath);
            return new ExportLocalisationToDatResult([],
                _messages.Format("LocExportDat_FailedExport", ex.Message));
        }

        var written = new List<string>();
        foreach (var (lang, model) in exported)
        {
            // Lowercase to match the engine's own files - it ships creditstext_english.dat and
            // mastertextfile_english.dat, and reads either case. A credits export written under the
            // MasterText stem would never be read as a crawl, which is why the stem is chosen here.
            var stem = isCredits ? "creditstext" : "mastertextfile";
            var outPath = fs.Path.Combine(
                dir, $"{stem}_{lang.LanguageIdentifier.ToLowerInvariant()}.dat");
            using var outStream = fs.File.Create(outPath);
            _datFileService.CreateDatBinary(outStream, model, model.Layout);
            written.Add(outPath);
        }

        _logger.LogInformation("Exported {Count} DAT files from '{Path}'", written.Count, request.ProjectFilePath);
        return new ExportLocalisationToDatResult(written, null);
    }

    // The rank of the layer that owns projectFilePath - everything strictly below it (dependency
    // layers) is merged in as "inherited" before the file itself is imported on top.
    private int? ResolveBelowRank(string? projectFilePath)
    {
        if (string.IsNullOrEmpty(projectFilePath)) return null;
        var project = _projectRegistry.Projects.FirstOrDefault(p =>
            string.Equals(p.FilePath, projectFilePath, StringComparison.OrdinalIgnoreCase));
        return project?.Rank;
    }
}