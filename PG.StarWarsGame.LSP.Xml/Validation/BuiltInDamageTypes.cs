// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Project;

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>
///     The damage types each game builds in, and how much of a damage or armour list it reads.
/// </summary>
/// <remarks>
///     Measured in both 2024 x64 executables: the table each registers for <c>tDamageType</c>. EaW's is
///     FoC's without the three FoC adds last. <c>Damage_Debug_Chear</c> (sic, value 0) is left out: damage
///     of type 0 is never modified by armour, so it needs no row.
/// </remarks>
public static class BuiltInDamageTypes
{
    /// <summary>The entries of a damage or armour list the game reads (FoC x64, measured); the rest are ignored.</summary>
    public const int ListCapacity = 128;

    private static readonly string[] Eaw =
    [
        "Damage_Normal", "Damage_Force_Whirlwind", "Damage_Force_Telekinesis", "Damage_Force_Lightning",
        "Damage_Force_Corruption", "Damage_Hard_Point_Self_Destruct", "Damage_Fire", "Damage_Cable_Attack",
        "Damage_Explosion", "Damage_Asteroid", "Damage_Cable_Attack_Deployed", "Damage_Normal_Deployed",
        "Damage_Vehicle_Thief", "Damage_Crush", "Damage_Eat", "Damage_Redirected", "Damage_Wampa"
    ];

    private static readonly string[] Foc = [.. Eaw, "Damage_Infection", "Damage_Remote_Bomb", "Damage_Drain_Life"];

    /// <summary>The built-in damage types of <paramref name="game" />, in the order the game numbers them.</summary>
    public static IReadOnlyList<string> Of(TargetGame game)
    {
        return game == TargetGame.EAW ? Eaw : Foc;
    }
}
