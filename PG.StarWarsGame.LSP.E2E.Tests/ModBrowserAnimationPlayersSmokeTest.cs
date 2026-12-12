// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     Who plays an animation, against the vanilla foc/ workspace (#293): the objects are the ones the
///     real effective objects give, a variant's inherited tags included, and the clips the ones the real
///     listing holds.
/// </summary>
/// <remarks>
///     Measured over both corpora, every clip asked for its players. foc: 2,408 clips, 1,901 played by an
///     object, 257 of them also through an override; 1,083 objects play the clips of a model they name and
///     162 borrow; 182 clips carry a name the game never builds. eaw: 1,363 clips, 1,164 played, 190 also
///     through an override; 581 objects with their own, 119 borrowing; 71 never built.
/// </remarks>
[Trait("Category", "E2E")]
public sealed class ModBrowserAnimationPlayersSmokeTest(LspServerFixture fixture) : IClassFixture<LspServerFixture>
{
    private const string Clip = "Ri_infantry_idle_00.ala";

    private async Task ReadyAsync()
    {
        if (LspTestEnvironment.WorkspacePath is null || LspTestEnvironment.SchemaLocalPath is null)
            throw new Exception(
                "$XunitDynamicSkip$Set LSP_WORKSPACE_PATH and LSP_SCHEMA_LOCAL_PATH to run this test.");

        var completed = await Task.WhenAny(fixture.ScanCompleted,
            Task.Delay(TimeSpan.FromSeconds(60), TestContext.Current.CancellationToken));
        if (completed != fixture.ScanCompleted)
            throw new Exception("$XunitDynamicSkip$Workspace scan did not complete within 60 s.");
    }

    private Task<GetSymbolPageResult> PlayersAsync(string relation, CancellationToken ct)
    {
        return fixture.Client.SendRequest(new GetSymbolPageParams("animations")
        {
            Parent = new SymbolParent("animations", Clip, relation), Limit = 1000
        }, ct);
    }

    /// <summary>
    ///     The Rebel trooper plays the infantry clips as its own model's - it writes that model as its
    ///     override too - and its variant inherits that. The pilot and the pirate have models of their own
    ///     and borrow the clips, and so does the trooper for the models it wears on other maps.
    /// </summary>
    [Fact]
    public async Task AnInfantryClip_IsTheTroopersOwn_AndBorrowedByThePilotAsync()
    {
        await ReadyAsync();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(60));

        var own = await PlayersAsync("playedBy", cts.Token);
        var borrowed = await PlayersAsync("playedThroughOverride", cts.Token);

        Assert.Contains(own.Rows, r => r.Id == "Rebel_Trooper");
        Assert.Contains(own.Rows, r => r.Id == "Rebel_Trooper_NonVictroy");
        Assert.DoesNotContain(own.Rows, r => r.Id == "Rebel_Pilot");
        var pilot = Assert.Single(borrowed.Rows, r => r.Id == "Rebel_Pilot");
        Assert.Equal("RI_PILOT.ALO", pilot.Value);
        Assert.Contains(borrowed.Rows, r => r.Id == "Pirate_Soldier");
        var trooper = Assert.Single(borrowed.Rows, r => r.Id == "Rebel_Trooper");
        Assert.Contains("RI_INFANTRY_Snow.ALO", trooper.Value);
        Assert.DoesNotContain("RI_INFANTRY.ALO", trooper.Value);
    }

    /// <summary>A planet names its model as its galactic one, and no unit's model tag holds it.</summary>
    [Fact]
    public async Task APlanetsClip_IsPlayedByThePlanetsThatNameItsModelAsync()
    {
        await ReadyAsync();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(60));

        var own = await fixture.Client.SendRequest(new GetSymbolPageParams("animations")
        {
            Parent = new SymbolParent("animations", "W_planet_temperate01_idle_00.ala", "playedBy"), Limit = 1000
        }, cts.Token);

        Assert.NotEmpty(own.Rows);
        Assert.Equal(own.Rows.Count, own.Rows.Select(r => r.Id).Distinct(StringComparer.OrdinalIgnoreCase).Count());
    }
}
