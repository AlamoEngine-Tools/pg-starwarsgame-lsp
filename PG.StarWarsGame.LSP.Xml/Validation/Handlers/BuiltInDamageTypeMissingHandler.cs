// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     A damage type the game builds in, or its default damage type, that the <c>Damage_Types</c> list does
///     not hold by its exact name among the entries the game reads.
/// </summary>
/// <remarks>
///     Measured in the game (FoC x64, 2024 release): a built-in damage type is turned back into its name
///     and looked up by a checksum of that name, so a missing or differently cased entry leaves its damage
///     unmodified by armour, and every <c>Damage_To_Armor_Mod</c> row naming it is dropped. Silently. The
///     default, <c>Damage_Default</c>, is a name set by the object type and ability constructors and is
///     looked up the same way.
/// </remarks>
public sealed class BuiltInDamageTypeMissingHandler : XmlDiagnosticsHandler<DamageTypeListFact>
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.DamageTypeNotListed;

    protected override IEnumerable<XmlDiagnosticResult> Handle(DamageTypeListFact fact, DiagnosticsContext ctx)
    {
        var (found, other) = BuiltInDamageTypes.Find(fact.Entries, BuiltInDamageTypes.DefaultDamageType);
        if (!found)
            yield return Result(ctx, other, "DamageTypes_DefaultNotListed", "DamageTypes_DefaultInAnotherCase",
                BuiltInDamageTypes.DefaultDamageType);

        foreach (var builtIn in BuiltInDamageTypes.Of(ctx.Game))
        {
            (found, other) = BuiltInDamageTypes.Find(fact.Entries, builtIn);
            if (!found)
                yield return Result(ctx, other, "DamageTypes_BuiltInNotListed", "DamageTypes_BuiltInInAnotherCase",
                    builtIn);
        }
    }

    // On the list's tag when the name is absent, on the entry when it is there in another letter case.
    private static XmlDiagnosticResult Result(DiagnosticsContext ctx, DamageListEntry? other, string missingKey,
        string otherCaseKey, string name)
    {
        return other is null
            ? new XmlDiagnosticResult(ctx.Messages.Format(missingKey, name))
            : new XmlDiagnosticResult(ctx.Messages.Format(otherCaseKey, name, other.Name),
                OverrideLine: other.Line, OverrideColumn: other.Column, OverrideLength: other.Name.Length);
    }
}
