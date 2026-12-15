// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Localisation;

/// <summary>
///     A localisation file format: the id a <c>.pgproj</c> and the client name it by, and the extension
///     its files are stored with. The one list of formats; a name not on it is no format.
/// </summary>
public sealed class LocalisationFormat
{
    public static readonly LocalisationFormat Csv = new("csv", ".csv", true, false);
    public static readonly LocalisationFormat Xml = new("xml", ".xml", true, false);
    public static readonly LocalisationFormat Nls = new("nls", ".properties", true, true);

    /// <summary>The format the game loads: binary, one file per language, built by the DAT export.</summary>
    public static readonly LocalisationFormat Dat = new("dat", ".dat", false, true);

    private LocalisationFormat(string id, string extension, bool isText, bool carriesLanguageInFileName)
    {
        Id = id;
        Extension = extension;
        IsText = isText;
        CarriesLanguageInFileName = carriesLanguageInFileName;
    }

    public static IReadOnlyList<LocalisationFormat> All { get; } = [Csv, Xml, Nls, Dat];

    /// <summary>The name a <c>.pgproj</c> and the client give the format, lower case.</summary>
    public string Id { get; }

    /// <summary>The extension its files are stored with, with the leading dot, lower case.</summary>
    public string Extension { get; }

    /// <summary>
    ///     Whether the format is text, which a conversion, an import and a new project can write. DAT is
    ///     not: it is read, and written only by the DAT export.
    /// </summary>
    public bool IsText { get; }

    /// <summary>
    ///     Whether a file holds one language and names it in its file name and nowhere else. See
    ///     <see cref="LocalisationFileNameLanguageResolver" />.
    /// </summary>
    public bool CarriesLanguageInFileName { get; }

    /// <summary>The format with this id, in any case, or null for a name that is no format.</summary>
    public static LocalisationFormat? FromId(string? id)
    {
        return All.FirstOrDefault(format => string.Equals(format.Id, id, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>The format files with this extension are in, or null for an extension of no format.</summary>
    public static LocalisationFormat? FromExtension(string? extension)
    {
        return All.FirstOrDefault(format =>
            string.Equals(format.Extension, extension, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>
    ///     The conventional file name for a brand-new localisation file. Null for DAT, which is built
    ///     rather than created, and null for a single-language format asked for without a language,
    ///     since such a file cannot be named without one.
    /// </summary>
    /// <remarks>
    ///     Written lowercase to match the engine, whose own files are <c>mastertextfile_english.dat</c>
    ///     and <c>creditstext_english.dat</c>. The game reads names case-insensitively, so this is a
    ///     convention rather than a requirement - but writing PascalCase into a directory of lowercase
    ///     files made a stock text folder look like two different projects.
    /// </remarks>
    public string? SeedFileName(string? language = null)
    {
        if (!IsText) return null;
        if (!CarriesLanguageInFileName) return $"mastertextfile{Extension}";

        return string.IsNullOrWhiteSpace(language)
            ? null
            : $"mastertextfile_{language.ToLowerInvariant()}{Extension}";
    }

    public override string ToString()
    {
        return Id;
    }
}