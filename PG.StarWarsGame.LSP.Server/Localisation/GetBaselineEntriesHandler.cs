// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Localisation.Rows;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.Localisation.Baseline;
using PG.StarWarsGame.Localisation.Services;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Project;

namespace PG.StarWarsGame.LSP.Server.Localisation;

public sealed class GetBaselineEntriesHandler
    : IJsonRpcRequestHandler<GetBaselineEntriesParams, GetBaselineEntriesResult>
{
    private readonly IBaselineTranslationProvider _baselineProvider;
    private readonly IFileHelper _fileHelper;
    private readonly IInheritedLocalisationText _inherited;
    private readonly ILanguageService _langService;
    private readonly ILocalisationProjectRegistry _projectRegistry;
    private readonly IModProjectReloadService _project;

    public GetBaselineEntriesHandler(
        IBaselineTranslationProvider baselineProvider,
        ILanguageService langService,
        IInheritedLocalisationText inherited,
        IFileHelper fileHelper,
        ILocalisationProjectRegistry projectRegistry,
        IModProjectReloadService project)
    {
        _baselineProvider = baselineProvider;
        _langService = langService;
        _inherited = inherited;
        _fileHelper = fileHelper;
        _projectRegistry = projectRegistry;
        _project = project;
    }

    public async Task<GetBaselineEntriesResult> Handle(
        GetBaselineEntriesParams request, CancellationToken ct)
    {
        var languages = _langService.OfficiallySupported();

        // A credits file gets the game's own credits, not its MasterText. The two share nothing: a
        // credits "key" is a formatting directive repeated on hundreds of rows, so the caller
        // matches these entries by their text rather than by key. Flattened as they come, with no
        // layer merge - inheritance is a keyed idea and means nothing for an ordered list.
        // The path is optional on this request - without one there is no file to classify, and the
        // MasterText baseline is the only sensible answer.
        if (!string.IsNullOrWhiteSpace(request.ProjectFilePath)
            && LocalisationCategoryResolver.Resolve(
                _projectRegistry, _fileHelper, request.ProjectFilePath) == LocCategory.Credits)
        {
            var credits = new List<BaselineEntry>();
            // The shipped credits of the project's game only: the base game ships none of the expansion's.
            foreach (var db in BaselineMasterTexts.Contexts(_project.Game)
                         .Select(g => _baselineProvider.GetCreditsText(g, languages)))
            foreach (var entry in db)
                credits.Add(new BaselineEntry(
                    entry.Key,
                    entry.Translations.ToDictionary(kv => kv.Key.LanguageIdentifier, kv => kv.Value)));

            return new GetBaselineEntriesResult(credits);
        }

        var merged = await _inherited.ReadAsync(request.ProjectFilePath, languages, ct);

        var entries = merged
            .Select(e => new BaselineEntry(
                e.Key,
                e.Translations.ToDictionary(kv => kv.Key.LanguageIdentifier, kv => kv.Value)))
            .ToList();

        return new GetBaselineEntriesResult(entries);
    }
}
