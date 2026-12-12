// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Preview.Sections;

/// <summary>
///     How the game goes from one of a unit's clips to the next: the type's own tags, and the blend
///     times <c>GameConstants</c> writes for every unit (#445).
/// </summary>
public sealed class ClipSwitchSectionBuilder(IVariantTagSource tagSource)
{
    /// <summary>The locomotor a member of an infantry team walks by, which has blend times of its own.</summary>
    private static readonly string[] TeamInfantry = ["LAND_TEAM_INFANTRY_LOCOMOTOR"];

    // What the game uses where a time is not written. Measured.
    private const float MoveDefault = 0.5f;
    private const float IdleWalkDefault = 0.5f;
    private const float CrouchIdleWalkDefault = 0.75f;
    private const float TeamMoveDefault = 0.1f;
    private const float TeamCrouchMoveDefault = 0.5f;
    private const float InfantryTurnDefault = 0.25f;
    private const float FlinchDefault = 0.25f;

    /// <summary>The unit's switches, with every time resolved to the one the game uses.</summary>
    public PreviewClipSwitches ClipSwitches(GameIndex index, EffectiveObject effective)
    {
        var team = PreviewTagReader.HasAnyBehavior(effective, TeamInfantry);

        // A type with a clip of its own between standing and walking starts the walk with no blend.
        var transition = effective.BoolOf("Walk_Transition");

        float toMove, toMoveCrouched;
        if (transition)
            (toMove, toMoveCrouched) = (0f, 0f);
        else if (team)
            (toMove, toMoveCrouched) = (Constant("TeamMoveBlendTime", TeamMoveDefault),
                Constant("TeamCrouchMoveBlendTime", TeamCrouchMoveDefault));
        else
            // CrouchMoveBlendTime is not read here: no use of it was found in the game.
            toMove = toMoveCrouched = Constant("MoveBlendTime", MoveDefault);

        return new PreviewClipSwitches(
            effective.BoolOf("Attack_Animation_Is_Overlay"),
            toMove,
            toMoveCrouched,
            Constant("IdleWalkBlendTime", IdleWalkDefault),
            Constant("CrouchIdleWalkBlendTime", CrouchIdleWalkDefault),
            team ? Constant("InfantryTurnBlendTime", InfantryTurnDefault) : 0f,
            effective.FloatOf("Max_Flinch_Blend_Seconds") ?? FlinchDefault,
            effective.FloatOf("Cinematic_Anim_Blend_Seconds") ?? 0f);

        float Constant(string tag, float otherwise)
        {
            return PreviewTagReader.GameConstant(index, tagSource, tag) ?? otherwise;
        }
    }
}
