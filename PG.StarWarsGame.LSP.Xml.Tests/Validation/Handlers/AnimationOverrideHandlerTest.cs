// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Testing;
using PG.StarWarsGame.LSP.Xml.Validation;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

/// <summary>
///     An object's animation override, against what the game loads for it.
/// </summary>
/// <remarks>
///     Measured in the game (FoC x64, 2024 release): the override's base name finds
///     <c>&lt;base&gt;_&lt;TYPE&gt;_&lt;NN&gt;.ALA</c> in the folder of the object's own model, for the 119 types
///     of the game's table; its own <c>.alo</c> is never loaded. A clip drives the model's bones by position -
///     track i moves bone i + 1 - and its bone names are never compared.
/// </remarks>
public sealed class AnimationOverrideHandlerTest
{
    private const string LandOverride = "Land_Model_Anim_Override_Name";

    private static readonly AnimationOverrideHandler Sut = new();

    private static readonly string[] PilotBones = ["Root", "Pelvis", "Spine", "Head"];

    private static readonly string[] InfantryClips =
        ["data/art/models/ri_infantry_idle_00.ala", "data/art/models/ri_infantry_move_00.ala"];

    private sealed class Tracks(Dictionary<string, string[]> byPath) : IAnimationTrackIndex
    {
        private readonly Dictionary<string, string[]> _byPath = new(byPath, StringComparer.OrdinalIgnoreCase);

        public IReadOnlyList<string>? TrackNamesOf(string gameRelativePath)
        {
            return _byPath.GetValueOrDefault(gameRelativePath);
        }
    }

    private static AnimationOverrideFact Fact(string tag = LandOverride)
    {
        return new AnimationOverrideFact("file:///xml/Units.xml", 3, 30, 11, "Rebel_Pilot", tag);
    }

    private static DiagnosticsContext Ctx(string[] files, IAnimationTrackIndex? tracks,
        params (string Tag, string Value)[] tags)
    {
        var bones = ImmutableDictionary.CreateBuilder<string, ImmutableArray<string>>(StringComparer.OrdinalIgnoreCase);
        bones["ri_pilot.alo"] = [.. PilotBones];

        var index = GameIndex.Empty with
        {
            ModelBones = bones.ToImmutable(),
            AssetFiles = new MergedAssetFileIndex(files)
        };

        return XmlHandlerTestFixtures.EmptyCtx with
        {
            Index = index, Assets = new ListedAssets(index), Objects = new FakeObjects("Rebel_Pilot", tags),
            AnimationTracks = tracks
        };
    }

    private static Tracks Fitting()
    {
        return new Tracks(new Dictionary<string, string[]>
        {
            ["Data/Art/Models/RI_INFANTRY_IDLE_00.ala"] = ["Pelvis", "Spine", "Head"],
            ["Data/Art/Models/RI_INFANTRY_MOVE_00.ala"] = ["Pelvis", "Spine", "Head"]
        });
    }

    private static (string, string)[] PilotWith(string overrideName)
    {
        return [("Land_Model_Name", "RI_PILOT.ALO"), (LandOverride, overrideName)];
    }

    [Fact]
    public void AnOverrideWithItsModelAndFittingClips_IsFine()
    {
        var ctx = Ctx(["data/art/models/ri_pilot.alo", "data/art/models/ri_infantry.alo", .. InfantryClips],
            Fitting(), PilotWith("RI_INFANTRY.ALO"));

        Assert.Empty(Sut.Handle(Fact(), ctx));
    }

    [Fact]
    public void ClipsWithoutTheModel_IsAWarning()
    {
        var ctx = Ctx(["data/art/models/ri_pilot.alo", .. InfantryClips], Fitting(), PilotWith("RI_INFANTRY.ALO"));

        var d = Assert.Single(Sut.Handle(Fact(), ctx).ToList());
        Assert.Equal(DiagnosticIds.AnimationOverrideModelMissing, d.Id);
        Assert.Equal(DiagnosticLevel.Warning, d.Severity);
        Assert.Contains("'RI_INFANTRY.ALO'", d.Message);
    }

    [Fact]
    public void TheModelWithoutClips_IsAnError()
    {
        var ctx = Ctx(["data/art/models/ri_pilot.alo", "data/art/models/ri_infantry.alo"], Fitting(),
            PilotWith("RI_INFANTRY.ALO"));

        var d = Assert.Single(Sut.Handle(Fact(), ctx).ToList());
        Assert.Equal(DiagnosticIds.AnimationOverrideNoClips, d.Id);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
        Assert.Contains("RI_INFANTRY_<type>_00.ala", d.Message);
        Assert.Contains("'Rebel_Pilot'", d.Message);
    }

    [Fact]
    public void NeitherTheModelNorAClip_IsOneError()
    {
        var ctx = Ctx(["data/art/models/ri_pilot.alo"], Fitting(), PilotWith("RI_GONE"));

        var d = Assert.Single(Sut.Handle(Fact(), ctx).ToList());
        Assert.Equal(DiagnosticIds.AnimationOverrideNothing, d.Id);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
    }

    // The game opens <base>_<TYPE>_<NN>.ALA only: NI_EWOK_B's clips are not NI_EWOK's, and a type outside
    // the table is never loaded.
    [Fact]
    public void ClipsOfALongerNameOrAnotherType_AreNoClips()
    {
        var ctx = Ctx(
        [
            "data/art/models/ri_pilot.alo", "data/art/models/ni_ewok.alo",
            "data/art/models/ni_ewok_b_idle_00.ala", "data/art/models/ni_ewok_transition_00.ala"
        ], Fitting(), PilotWith("NI_EWOK"));

        Assert.Equal(DiagnosticIds.AnimationOverrideNoClips, Assert.Single(Sut.Handle(Fact(), ctx).ToList()).Id);
    }

    [Fact]
    public void AClipNamingAnotherBoneAtAPosition_IsAWarning_NamingTheClip()
    {
        var tracks = new Tracks(new Dictionary<string, string[]>
        {
            ["Data/Art/Models/RI_INFANTRY_IDLE_00.ala"] = ["Pelvis", "Spine", "Head"],
            ["Data/Art/Models/RI_INFANTRY_MOVE_00.ala"] = ["Pelvis", "Neck", "Head"]
        });
        var ctx = Ctx(["data/art/models/ri_pilot.alo", "data/art/models/ri_infantry.alo", .. InfantryClips],
            tracks, PilotWith("RI_INFANTRY.ALO"));

        var d = Assert.Single(Sut.Handle(Fact(), ctx).ToList());
        Assert.Equal(DiagnosticIds.AnimationOverrideSkeletonMismatch, d.Id);
        Assert.Equal(DiagnosticLevel.Warning, d.Severity);
        Assert.Contains("RI_INFANTRY_MOVE_00.ala", d.Message);
        Assert.Contains("'Neck'", d.Message);
        Assert.Contains("'Spine'", d.Message);
        Assert.StartsWith("1 of 2", d.Message);
    }

    // Track i moves bone i + 1, unchecked: a model with more bones than the clip moves is read past the clip.
    [Fact]
    public void AModelWithMoreBonesThanTheClipMoves_IsAWarning()
    {
        var tracks = new Tracks(new Dictionary<string, string[]>
        {
            ["Data/Art/Models/RI_INFANTRY_IDLE_00.ala"] = ["Pelvis", "Spine"],
            ["Data/Art/Models/RI_INFANTRY_MOVE_00.ala"] = ["Pelvis", "Spine", "Head"]
        });
        var ctx = Ctx(["data/art/models/ri_pilot.alo", "data/art/models/ri_infantry.alo", .. InfantryClips],
            tracks, PilotWith("RI_INFANTRY.ALO"));

        var d = Assert.Single(Sut.Handle(Fact(), ctx).ToList());
        Assert.Equal(DiagnosticIds.AnimationOverrideSkeletonMismatch, d.Id);
        Assert.Contains("RI_INFANTRY_IDLE_00.ala", d.Message);
    }

    // Tracks past the model's last bone are never read.
    [Fact]
    public void AClipMovingMoreBonesThanTheModelHas_IsFine()
    {
        var tracks = new Tracks(new Dictionary<string, string[]>
        {
            ["Data/Art/Models/RI_INFANTRY_IDLE_00.ala"] = ["Pelvis", "Spine", "Head", "Hat"],
            ["Data/Art/Models/RI_INFANTRY_MOVE_00.ala"] = ["Pelvis", "Spine", "Head"]
        });
        var ctx = Ctx(["data/art/models/ri_pilot.alo", "data/art/models/ri_infantry.alo", .. InfantryClips],
            tracks, PilotWith("RI_INFANTRY.ALO"));

        Assert.Empty(Sut.Handle(Fact(), ctx));
    }

    [Fact]
    public void WithoutAClipReader_OnlyThePresenceIsChecked()
    {
        var ctx = Ctx(["data/art/models/ri_pilot.alo", .. InfantryClips], null, PilotWith("RI_INFANTRY.ALO"));

        Assert.Equal(DiagnosticIds.AnimationOverrideModelMissing,
            Assert.Single(Sut.Handle(Fact(), ctx).ToList()).Id);
    }

    // The override animates the model of its own pair; with no model there is nothing to animate.
    [Fact]
    public void AnOverrideWithoutItsModelTag_IsNotJudged()
    {
        var ctx = Ctx(["data/art/models/ri_infantry.alo"], Fitting(),
            ("Space_Model_Name", "RI_PILOT.ALO"), (LandOverride, "RI_GONE"));

        Assert.Empty(Sut.Handle(Fact(), ctx));
    }

    [Fact]
    public void ASpaceOverride_AnimatesTheSpaceModel()
    {
        var ctx = Ctx(["data/art/models/ri_pilot.alo"], Fitting(),
            ("Space_Model_Name", "RI_PILOT.ALO"), ("Space_Model_Anim_Override_Name", "RI_GONE"));

        Assert.Equal(DiagnosticIds.AnimationOverrideNothing,
            Assert.Single(Sut.Handle(Fact("Space_Model_Anim_Override_Name"), ctx).ToList()).Id);
    }

    [Fact]
    public void NoObjectSource_StaysQuiet()
    {
        Assert.Empty(Sut.Handle(Fact(), XmlHandlerTestFixtures.EmptyCtx));
    }

    private sealed class FakeObjects(string id, (string Tag, string Value)[] tags) : IEffectiveObjectSource
    {
        public EffectiveObject Resolve(string objectId, string typeName)
        {
            return Resolve(objectId);
        }

        public EffectiveObject Resolve(string objectId)
        {
            if (!string.Equals(id, objectId, StringComparison.OrdinalIgnoreCase))
                return new EffectiveObject(objectId, null, false, false, null,
                    ImmutableArray<string>.Empty, ImmutableArray<EffectiveTag>.Empty);

            return new EffectiveObject(id, "GameObjectType", true, false, null, [id],
                [.. tags.Select(t => new EffectiveTag(t.Tag, t.Value, t.Value, VariantProvenance.Own, id, null))]);
        }
    }
}
