// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Globalization;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Core.Assets;

/// <summary>
///     Which animation files the game loads for a model, by name.
/// </summary>
/// <remarks>
///     <para>
///         Measured in the game (FoC x64, 2024 release). Once a model is loaded, the loader takes the folder of
///         the model's path and a base name - the model's own file name, or the file name of the object's
///         animation override when it writes one, its folder and extension dropped - and opens
///         <c>&lt;folder&gt;\&lt;base&gt;_&lt;TYPE&gt;_&lt;NN&gt;.ALA</c> for each of the 119 animation types
///         in <see cref="Types" />, with <c>NN</c> counting from <c>00</c> in two digits and stopping at the
///         first take that does not load. No other file is tried, so a clip of another type name - the
///         shipped data holds 224 such as <c>_TRANSITION_</c> and <c>_FLY_</c> - is never loaded this way.
///     </para>
///     <para>
///         With an override set, the model's own clips are not tried at all: an override that names no clip
///         leaves the object with none.
///     </para>
/// </remarks>
public static class AnimationClipFiles
{
    /// <summary>
    ///     The animation type names in file names, in the order the game tries them. Measured: a static
    ///     table filled at start-up, spelt as the game spells it - <c>CONTAIMINATE_LOOP</c> included.
    /// </summary>
    public static IReadOnlyList<string> Types { get; } =
    [
        "IDLE", "SPACE_IDLE", "MOVE", "TURNL", "TURNR", "ATTACK",
        "ATTACKIDLE", "DIE", "ROTATE", "SPECIAL_A", "SPECIAL_B", "SPECIAL_C",
        "TURNL_BEGIN", "TURNL_END", "TURNR_BEGIN", "TURNR_END", "MOVESTART", "MOVE_ENDONE",
        "MOVE_ENDTWO", "MOVE_ENDTHREE", "MOVE_ENDFOUR", "TURNL_HALF", "TURNL_QUARTER", "TURNR_HALF",
        "TURNR_QUARTER", "DEPLOY", "UNDEPLOY", "CINEMATIC", "BLOCK_BLASTER", "REDIRECT_BLASTER",
        "IDLE_BLOCKBLASTER", "FW_ATTACK", "FW_DIE", "FTK_ATTACK", "FTK_HOLD", "FTK_RELEASE",
        "FTK_DIE", "FB_ATTACK", "FB_HOLD", "FB_RELEASE", "FL_ATTACK", "FL_DIE",
        "FORCE_RUN", "LAND", "TAKEOFF", "FLAME_ATTACK", "DEMOLITION", "BOMBTOSS",
        "JUMP", "FLYIDLE", "FLYLAND", "FLYLANDIDLE", "FLYLANDDROP", "HC_WIN",
        "HC_LOSE", "HC_DRAW", "SHIELD_ON", "SHIELD_OFF", "CA_DIE", "DEPLOYED_CA_DIE",
        "DEPLOYED_DIE", "FIRE_MOVE", "FIRE_DIE", "POUND_ATTACK", "EAT_ATTACK", "EATEN_DIE",
        "WALKMOVE", "CROUCHMOVE", "OPEN", "HOLD", "CLOSE", "CROUCHIDLE",
        "CROUCHTURNL", "CROUCHTURNR", "BUILD", "TRANS", "SELF_DESTRUCT", "ATTENTION",
        "CELEBRATE", "FLINCHL", "FLINCHR", "FLINCHF", "FLINCHB", "ATTACKFLINCHL",
        "ATTACKFLINCHR", "ATTACKFLINCHF", "ATTACKFLINCHB", "TALK", "TALKGESTURE", "TALKQUESTION",
        "HACKING", "REPAIRING", "CHOKE", "CHOKEDEATH", "TROOPDROP", "ROPESLIDE",
        "ROPELAND", "ROPE_DROP", "ROPE_LIFT", "ALARM", "WARNING", "CRUSHED",
        "POWERDOWN", "POWERUP", "SPINMOVE", "FORCE_REVEAL_BEGIN", "FORCE_REVEAL_LOOP", "FORCE_REVEAL_END",
        "SWORD_THROW", "SWORD_CONTROL", "SWORD_CATCH", "SWORDSPIN", "CONTAMINATE_ATTACK", "CONTAIMINATE_LOOP",
        "CONTAMINATE_RELEASE", "WALK", "PAD_BUILD", "PAD_SELL", "HEAL"
    ];

    /// <summary>
    ///     The base name of the clips an override names: its file name with the folder and the extension
    ///     dropped, as the game splits it - <c>EI_TROOPER.ALo</c> is <c>EI_TROOPER</c>.
    /// </summary>
    public static string BaseName(string named)
    {
        var name = named.Trim();
        name = name[(name.LastIndexOfAny(['/', '\\']) + 1)..];
        var dot = name.LastIndexOf('.');
        return dot > 0 ? name[..dot] : name;
    }

    /// <summary>
    ///     The game-relative folder a model tag's clips are opened in: the folder of the model's path under
    ///     <see cref="GameModelName.Directory" />, with any folder the model name writes kept.
    /// </summary>
    public static string FolderOf(string modelName)
    {
        var path = GamePaths.Forward(GameModelName.Directory + modelName.Trim());
        return path[..(path.LastIndexOf('/') + 1)];
    }

    /// <summary>The file name of one take, as the game builds it.</summary>
    public static string FileName(string baseName, string type, int take)
    {
        return string.Create(CultureInfo.InvariantCulture, $"{baseName}_{type}_{take:00}.ala");
    }

    /// <summary>
    ///     The clips the game loads for <paramref name="baseName" /> in <paramref name="folder" />, in the order
    ///     it loads them: every type of <see cref="Types" />, each take from <c>00</c> up to the first that is
    ///     not listed.
    /// </summary>
    public static IReadOnlyList<string> Loaded(AssetNameTable names, string folder, string baseName)
    {
        var clips = new List<string>();
        foreach (var type in Types)
            for (var take = 0;; take++)
            {
                var path = folder + FileName(baseName, type, take);
                if (names.Find(path, [".ala"], AssetLookup.AsWritten) is null)
                    break;
                clips.Add(path);
            }

        return clips;
    }

    /// <summary>
    ///     The takes a clip's file name can be: each base name, type and take number the game builds this
    ///     name from (<see cref="FileName" />). Usually one. Two where one type's name ends another's:
    ///     <c>X_SPACE_IDLE_00.ala</c> is the <c>SPACE_IDLE</c> take of <c>X</c> and the <c>IDLE</c> take of
    ///     <c>X_SPACE</c>. None for a name no base builds - a type the table does not hold, or a take
    ///     not written as the game writes it - which the game therefore never opens.
    /// </summary>
    /// <param name="fileName">The clip's file name, in any case, with or without a folder.</param>
    public static IReadOnlyList<(string Base, string Type, int Take)> TakesNamed(string fileName)
    {
        var stem = BaseName(fileName);
        var cut = stem.LastIndexOf('_');
        if (cut <= 0) return [];

        // The take as FileName writes it: two digits, more only once two cannot hold it.
        var digits = stem[(cut + 1)..];
        if (!digits.All(char.IsAsciiDigit)
            || !int.TryParse(digits, NumberStyles.None, CultureInfo.InvariantCulture, out var take)
            || take.ToString("00", CultureInfo.InvariantCulture) != digits)
            return [];

        var named = stem[..cut];
        return
        [
            .. Types
                .Where(type => named.Length > type.Length + 1
                               && named.EndsWith("_" + type, StringComparison.OrdinalIgnoreCase))
                .Select(type => (named[..^(type.Length + 1)], type, take))
        ];
    }
}

/// <summary>
///     The tags that set an object's animation override, each with the model tag whose model it animates.
/// </summary>
/// <remarks>
///     Measured in the game (FoC x64, 2024 release): the land model is loaded with
///     <c>Land_Model_Anim_Override_Name</c>, the space model with <c>Space_Model_Anim_Override_Name</c>. The
///     override's own <c>.alo</c> is not loaded; only its base name is read (<see cref="AnimationClipFiles" />).
///     Only the land tag appears in the shipped data - 47 uses, all infantry and indigenous - but the space
///     one is in the engine's parser, so a mod may use it.
/// </remarks>
public static class AnimationOverrideTags
{
    /// <summary>The tag of the land model, which a model of a map environment stands in for.</summary>
    public const string LandModel = "Land_Model_Name";

    /// <summary>The tag of the models a map environment puts in the land model's place.</summary>
    public const string EnvironmentModels = "Land_Terrain_Model_Mapping";

    /// <summary>Each override tag and the model tag it belongs to.</summary>
    public static IReadOnlyList<(string Override, string Model)> Pairs { get; } =
    [
        ("Land_Model_Anim_Override_Name", LandModel),
        ("Space_Model_Anim_Override_Name", "Space_Model_Name")
    ];

    /// <summary>Whether <paramref name="tag" /> is an animation override tag, in any case.</summary>
    public static bool IsOverride(string tag)
    {
        return Pairs.Any(p => p.Override.Equals(tag, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>
    ///     The override tag that goes with a model tag, or null for a model no override reaches. A model of a
    ///     map environment stands in for the land model and takes the land override.
    /// </summary>
    public static string? OverrideOf(string modelTag)
    {
        var tag = modelTag.Equals(EnvironmentModels, StringComparison.OrdinalIgnoreCase) ? LandModel : modelTag;
        return Pairs.FirstOrDefault(p => p.Model.Equals(tag, StringComparison.OrdinalIgnoreCase)).Override;
    }

    /// <summary>The model tag an override tag belongs to, or null for any other tag.</summary>
    public static string? ModelTagOf(string tag)
    {
        return Pairs.FirstOrDefault(p => p.Override.Equals(tag, StringComparison.OrdinalIgnoreCase)).Model;
    }
}

/// <summary>
///     The bone names an animation file drives, by track. Declared in Core, implemented where an <c>.ala</c>
///     can be parsed, like <see cref="IModelTextureIndex" />.
/// </summary>
public interface IAnimationTrackIndex
{
    /// <summary>
    ///     The bone name each track of the clip at <paramref name="gameRelativePath" /> carries, in file
    ///     order; null when the clip cannot be read.
    /// </summary>
    IReadOnlyList<string>? TrackNamesOf(string gameRelativePath);
}