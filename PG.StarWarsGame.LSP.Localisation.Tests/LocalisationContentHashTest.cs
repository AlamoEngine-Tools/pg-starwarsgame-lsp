// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Localisation.Tests;

/// <summary>
///     The hash a localisation page holds for each file and every save is checked against: the same value
///     for the same text, written the same way, whatever computes it.
/// </summary>
public sealed class LocalisationContentHashTest
{
    [Fact]
    public void Compute_IsFnv1aOverTheUtf16Units_InSixteenHexDigits()
    {
        Assert.Equal("2923788664fa3bbd", LocalisationContentHash.Compute("MasterTextFile_English"));
    }

    [Fact]
    public void Compute_OfNoText_IsTheOffsetBasis()
    {
        Assert.Equal("cbf29ce484222325", LocalisationContentHash.Compute(""));
    }
}