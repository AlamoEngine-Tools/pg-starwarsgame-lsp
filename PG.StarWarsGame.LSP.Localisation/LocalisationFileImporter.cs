// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Xml.Linq;
using PG.StarWarsGame.Files.DAT.Services;
using PG.StarWarsGame.Localisation.Data;
using PG.StarWarsGame.Localisation.IO.Csv;
using PG.StarWarsGame.Localisation.IO.Dat;
using PG.StarWarsGame.Localisation.IO.Properties;
using PG.StarWarsGame.Localisation.IO.Xml;
using PG.StarWarsGame.Localisation.Languages;
using PG.StarWarsGame.Localisation.Services;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Localisation;

/// <summary>Reads a localisation file of any format into a translation database.</summary>
public interface ILocalisationFileImporter
{
    /// <summary>
    ///     Reads the file at <paramref name="path" /> into <paramref name="db" />. A single-language file
    ///     is read as <see cref="LanguageOf" /> gives it.
    /// </summary>
    /// <exception cref="Exception">The file could not be read or parsed.</exception>
    Task ImportAsync(string path, LocalisationFormat format, ITranslationDatabase db, CancellationToken ct);

    /// <summary>
    ///     The language a single-language file holds: the one its name gives, or the workspace's
    ///     configured game language for a name that gives none.
    /// </summary>
    IAlamoLanguageDefinition LanguageOf(string path);
}

public sealed class LocalisationFileImporter(
    ICsvTranslationImporter csvImporter,
    IXmlTranslationImporter xmlImporter,
    IPropertiesTranslationImporter nlsImporter,
    IDatTranslationImporter datImporter,
    IDatService datFileService,
    ILanguageService langService,
    IFileHelper fileHelper,
    ILspConfigurationProvider configProvider) : ILocalisationFileImporter
{
    public async Task ImportAsync(
        string path, LocalisationFormat format, ITranslationDatabase db, CancellationToken ct)
    {
        // DAT is binary: the DAT services load it from a path, never from text.
        if (format == LocalisationFormat.Dat)
        {
            using var datFile = datFileService.LoadFile(path);
            datImporter.Import(datFile.Content, LanguageOf(path), db);
            return;
        }

        var content = await fileHelper.FileSystem.File.ReadAllTextAsync(path, ct);
        if (format == LocalisationFormat.Xml)
        {
            xmlImporter.Import(XDocument.Parse(content), db);
            return;
        }

        using var reader = new StringReader(content);
        if (format == LocalisationFormat.Nls)
            nlsImporter.Import(reader, LanguageOf(path), db);
        else
            csvImporter.Import(reader, db);
    }

    public IAlamoLanguageDefinition LanguageOf(string path)
    {
        return LocalisationFileNameLanguageResolver.Resolve(
            path, langService,
            LocalisationFileNameLanguageResolver.Configured(langService, configProvider.Current.Localisation),
            out _);
    }
}