// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;

namespace PG.StarWarsGame.LSP.Preview.Abilities;

/// <summary>
///     What an ability reads of the type it spawns and of the model that carries it: how many units
///     the company or squadron of a type has, whether the carrier's model has a bone, and the
///     particle a type goes off with where it is created.
/// </summary>
public sealed record AbilitySpawnSource(
    Func<string, int> UnitsOf,
    Func<string, bool> HasBone,
    Func<string, string?> BlastOf);

/// <summary>
///     The clips an ability plays on the unit that has it, out of the clips the unit's model brings.
/// </summary>
/// <remarks>
///     <para>
///         Measured in the game. A model's deploy and undeploy clips belong to its DEPLOYMENT, and three
///         abilities reach it: the S-foil lock plays the deploy clip when it goes on and the undeploy
///         clip when it goes off, the deploy ability deploys and undeploys the unit, and a troop
///         deployment deploys the carrier first and undeploys it last. No other ability plays either
///         clip - Turbo switches the same engine effects as the S-foil lock and plays none.
///     </para>
///     <para>
///         A troop deployment runs five clips on the carrier, each after the one before: the deploy,
///         the ropes coming down, the troop drop, the ropes going up, the undeploy. The troopers hang
///         on the bones the ability lists and are other objects, with a clip of their own. The troop
///         drop runs once for each drop: a drop puts one trooper on each listed bone the model has,
///         and the game drops again until every unit of the spawned company is out.
///     </para>
///     <para>
///         A self-destruct with a time to count plays the model's self-destruct clip, started so far in
///         that it ends when the countdown does. No other ability plays that clip.
///     </para>
///     <para>
///         A clip counts only under a name the game builds for the model: its type and a take number.
///         The first take stands for the type, as the game's own request for one names no take.
///     </para>
/// </remarks>
public static class AbilityClips
{
    private const string Deploy = "DEPLOY";
    private const string Undeploy = "UNDEPLOY";
    private const string TroopDeployment = "DEPLOY_TROOPERS";
    private const string TroopDrop = "TROOPDROP";
    private const string SelfDestruct = "SELF_DESTRUCT";

    /// <summary>The abilities that play the deploy clip going on and the undeploy clip going off.</summary>
    private static readonly HashSet<string> Deploying = new(StringComparer.OrdinalIgnoreCase)
    {
        "SPOILER_LOCK", Deploy
    };

    /// <summary>The clip types of a troop deployment, in the order the carrier plays them.</summary>
    private static readonly string[] TroopDeploymentTypes = [Deploy, "ROPE_DROP", TroopDrop, "ROPE_LIFT", Undeploy];

    /// <summary>The clip the ability plays when it goes on, or null where it plays none or the model has none.</summary>
    public static string? DeployOf(string abilityType, IReadOnlyList<string> clips)
    {
        return Deploying.Contains(abilityType.Trim()) ? FirstTake(clips, Deploy) : null;
    }

    /// <summary>The clip the ability plays when it goes off, or null where it plays none or the model has none.</summary>
    public static string? UndeployOf(string abilityType, IReadOnlyList<string> clips)
    {
        return Deploying.Contains(abilityType.Trim()) ? FirstTake(clips, Undeploy) : null;
    }

    /// <summary>
    ///     The clips the ability plays one after another when it is used: a troop deployment's, those of
    ///     them the model brings, the troop drop once for each of <paramref name="troopDrops" />. Empty
    ///     for every other ability.
    /// </summary>
    public static IReadOnlyList<string> SequenceOf(string abilityType, IReadOnlyList<string> clips,
        int troopDrops = 1)
    {
        if (!abilityType.Trim().Equals(TroopDeployment, StringComparison.OrdinalIgnoreCase))
            return [];

        return
        [
            .. TroopDeploymentTypes
                .SelectMany(type => Enumerable.Repeat(FirstTake(clips, type),
                    type == TroopDrop ? Math.Max(1, troopDrops) : 1))
                .OfType<string>()
        ];
    }

    /// <summary>
    ///     How often a troop deployment drops: until <paramref name="units" /> troopers are out, with
    ///     <paramref name="bones" /> of them a drop.
    /// </summary>
    /// <remarks>
    ///     Once where either is nothing. What the game does with a spawned type of no units, or with a
    ///     model that has none of the listed bones, is not measured.
    /// </remarks>
    public static int TroopDrops(int units, int bones)
    {
        return units <= 0 || bones <= 0 ? 1 : (units + bones - 1) / bones;
    }

    /// <summary>
    ///     The clip the ability plays while it counts down: for a self-destruct with a time to count,
    ///     the model's clip of that type. Null for every other ability and where the model has none.
    /// </summary>
    public static string? CountdownOf(string abilityType, float? countdownSeconds, IReadOnlyList<string> clips)
    {
        return countdownSeconds > 0 && abilityType.Trim().Equals(SelfDestruct, StringComparison.OrdinalIgnoreCase)
            ? FirstTake(clips, SelfDestruct)
            : null;
    }

    /// <summary>The lowest take of one clip type among <paramref name="clips" />, or null where there is none.</summary>
    private static string? FirstTake(IReadOnlyList<string> clips, string type)
    {
        string? first = null;
        var lowest = int.MaxValue;

        foreach (var clip in clips)
        foreach (var take in AnimationClipFiles.TakesNamed(clip))
        {
            if (take.Take >= lowest || !take.Type.Equals(type, StringComparison.OrdinalIgnoreCase))
                continue;

            first = clip;
            lowest = take.Take;
        }

        return first;
    }
}
