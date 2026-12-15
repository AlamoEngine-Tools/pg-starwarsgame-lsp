// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using MediatR;
using Microsoft.Extensions.Logging;
using Newtonsoft.Json.Linq;
using OmniSharp.Extensions.LanguageServer.Protocol.Client.Capabilities;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using OmniSharp.Extensions.LanguageServer.Protocol.Workspace;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.Localisation.Data;
using PG.StarWarsGame.Localisation.Services;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Project;
using PG.StarWarsGame.LSP.Server.Startup;

namespace PG.StarWarsGame.LSP.Server.Commands;

// One-time migration action: adopts a directory of *existing* translation files (CSV/XML/NLS)
// into the .pgproj's "localisation" node - either by pure registration (source and target format
// match, files untouched) or by converting the source files into a new target format/directory.
// Complements InitLocalisationProjectCommandHandler, which only ever creates a fresh
// baseline-seeded file and has no path for adopting content that already exists.
public sealed class ImportLocalisationProjectCommandHandler : ExecuteCommandHandlerBase
{
    public const string CommandName = "aet-eaw-edit.lsp.importLocalisationProject";
    private readonly ILspConfigurationProvider _config;

    private readonly IMessageCatalog _messages;
    private readonly ITranslationDatabaseFactory _factory;
    private readonly IFileHelper _fileHelper;
    private readonly IModProjectFileWriter _fileWriter;
    private readonly ILocalisationFileImporter _importer;
    private readonly ILanguageService _langService;
    private readonly ILogger<ImportLocalisationProjectCommandHandler> _logger;
    private readonly IUserNotifier _notifier;
    private readonly IModProjectReloadService _reloadService;
    private readonly ILocalisationSeedFileWriter _seedWriter;

    public ImportLocalisationProjectCommandHandler(
        ILocalisationFileImporter importer,
        ITranslationDatabaseFactory factory,
        ILanguageService langService,
        ILocalisationSeedFileWriter seedWriter,
        IFileHelper fileHelper,
        IModProjectReloadService reloadService,
        IModProjectFileWriter fileWriter,
        ILogger<ImportLocalisationProjectCommandHandler> logger,
        ILspConfigurationProvider config,
        IUserNotifier notifier,
        IMessageCatalog messages)
    {
        _notifier = notifier;
        _importer = importer;
        _factory = factory;
        _langService = langService;
        _seedWriter = seedWriter;
        _fileHelper = fileHelper;
        _reloadService = reloadService;
        _fileWriter = fileWriter;
        _logger = logger;
        _config = config;
        _messages = messages;
    }

    public override async Task<Unit> Handle(ExecuteCommandParams request, CancellationToken ct)
    {
        if (request.Arguments?.FirstOrDefault() is not JObject args)
        {
            Fail(_messages.Format("LocImport_CannotImportLocalisationFilesCommand"));
            return Unit.Value;
        }

        var sourceFormatName = args.Value<string>("sourceFormat");
        var sourceDirectory = args.Value<string>("sourceDirectory");
        var targetFormatName = args.Value<string>("targetFormat");
        var targetDirectory = args.Value<string>("targetDirectory"); // required only when converting

        if (string.IsNullOrWhiteSpace(sourceFormatName) || string.IsNullOrWhiteSpace(sourceDirectory) ||
            string.IsNullOrWhiteSpace(targetFormatName))
        {
            Fail(_messages.Format("LocImport_CannotImportLocalisationFilesSource"));
            return Unit.Value;
        }

        if (LocalisationFormat.FromId(sourceFormatName) is not { } sourceFormat)
        {
            Fail(_messages.Format("LocImport_CannotImportNoFormat", sourceFormatName));
            return Unit.Value;
        }

        var targetFormat = LocalisationFormat.FromId(targetFormatName);

        var rootLayer = _reloadService.LastWorkspaceConfig?.Layers
            .OrderByDescending(l => l.Rank).FirstOrDefault();
        if (rootLayer?.ProjectPath is not { } pgprojPath)
        {
            Fail(_messages.Format("LocImport_CannotImportLocalisationFilesNo"));
            return Unit.Value;
        }

        var fs = _fileHelper.FileSystem;
        if (!fs.Directory.Exists(sourceDirectory))
        {
            Fail(_messages.Format("LocImport_CannotImportLocalisationFilesFolder",
                sourceDirectory));
            return Unit.Value;
        }

        var sourceExt = sourceFormat.Extension;
        var sourceFiles = fs.Directory
            .EnumerateFiles(sourceDirectory, "*", SearchOption.TopDirectoryOnly)
            // Filtered rather than globbed - see LocalisationLoader.EnumerateFromTextRoots.
            .Where(p => string.Equals(
                fs.Path.GetExtension(p), sourceExt, StringComparison.OrdinalIgnoreCase))
            .ToList();
        if (sourceFiles.Count == 0)
        {
            Fail(_messages.Format("LocImport_NothingImportNoFilesWere", sourceExt,
                sourceDirectory));
            return Unit.Value;
        }

        var pgprojDir = fs.Path.GetDirectoryName(pgprojPath)!;

        string relativeDirectory;
        string outcome;
        if (targetFormat == sourceFormat)
        {
            // Pure registration - the user's existing files are left untouched.
            var relative = fs.Path.GetRelativePath(pgprojDir, sourceDirectory);
            if (fs.Path.IsPathRooted(relative))
            {
                Fail(_messages.Format("LocImport_CannotImportLocalisationFilesDifferent",
                    sourceDirectory));
                return Unit.Value;
            }

            relativeDirectory = GamePaths.Key(relative);
            outcome = _messages.Format(
                "LocImport_LocalisationProjectImportedRegisteredFile", sourceFiles.Count, sourceExt, relativeDirectory);
        }
        else
        {
            if (string.IsNullOrWhiteSpace(targetDirectory))
            {
                Fail(_messages.Format("LocImport_CannotConvertNoTargetFolder", sourceFormatName,
                    targetFormatName));
                return Unit.Value;
            }

            var targetFileName = targetFormat?.SeedFileName(
                LocalisationFileNameLanguageResolver
                    .Configured(_langService, _config.Current.Localisation).LanguageIdentifier);
            if (targetFormat is null || targetFileName is null)
            {
                Fail(_messages.Format("LocImport_CannotImportLocalisationFilesNot",
                    targetFormatName));
                return Unit.Value;
            }

            var absoluteTargetDir = fs.Path.Combine(pgprojDir, targetDirectory);
            var targetPath = fs.Path.Combine(absoluteTargetDir, targetFileName);
            if (fs.File.Exists(targetPath))
            {
                Fail(_messages.Format("LocImport_NothingWasImportedAlreadyExists",
                    targetPath));
                return Unit.Value;
            }

            var languages = _langService.OfficiallySupported();
            var merged = _factory.CreateKeyed(languages);

            // A file that cannot be read is skipped rather than failing the whole import - one
            // corrupt file among twenty should not block the other nineteen. But skipping silently
            // is how an import "succeeds" into an empty file, so the count is reported below.
            var skipped = 0;
            foreach (var path in sourceFiles)
                if (!await ImportFileAsync(path, sourceFormat, merged, ct))
                    skipped++;

            if (skipped > 0)
                Fail(_messages.Format("LocImport_FileSCouldNotBe", skipped,
                    sourceFiles.Count, sourceDirectory));

            var writtenPath = await _seedWriter.WriteAsync(merged, targetFormat, absoluteTargetDir, ct);
            if (writtenPath is null)
            {
                Fail(_messages.Format("LocImport_CannotImportLocalisationFilesNot",
                    targetFormatName));
                return Unit.Value;
            }

            _logger.LogInformation(
                "aet-eaw-edit.lsp.importLocalisationProject: converted {Count} file(s) from {Source} to '{Path}'.",
                sourceFiles.Count, sourceFormat, writtenPath);

            relativeDirectory = targetDirectory;
            outcome = _messages.Format("LocImport_LocalisationProjectImportedConvertedFile",
                sourceFiles.Count - skipped, sourceFormatName, writtenPath);
        }

        await _fileWriter.SetLocalisationAsync(pgprojPath, targetFormat.Id.ToUpperInvariant(), relativeDirectory, ct);
        await _reloadService.ReloadAsync(ct);

        _logger.LogInformation(
            "aet-eaw-edit.lsp.importLocalisationProject: registered '{Dir}' ({Format}) with '{Pgproj}'.",
            relativeDirectory, targetFormat, pgprojPath);

        _notifier.ShowInfo(outcome);
        return Unit.Value;
    }

    /// <summary>
    ///     Reports a reason this command did nothing (or did less than asked), to the user and to
    ///     the log. See the same helper on
    ///     <see cref="InitLocalisationProjectCommandHandler" /> for why it exists.
    /// </summary>
    private void Fail(string message)
    {
        _logger.LogWarning("{Cmd}: {Reason}", CommandName, message);
        _notifier.ShowError(message);
    }

    /// <summary>Reads one source file into <paramref name="db" />. False if it had to be skipped.</summary>
    private async Task<bool> ImportFileAsync(
        string path, LocalisationFormat format, IKeyedTranslationDatabase db, CancellationToken ct)
    {
        // A DAT is one file per language with no self-describing language tag, so the language comes
        // from the file name - and one whose name gives none holds a language nobody can tell.
        if (format == LocalisationFormat.Dat &&
            !LocalisationFileNameLanguageResolver.TryResolve(path, _langService, out _))
        {
            _logger.LogWarning(
                "aet-eaw-edit.lsp.importLocalisationProject: could not determine a language from DAT " +
                "file name '{Path}' (expected '..._<LANGUAGE>.dat'); skipping.", path);
            return false;
        }

        try
        {
            await _importer.ImportAsync(path, format, db, ct);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "aet-eaw-edit.lsp.importLocalisationProject: failed to import '{Path}'.", path);
            return false;
        }
    }

    protected override ExecuteCommandRegistrationOptions CreateRegistrationOptions(
        ExecuteCommandCapability capability, ClientCapabilities clientCapabilities)
    {
        return new ExecuteCommandRegistrationOptions { Commands = new Container<string>(CommandName) };
    }
}