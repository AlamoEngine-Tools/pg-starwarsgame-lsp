// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;

namespace PG.StarWarsGame.LSP.Core.Tests.Assets;

public sealed class GameModelNameTest
{
    // Measured in the game (FoC x64, 2024 release): the name as written, then its stem - after the last
    // separator, up to the first dot - with .alo appended.
    [Theory]
    [InlineData("NI_EWOK", "NI_EWOK|NI_EWOK.alo")]
    [InlineData("p_explosion_small00_dud", "p_explosion_small00_dud|p_explosion_small00_dud.alo")]
    [InlineData("hull.obj", "hull.obj|hull.alo")]
    [InlineData("hull.b.alo", "hull.b.alo|hull.alo")]
    [InlineData(@"Units\hull", @"Units\hull|hull.alo")]
    [InlineData("Units/hull", "Units/hull|hull.alo")]
    [InlineData("hull.alo", "hull.alo")]
    [InlineData("HULL.ALO", "HULL.ALO")]
    public void Candidates_AreTheNameAsWrittenThenTheAloOfItsStem(string named, string expected)
    {
        Assert.Equal(expected, string.Join("|", GameModelName.Candidates(named)));
    }

    [Theory]
    [InlineData("EV_Tie.alo", "Data/Art/Models/EV_Tie.alo")]
    [InlineData(@"Units\EV_Tie.alo", "Data/Art/Models/EV_Tie.alo")]
    [InlineData("file:///c:/mod/Data/Art/Models/EV_Tie.alo", "Data/Art/Models/EV_Tie.alo")]
    [InlineData("  EV_Tie  ", "Data/Art/Models/EV_Tie")]
    public void PathOf_IsTheFileNameUnderTheModelDirectory(string named, string expected)
    {
        Assert.Equal(expected, GameModelName.PathOf(named));
    }
}
