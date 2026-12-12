// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.Preview;

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     The animation set a preview scene plays, against the vanilla foc/ workspace (#164): the Rebel
///     pilot, whose model has no clips of its own and plays the infantry's through its land override.
/// </summary>
/// <remarks>
///     Measured when the request was built: foc lists 447 sets, each a model with at least one clip.
///     Every shipped object that writes an animation override writes the land one and names its land
///     model first, so taking each override with its own model changes no shipped scene - 27 objects in
///     foc and 20 in eaw, counted over each object's own block.
/// </remarks>
[Trait("Category", "E2E")]
public sealed class PreviewAnimationSetSmokeTest(LspServerFixture fixture) : IClassFixture<LspServerFixture>
{
    private const string Pilot = "Rebel_Pilot";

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

    [Fact]
    public async Task ThePilot_PlaysTheInfantrysSet_ThroughItsLandOverrideAsync()
    {
        await ReadyAsync();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(60));

        var scene = (await fixture.Client.SendRequest(new GetPreviewSceneParams { ObjectId = Pilot }, cts.Token))
            .Scene;

        var sets = scene.AnimationSets;
        Assert.NotNull(sets);
        Assert.False(sets.Chosen);
        Assert.Equal("RI_INFANTRY.ALO", sets.Current, true);
        Assert.Equal("RI_PILOT.ALO", sets.Own.Model, true);
        Assert.Equal(0, sets.Own.Clips);
        Assert.Equal("Land_Model_Anim_Override_Name", sets.Override?.Tag);
        Assert.Equal(scene.Animations.Count, sets.Override?.Clips);
        Assert.NotEmpty(scene.Animations);
        Assert.All(scene.Animations,
            clip => Assert.StartsWith("ri_infantry_", clip, StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task ASetTheRequestNames_ReplacesThePilotsClips_AndIsListedWithTheSameCountAsync()
    {
        await ReadyAsync();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(60));

        var listed = (await fixture.Client.SendRequest(new GetAnimationSetsParams(), cts.Token)).Sets;
        var trooper = Assert.Single(listed,
            set => set.Model.Equals("ei_trooper.alo", StringComparison.OrdinalIgnoreCase));
        // The pilot's own model has no clips, so it is no set to pick.
        Assert.DoesNotContain(listed, set => set.Model.Equals("ri_pilot.alo", StringComparison.OrdinalIgnoreCase));

        var scene = (await fixture.Client.SendRequest(
            new GetPreviewSceneParams { ObjectId = Pilot, AnimationSet = trooper.Model }, cts.Token)).Scene;

        Assert.True(scene.AnimationSets?.Chosen);
        Assert.Equal(trooper.Model, scene.AnimationSets?.Current);
        Assert.Equal(trooper.Model, scene.AnimationSource);
        Assert.Equal(trooper.Clips, scene.Animations.Count);
        Assert.All(scene.Animations,
            clip => Assert.StartsWith("ei_trooper_", clip, StringComparison.OrdinalIgnoreCase));
        // What the game plays is still told beside it.
        Assert.Equal("RI_INFANTRY.ALO", scene.AnimationSets?.Override?.Model, true);
    }
}