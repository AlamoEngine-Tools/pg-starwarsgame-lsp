// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Localisation.Rows;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.Localisation.Data;
using PG.StarWarsGame.Localisation.Services;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Project;

namespace PG.StarWarsGame.LSP.Server.Localisation;

/// <summary>
///     Rewrites one localisation file in another text format and repoints the project at it.
/// </summary>
/// <remarks>
///     The original file is kept, by the user's explicit choice: a conversion is not reversible
///     through undo (it writes to disk, like every other localisation write), so the previous
///     encoding stays on disk as the fallback. The loader picks files by the project's declared
///     format, so the leftover is inert rather than ambiguous - but it is still listed, which is why
///     the result says how many files were left in the old format.
/// </remarks>
public sealed class ConvertLocalisationFormatHandler
    : IJsonRpcRequestHandler<ConvertLocalisationFormatParams, ConvertLocalisationFormatResult>
{
    private readonly IMessageCatalog _messages;
    private readonly ILocalisationFileExporter _exporter;
    private readonly ITranslationDatabaseFactory _factory;
    private readonly IFileHelper _fileHelper;
    private readonly IModProjectFileWriter _fileWriter;
    private readonly ILocalisationFileImporter _importer;
    private readonly ILanguageService _langService;
    private readonly IProjectLayerMap _layers;
    private readonly ILogger<ConvertLocalisationFormatHandler> _logger;
    private readonly ILocalisationProjectRegistry _projectRegistry;
    private readonly IModProjectReloadService _reloadService;

    public ConvertLocalisationFormatHandler(
        ILocalisationFileImporter importer,
        ILocalisationFileExporter exporter,
        ITranslationDatabaseFactory factory,
        ILanguageService langService,
        IFileHelper fileHelper,
        ILocalisationProjectRegistry projectRegistry,
        IModProjectReloadService reloadService,
        IModProjectFileWriter fileWriter,
        ILogger<ConvertLocalisationFormatHandler> logger,
        IProjectLayerMap layers,
        IMessageCatalog messages)
    {
        _importer = importer;
        _exporter = exporter;
        _factory = factory;
        _langService = langService;
        _fileHelper = fileHelper;
        _projectRegistry = projectRegistry;
        _reloadService = reloadService;
        _fileWriter = fileWriter;
        _logger = logger;
        _messages = messages;
        _layers = layers;
    }

    public async Task<ConvertLocalisationFormatResult> Handle(
        ConvertLocalisationFormatParams request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.ProjectFilePath))
            return Fail(_messages.Format("LocConvert_NoLocalisationFileWasGiven"));

        var fs = _fileHelper.FileSystem;
        if (!fs.File.Exists(request.ProjectFilePath))
            return Fail(_messages.Format("LocConvert_CannotConvertDoesNotExist",
                request.ProjectFilePath));

        // A conversion writes the new files beside the source and rewrites the project file's
        // format, both of which are the dependency's to decide when the source is its file (#276).
        if (LocalisationLayerGuard.ReadOnlyObjection(
                _layers, _fileHelper, request.ProjectFilePath, _messages) is { } readOnly)
            return Fail(readOnly);

        // ReSharper disable once NullCoalescingConditionIsAlwaysNotNullAccordingToAPIContract - deserialized data; the declared type is not the payload's contract
        var targetFormat = LocalisationFormat.FromId(request.TargetFormat ?? string.Empty);
        if (targetFormat == LocalisationFormat.Dat)
            return Fail(_messages.Format("LocConvert_DatNotATarget"));

        if (targetFormat is not { IsText: true })
            return Fail(_messages.Format("LocConvert_NotFormatCanBeWritten",
                request.TargetFormat));

        var sourceExtension = fs.Path.GetExtension(request.ProjectFilePath).ToLowerInvariant();
        if (LocalisationFormat.FromExtension(sourceExtension) is not { } sourceFormat)
            return Fail(_messages.Format("LocConvert_CannotConvertNotLocalisationFormat",
                request.ProjectFilePath, sourceExtension));

        if (sourceFormat == targetFormat)
            return Fail(
                _messages.Format("LocConvert_AlreadyFormat", request.ProjectFilePath));

        // A single-language target gets one file per language in the source. Writing one file would
        // mean picking a language and dropping the others, which is exactly the silent data loss this
        // avoids - and the name has to say which language each file holds anyway.
        var fansOutPerLanguage = targetFormat.CarriesLanguageInFileName;

        // Credits repeat their keys and their order is the content, so they need the ordered
        // database - a keyed one silently collapses the crawl. Nothing is seeded underneath either
        // kind: a conversion re-encodes this one file, it does not merge the game's text into it.
        var languages = _langService.OfficiallySupported();
        var isCredits = LocalisationCategoryResolver.Resolve(
            _projectRegistry, _fileHelper, request.ProjectFilePath) == LocCategory.Credits;
        ITranslationDatabase db = isCredits
            ? _factory.CreateOrdered(languages)
            : _factory.CreateKeyed(languages);

        if (await ReadSourceAsync(request.ProjectFilePath, sourceFormat, db, ct) is { } readError)
            return Fail(readError);

        var targets = fansOutPerLanguage
            ? TargetsPerLanguage(request.ProjectFilePath, targetFormat.Extension, db)
            : [fs.Path.ChangeExtension(request.ProjectFilePath, targetFormat.Extension)];

        if (targets.Count == 0)
            return Fail(_messages.Format("LocConvert_CannotConvertHoldsNoTranslations",
                request.ProjectFilePath));

        // Checked before anything is written, so a collision cannot leave half a fan-out on disk.
        foreach (var existing in targets.Where(fs.File.Exists))
            return Fail(_messages.Format("LocConvert_TargetExists", existing));

        foreach (var target in targets)
            if (!await _exporter.WriteAsync(db, targetFormat, target, ct))
                return Fail(
                    _messages.Format("LocConvert_NotFormatCanBeWritten",
                        request.TargetFormat));

        _logger.LogInformation(
            "aet/convertLocalisationFormat: wrote {Count} file(s) from '{Source}': {Targets}.",
            targets.Count, request.ProjectFilePath, string.Join(", ", targets));

        var (changed, leftBehind) = await RepointProjectAsync(sourceFormat, targetFormat, ct);
        return new ConvertLocalisationFormatResult(targets, changed, leftBehind);
    }

    /// <summary>
    ///     One target path per language that actually carries a translation, named for that language.
    ///     <para>
    ///         Languages are taken from the entries rather than from <c>db.Languages</c>: the database
    ///         is created with every officially supported language registered, so the registered set
    ///         would produce a file per language the game knows, nearly all of them empty.
    ///     </para>
    /// </summary>
    private IReadOnlyList<string> TargetsPerLanguage(
        string sourcePath, string targetExtension, ITranslationDatabase db)
    {
        var fs = _fileHelper.FileSystem;
        var stem = fs.Path.GetFileNameWithoutExtension(sourcePath).ToLowerInvariant();

        // Built by replacing the source's file name in place rather than through Path.Combine, so the
        // separators the caller used survive - Combine would emit '\' on Windows for a path given
        // with '/', which the single-file branch (Path.ChangeExtension) does not do.
        var nameStart = sourcePath.Length - fs.Path.GetFileName(sourcePath).Length;
        var directoryPrefix = sourcePath[..nameStart];

        return db
            .SelectMany(entry => entry.Translations
                .Where(t => !string.IsNullOrEmpty(t.Value))
                .Select(t => t.Key.LanguageIdentifier))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(id => id, StringComparer.Ordinal)
            .Select(id => $"{directoryPrefix}{stem}_{id.ToLowerInvariant()}{targetExtension}")
            .ToList();
    }

    /// <summary>Reads the file into <paramref name="db" />, or returns why it could not be.</summary>
    private async Task<string?> ReadSourceAsync(
        string path, LocalisationFormat format, ITranslationDatabase db, CancellationToken ct)
    {
        // A DAT carries its language in its file name and nowhere else, so one whose name gives none
        // holds a language nobody can tell.
        if (format == LocalisationFormat.Dat &&
            !LocalisationFileNameLanguageResolver.TryResolve(path, _langService, out _))
            return _messages.Format("LocConvert_DatLanguageUnknown", path);

        try
        {
            await _importer.ImportAsync(path, format, db, ct);
            return null;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "aet/convertLocalisationFormat: failed to read '{Path}'.", path);
            return _messages.Format("LocConvert_CannotConvertCouldNotBe", path, ex.Message);
        }
    }

    /// <summary>
    ///     Points the <c>.pgproj</c> at the new format, when the converted file is the one its
    ///     declared format describes.
    /// </summary>
    /// <remarks>
    ///     Converting a file that is *not* in the project's format - a stray .properties in a CSV
    ///     project - must not drag the whole project across with it. In that case the new file is
    ///     written and the project is left exactly as it was.
    /// </remarks>
    private async Task<(bool Changed, int LeftBehind)> RepointProjectAsync(
        LocalisationFormat sourceFormat, LocalisationFormat targetFormat, CancellationToken ct)
    {
        var fs = _fileHelper.FileSystem;
        var rootLayer = _reloadService.LastWorkspaceConfig?.Layers
            .OrderByDescending(l => l.Rank).FirstOrDefault();

        if (rootLayer?.ProjectPath is not { } pgprojPath ||
            rootLayer.TextResourceType is not { } declaredFormat ||
            rootLayer.TextRoots.Count == 0)
            return (false, 0);

        // DAT is on the list of formats though no text format, so a DAT project recognises its own
        // files and its .pgproj follows the conversion.
        if (LocalisationFormat.FromId(declaredFormat) != sourceFormat)
            return (false, 0);

        var relative = fs.Path.GetRelativePath(fs.Path.GetDirectoryName(pgprojPath)!, rootLayer.TextRoots[0]);
        if (fs.Path.IsPathRooted(relative)) return (false, 0);

        await _fileWriter.SetLocalisationAsync(
            pgprojPath, targetFormat.Id.ToUpperInvariant(), GamePaths.Key(relative), ct);
        await _reloadService.ReloadAsync(ct);

        // Everything still in the old format is now inert: the loader reads the declared format
        // only. The count is what lets the caller warn while the change is still fresh.
        var leftBehind =
            _projectRegistry.Projects.Count(p => LocalisationFormat.FromId(p.ResourceType) == sourceFormat) - 1;

        return (true, Math.Max(0, leftBehind));
    }

    private ConvertLocalisationFormatResult Fail(string message)
    {
        _logger.LogWarning("aet/convertLocalisationFormat: {Reason}", message);
        return new ConvertLocalisationFormatResult([], Error: message);
    }
}