// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;

namespace PG.StarWarsGame.LSP.Preview.Abilities;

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
///         A troop deployment runs five clips on the carrier, each once and each after the one before:
///         the deploy, the ropes coming down, the troop drop, the ropes going up, the undeploy. The
///         troopers hang on the bones the ability lists and are other objects, with a clip of their own.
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

    /// <summary>The abilities that play the deploy clip going on and the undeploy clip going off.</summary>
    private static readonly HashSet<string> Deploying = new(StringComparer.OrdinalIgnoreCase)
    {
        "SPOILER_LOCK", Deploy
    };

    /// <summary>The clip types of a troop deployment, in the order the carrier plays them.</summary>
    private static readonly string[] TroopDeploymentTypes = [Deploy, "ROPE_DROP", "TROOPDROP", "ROPE_LIFT", Undeploy];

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
    ///     them the model brings. Empty for every other ability.
    /// </summary>
    public static IReadOnlyList<string> SequenceOf(string abilityType, IReadOnlyList<string> clips)
    {
        if (!abilityType.Trim().Equals(TroopDeployment, StringComparison.OrdinalIgnoreCase))
            return [];

        return [.. TroopDeploymentTypes.Select(type => FirstTake(clips, type)).OfType<string>()];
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
