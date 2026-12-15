// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Localisation.Tests;

public sealed class LocalisationFormatTest
{
    [Theory]
    [InlineData("csv", ".csv")]
    [InlineData("xml", ".xml")]
    [InlineData("nls", ".properties")]
    [InlineData("dat", ".dat")]
    public void FromId_KnowsEveryFormatAProjectCanDeclare(string id, string extension)
    {
        Assert.Equal(extension, LocalisationFormat.FromId(id)?.Extension);
    }

    // ModProjectLoader upper-cases the declared type, so this is the shape it is actually asked
    // about - a case-sensitive lookup here silently answered "unknown" for every real project.
    [Theory]
    [InlineData("DAT", ".dat")]
    [InlineData("CSV", ".csv")]
    [InlineData("Xml", ".xml")]
    public void FromId_IsCaseInsensitive(string id, string extension)
    {
        Assert.Equal(extension, LocalisationFormat.FromId(id)?.Extension);
    }

    [Theory]
    [InlineData("yaml")]
    [InlineData("properties")]
    [InlineData("")]
    [InlineData(null)]
    public void FromId_ANameOfNoFormat_IsNull(string? id)
    {
        Assert.Null(LocalisationFormat.FromId(id));
    }

    [Theory]
    [InlineData(".CSV", "csv")]
    [InlineData(".properties", "nls")]
    [InlineData(".Dat", "dat")]
    public void FromExtension_IsTheFormatOfTheFile(string extension, string id)
    {
        Assert.Equal(id, LocalisationFormat.FromExtension(extension)?.Id);
    }

    [Theory]
    [InlineData(".txt")]
    [InlineData("csv")]
    [InlineData(null)]
    public void FromExtension_AnExtensionOfNoFormat_IsNull(string? extension)
    {
        Assert.Null(LocalisationFormat.FromExtension(extension));
    }

    // DAT is known, so a project declared as DAT recognises its own files, and it is no text format:
    // identifying a file's format and writing one are different questions, and conflating them left a
    // DAT project's .pgproj pointing at DAT after a conversion.
    [Fact]
    public void Dat_IsKnownButNoTextFormat()
    {
        Assert.Same(LocalisationFormat.Dat, LocalisationFormat.FromId("dat"));
        Assert.False(LocalisationFormat.Dat.IsText);
        Assert.Null(LocalisationFormat.Dat.SeedFileName("ENGLISH"));
    }

    [Fact]
    public void CarriesLanguageInFileName_IsTheSingleLanguageFormats()
    {
        Assert.Equal([LocalisationFormat.Nls, LocalisationFormat.Dat],
            LocalisationFormat.All.Where(format => format.CarriesLanguageInFileName));
    }

    // ── seed file names ──────────────────────────────────────────────────────

    /// <summary>
    ///     The engine's own files are lowercase - <c>mastertextfile_english.dat</c>,
    ///     <c>creditstext_english.dat</c> - and the game reads names case-insensitively. We wrote
    ///     PascalCase into the same folders, so a stock text directory ended up holding
    ///     <c>MasterTextFile.csv</c> next to <c>mastertextfile_english.dat</c>.
    /// </summary>
    [Theory]
    [InlineData("csv", "mastertextfile.csv")]
    [InlineData("xml", "mastertextfile.xml")]
    public void SeedFileName_MultiLanguageFormat_IsLowercaseAndCarriesNoLanguage(string id, string expected)
    {
        Assert.Equal(expected, LocalisationFormat.FromId(id)!.SeedFileName());
    }

    /// <summary>
    ///     A single-language format names its language in the file name, so a seed cannot be written
    ///     without one - that is what left <c>MasterTextFile.properties</c> holding a language nothing
    ///     could identify.
    /// </summary>
    [Theory]
    [InlineData("ENGLISH", "mastertextfile_english.properties")]
    [InlineData("GERMAN", "mastertextfile_german.properties")]
    public void SeedFileName_SingleLanguageFormat_CarriesTheLanguageLowercased(string language, string expected)
    {
        Assert.Equal(expected, LocalisationFormat.Nls.SeedFileName(language));
    }

    [Fact]
    public void SeedFileName_SingleLanguageFormatWithNoLanguage_IsNull()
    {
        Assert.Null(LocalisationFormat.Nls.SeedFileName());
    }
}