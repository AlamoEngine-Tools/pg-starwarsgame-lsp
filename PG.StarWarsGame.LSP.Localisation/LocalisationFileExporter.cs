// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.Localisation.Data;
using PG.StarWarsGame.Localisation.IO.Csv;
using PG.StarWarsGame.Localisation.IO.Properties;
using PG.StarWarsGame.Localisation.IO.Xml;
using PG.StarWarsGame.Localisation.Services;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Localisation;

/// <summary>
///     Writes a translation database to an exact path in a text format.
/// </summary>
/// <remarks>
///     The path is the caller's: a conversion keeps the name it started with - a credits file renamed to
///     <c>mastertextfile</c> would stop being recognised as credits, since detection is by file name -
///     and <see cref="ILocalisationSeedFileWriter" /> names a new file before writing it through here. An
///     ordered database is accepted, because credits repeat their keys and
///     <see cref="IKeyedTranslationDatabase" /> cannot hold them.
/// </remarks>
public interface ILocalisationFileExporter
{
    /// <summary>
    ///     Writes <paramref name="db" /> to <paramref name="targetPath" />. Returns false for a format
    ///     that is no text format. Does not check for an existing file - the caller owns that policy.
    /// </summary>
    Task<bool> WriteAsync(ITranslationDatabase db, LocalisationFormat format, string targetPath, CancellationToken ct);
}

public sealed class LocalisationFileExporter(
    ICsvTranslationExporter csvExporter,
    IXmlTranslationExporter xmlExporter,
    IPropertiesTranslationExporter nlsExporter,
    ILanguageService langService,
    IFileHelper fileHelper,
    ILspConfigurationProvider configProvider) : ILocalisationFileExporter
{
    public async Task<bool> WriteAsync(
        ITranslationDatabase db, LocalisationFormat format, string targetPath, CancellationToken ct)
    {
        string content;
        if (format == LocalisationFormat.Csv)
        {
            content = csvExporter.Export(db);
        }
        else if (format == LocalisationFormat.Xml)
        {
            content = xmlExporter.Export(db, omitNamespace: true).ToString();
        }
        else if (format == LocalisationFormat.Nls)
        {
            // NLS holds one language, so which one it writes is decided by the name it is being
            // written to - the same rule that decides which language it reads back as. Falls back to
            // the workspace's configured game language for a target that does not name one.
            var language = LocalisationFileNameLanguageResolver.Resolve(
                targetPath, langService,
                LocalisationFileNameLanguageResolver.Configured(langService, configProvider.Current.Localisation),
                out _);
            content = nlsExporter.Export(db, language);
        }
        else
        {
            return false;
        }

        var fs = fileHelper.FileSystem;
        var directory = fs.Path.GetDirectoryName(targetPath);
        if (!string.IsNullOrEmpty(directory)) fs.Directory.CreateDirectory(directory);
        await fs.File.WriteAllTextAsync(targetPath, content, ct);
        return true;
    }
}