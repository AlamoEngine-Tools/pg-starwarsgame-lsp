// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;

namespace PG.StarWarsGame.LSP.Core.Tests.Assets;

public sealed class AnimationClipFilesTest
{
    private static AssetNameTable Listing(params string[] paths)
    {
        return new AssetNameTable(MergedAssetFileIndex.Merge(paths, []));
    }

    [Fact]
    public void Types_AreTheGamesTable()
    {
        Assert.Equal(119, AnimationClipFiles.Types.Count);
        Assert.Equal(["IDLE", "SPACE_IDLE", "MOVE"], AnimationClipFiles.Types.Take(3));
        Assert.Contains("CONTAIMINATE_LOOP", AnimationClipFiles.Types);
    }

    [Theory]
    [InlineData("EI_TROOPER.ALo", "EI_TROOPER")]
    [InlineData("NI_GMale_Urban_A", "NI_GMale_Urban_A")]
    [InlineData(@"Units\NI_Sullustan.alo", "NI_Sullustan")]
    [InlineData("  ni.ewok.alo ", "ni.ewok")]
    public void BaseName_DropsTheFolderAndTheExtension(string named, string expected)
    {
        Assert.Equal(expected, AnimationClipFiles.BaseName(named));
    }

    [Theory]
    [InlineData("EI_TROOPER.ALO", "Data/Art/Models/")]
    [InlineData(@"Units\EI_TROOPER.ALO", "Data/Art/Models/Units/")]
    public void FolderOf_IsTheModelsFolder(string model, string expected)
    {
        Assert.Equal(expected, AnimationClipFiles.FolderOf(model));
    }

    // Each type from take 00 up to the first missing take; a type of no table entry is never loaded.
    [Fact]
    public void Loaded_IsEveryTakeUpToTheFirstGap_OfTheTablesTypes()
    {
        var names = Listing(
            "data/art/models/ri_infantry_idle_00.ala", "data/art/models/ri_infantry_idle_01.ala",
            "data/art/models/ri_infantry_idle_03.ala", "data/art/models/ri_infantry_die_00.ala",
            "data/art/models/ri_infantry_transition_00.ala", "data/art/models/ri_infantry_move_01.ala");

        var loaded = AnimationClipFiles.Loaded(names, "Data/Art/Models/", "RI_INFANTRY");

        Assert.Equal(
            [
                "Data/Art/Models/RI_INFANTRY_IDLE_00.ala", "Data/Art/Models/RI_INFANTRY_IDLE_01.ala",
                "Data/Art/Models/RI_INFANTRY_DIE_00.ala"
            ],
            loaded);
    }

    // The base is the override's, never a longer model's: NI_EWOK_B's clips are not NI_EWOK's.
    [Fact]
    public void Loaded_TakesNoClipOfALongerName()
    {
        var names = Listing("data/art/models/ni_ewok_b_idle_00.ala");

        Assert.Empty(AnimationClipFiles.Loaded(names, "Data/Art/Models/", "NI_EWOK"));
    }

    // A clip names no model: the game builds the name from a base, and the name is read back the same way.
    [Fact]
    public void TakesNamed_ReadsTheBaseTheTypeAndTheTake()
    {
        Assert.Equal([("Ri_infantry", "ATTACK", 1)], AnimationClipFiles.TakesNamed("Ri_infantry_attack_01.ala"));
        Assert.Equal([("NI_GMale_Urban_A", "FLINCHL", 0)],
            AnimationClipFiles.TakesNamed(@"Data\Art\Models\NI_GMale_Urban_A_FLINCHL_00.ALA"));
    }

    // SPACE_IDLE ends in IDLE: the name is a take of either base, and only the listing can say which.
    [Fact]
    public void TakesNamed_IsEveryBaseATypeLeaves_WhereOneTypeEndsAnother()
    {
        Assert.Equal([("ev_tie", "SPACE_IDLE", 0), ("ev_tie_space", "IDLE", 0)],
            AnimationClipFiles.TakesNamed("ev_tie_space_idle_00.ala").OrderBy(t => t.Base.Length));
    }

    [Theory]
    [InlineData("ri_infantry_transition_00.ala")] // a type the table does not hold
    [InlineData("ri_infantry_idle.ala")] // no take
    [InlineData("ri_infantry_idle_0.ala")] // a take in one digit
    [InlineData("idle_00.ala")] // no base
    public void TakesNamed_IsNothing_ForANameTheGameNeverBuilds(string fileName)
    {
        Assert.Empty(AnimationClipFiles.TakesNamed(fileName));
    }

    [Theory]
    [InlineData("Land_Model_Anim_Override_Name", "Land_Model_Name")]
    [InlineData("space_model_anim_override_name", "Space_Model_Name")]
    [InlineData("Land_Model_Name", null)]
    public void AnOverrideTag_BelongsToItsModelTag(string tag, string? model)
    {
        Assert.Equal(model, AnimationOverrideTags.ModelTagOf(tag));
        Assert.Equal(model is not null, AnimationOverrideTags.IsOverride(tag));
    }
}