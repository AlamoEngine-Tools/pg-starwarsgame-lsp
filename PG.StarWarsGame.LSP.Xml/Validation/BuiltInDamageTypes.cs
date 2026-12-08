// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Project;

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>
///     The damage types each game builds in, the default names it gives a type, how much of a damage or
///     armour list it reads, and how it finds a name in one.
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

    /// <summary>
    ///     The damage type an object type or an ability has until its XML names one (FoC x64, measured: both
    ///     constructors set the name). Looked up by name like any other.
    /// </summary>
    public const string DefaultDamageType = "Damage_Default";

    /// <summary>
    ///     The armour types an object type has until its XML names them, with the tag each stands in for
    ///     (FoC x64, measured: the constructor sets the names; the tag each stands in for is inferred from
    ///     the field order).
    /// </summary>
    public static readonly IReadOnlyList<(string Name, string Tag)> DefaultArmorTypes =
    [
        ("Armor_Default", "Armor_Type"),
        ("Shield_Default", "Shield_Armor_Type")
    ];

    /// <summary>
    ///     Finds <paramref name="name" /> among the entries the game reads, as the game does: by its exact
    ///     bytes. When it is absent, <c>OtherCase</c> is an entry that differs from it in letter case only.
    /// </summary>
    public static (bool Found, DamageListEntry? OtherCase) Find(IReadOnlyList<DamageListEntry> entries, string name)
    {
        var read = entries.Take(ListCapacity).ToList();
        if (read.Exists(e => string.Equals(e.Name, name, StringComparison.Ordinal))) return (true, null);
        return (false, read.Find(e => string.Equals(e.Name, name, StringComparison.OrdinalIgnoreCase)));
    }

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
