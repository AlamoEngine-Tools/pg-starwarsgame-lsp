// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.LSP.Server.Project;
using PG.StarWarsGame.Localisation.Baseline;
using PG.StarWarsGame.Localisation.Data;
using PG.StarWarsGame.Localisation.Languages;

namespace PG.StarWarsGame.LSP.Server.Localisation;

/// <summary>
///     The text a localisation file inherits, in every language asked for: the shipped text of the
///     project's game, then each layer below the file's own, the nearer layer winning. The grid
///     compares a file with it, and the DAT export starts from it.
/// </summary>
public interface IInheritedLocalisationText
{
    /// <summary>
    ///     What <paramref name="projectFilePath" /> inherits. The game's text alone for a file of no
    ///     registered layer, or for none.
    /// </summary>
    Task<IKeyedTranslationDatabase> ReadAsync(
        string? projectFilePath, IReadOnlyList<IAlamoLanguageDefinition> languages, CancellationToken ct);
}

/// <summary>
///     Reads the layers below a file from their text files on each call. The layers the loader keeps
///     feed the index and hold the configured language only: merged from there, a dependency's other
///     languages were lost - from the grid's inherited text and from a mod's exported DAT files.
/// </summary>
public sealed class InheritedLocalisationText(
    IBaselineTranslationProvider baselineProvider,
    ITranslationDatabaseFactory factory,
    ILocalisationFileImporter importer,
    IFileHelper fileHelper,
    ILocalisationProjectRegistry projectRegistry,
    ILocalisationLayerRegistry layerRegistry,
    IModProjectReloadService project,
    ILogger<InheritedLocalisationText> logger) : IInheritedLocalisationText
{
    public async Task<IKeyedTranslationDatabase> ReadAsync(
        string? projectFilePath, IReadOnlyList<IAlamoLanguageDefinition> languages, CancellationToken ct)
    {
        var belowRank = RankOf(projectFilePath);
        var layers = belowRank is { } rank
            ? await ReadLayersBelowAsync(rank, languages, ct)
            : [];

        // The shipped text of the project's game only: the base game ships none of the expansion's.
        var merged = factory.CreateKeyed(languages);
        LocalisationLayerMerge.MergeBaselineAndLowerLayers(
            merged,
            [.. BaselineMasterTexts.Contexts(project.Game).Select(g => baselineProvider.GetMasterText(g, languages))],
            layers, belowRank);
        return merged;
    }

    // The rank of the layer that owns the file: every layer strictly below it is what the file
    // inherits. Null when no file was named or it is no registered localisation file.
    private int? RankOf(string? projectFilePath)
    {
        if (string.IsNullOrEmpty(projectFilePath)) return null;
        return projectRegistry.Projects.FirstOrDefault(p =>
            string.Equals(p.FilePath, projectFilePath, StringComparison.OrdinalIgnoreCase))?.Rank;
    }

    private async Task<List<LocalisationLayerEntry>> ReadLayersBelowAsync(
        int rank, IReadOnlyList<IAlamoLanguageDefinition> languages, CancellationToken ct)
    {
        var read = new List<LocalisationLayerEntry>();
        foreach (var entry in layerRegistry.Layers.Where(e => e.Layer.Rank < rank))
        {
            var db = factory.CreateKeyed(languages);
            // Text files only: a credits file is an ordered crawl, and inheritance is a keyed idea.
            foreach (var file in projectRegistry.Projects.Where(p =>
                         p.Rank == entry.Layer.Rank && p.Category == LocCategory.Text))
                await ImportAsync(file.FilePath, db, ct);
            read.Add(entry with { Database = db });
        }

        return read;
    }

    // A file the loader read but this cannot is skipped, as the loader skips one it cannot read.
    private async Task ImportAsync(string path, ITranslationDatabase db, CancellationToken ct)
    {
        var extension = fileHelper.FileSystem.Path.GetExtension(path).ToLowerInvariant();
        if (LocalisationFormat.FromExtension(extension) is not { } format) return;
        try
        {
            await importer.ImportAsync(path, format, db, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Could not read the inherited localisation file '{Path}'", path);
        }
    }
}
