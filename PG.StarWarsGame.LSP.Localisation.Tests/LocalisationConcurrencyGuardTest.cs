// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;

namespace PG.StarWarsGame.LSP.Localisation.Tests;

/// <summary>
///     A localisation write is held to the text the editor last read. A write that names no such text
///     is a fault of the tool: the editor always sends one.
/// </summary>
public sealed class LocalisationConcurrencyGuardTest
{
    private const string Text = "key,ENGLISH\nTEXT_A,Alpha\n";

    [Fact]
    public void AWriteAgainstTheTextAsItStands_Passes()
    {
        var log = new RecordingLogger<LocalisationConcurrencyGuardTest>();

        var refusal = LocalisationConcurrencyGuard.Check(
            Text, LocalisationContentHash.Compute(Text), TestCatalogues.English, log);

        Assert.Null(refusal);
        Assert.Empty(log.Lines);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("  ")]
    public void AWriteThatNamesNoText_AnswersTheOneTextAndLogsWhy(string? hash)
    {
        var log = new RecordingLogger<LocalisationConcurrencyGuardTest>();

        var refusal = LocalisationConcurrencyGuard.Check(Text, hash, TestCatalogues.English, log);

        Assert.Equal("The change could not be applied. Reload the file and try again.", refusal?.Error);
        var line = Assert.Single(log.Lines);
        Assert.Equal(LogLevel.Warning, line.Level);
        Assert.Contains("content hash", line.Message);
    }

    /// <summary>A file that moved since it was read is the author's to act on, and nothing is logged for it.</summary>
    [Fact]
    public void AWriteAgainstAnOlderText_KeepsItsOwnTextAndLogsNothing()
    {
        var log = new RecordingLogger<LocalisationConcurrencyGuardTest>();

        var refusal = LocalisationConcurrencyGuard.Check(
            Text, LocalisationContentHash.Compute("key,ENGLISH\n"), TestCatalogues.English, log);

        Assert.NotNull(refusal);
        Assert.NotEqual("The change could not be applied. Reload the file and try again.", refusal.Error);
        Assert.Empty(log.Lines);
    }
}
