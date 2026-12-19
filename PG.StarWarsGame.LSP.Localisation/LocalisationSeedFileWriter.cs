// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.Localisation.Data;
using PG.StarWarsGame.Localisation.Services;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Localisation;

public sealed class LocalisationSeedFileWriter(
    ILocalisationFileExporter exporter,
    ILanguageService langService,
    IFileHelper fileHelper,
    ILspConfigurationProvider configProvider) : ILocalisationSeedFileWriter
{
    public async Task<string?> WriteAsync(
        IKeyedTranslationDatabase db, LocalisationFormat format, string targetDir, CancellationToken ct)
    {
        // The seed is written in the workspace's configured game language, and a single-language
        // format has to say so in its name - which is also what the exporter reads it from.
        var language = LocalisationFileNameLanguageResolver.Configured(
            langService, configProvider.Current.Localisation);

        if (format.SeedFileName(language.LanguageIdentifier) is not { } fileName) return null;

        var targetPath = fileHelper.FileSystem.Path.Combine(targetDir, fileName);
        return await exporter.WriteAsync(db, format, targetPath, ct) ? targetPath : null;
    }
}