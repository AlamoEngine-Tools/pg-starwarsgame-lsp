// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     A damage type the game builds in that the <c>Damage_Types</c> list does not hold by its exact name
///     among the entries the game reads.
/// </summary>
/// <remarks>
///     Measured in the game (FoC x64, 2024 release): a built-in damage type is turned back into its name
///     and looked up by a checksum of that name, so a missing or differently cased entry leaves its damage
///     unmodified by armour, and every <c>Damage_To_Armor_Mod</c> row naming it is dropped. Silently.
/// </remarks>
public sealed class BuiltInDamageTypeMissingHandler : XmlDiagnosticsHandler<DamageTypeListFact>
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.DamageTypeNotListed;

    protected override IEnumerable<XmlDiagnosticResult> Handle(DamageTypeListFact fact, DiagnosticsContext ctx)
    {
        var read = fact.Entries.Take(BuiltInDamageTypes.ListCapacity).ToList();
        var exact = read.Select(e => e.Name).ToHashSet(StringComparer.Ordinal);

        foreach (var builtIn in BuiltInDamageTypes.Of(ctx.Game))
        {
            if (exact.Contains(builtIn)) continue;

            var other = read.FirstOrDefault(e => string.Equals(e.Name, builtIn, StringComparison.OrdinalIgnoreCase));
            yield return other is null
                ? new XmlDiagnosticResult(ctx.Messages.Format("DamageTypes_BuiltInNotListed", builtIn))
                : new XmlDiagnosticResult(
                    ctx.Messages.Format("DamageTypes_BuiltInInAnotherCase", builtIn, other.Name),
                    OverrideLine: other.Line, OverrideColumn: other.Column, OverrideLength: other.Name.Length);
        }
    }
}
