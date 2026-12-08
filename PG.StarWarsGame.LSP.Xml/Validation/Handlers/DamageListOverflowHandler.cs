// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     A <c>Damage_Types</c> or <c>Armor_Types</c> list past the 128 entries the game reads (FoC x64,
///     measured): the rest have no row in the damage-to-armour table.
/// </summary>
public sealed class DamageListOverflowHandler : XmlDiagnosticsHandler<DamageListOverflowFact>
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.DamageListOverflow;

    protected override IEnumerable<XmlDiagnosticResult> Handle(DamageListOverflowFact fact, DiagnosticsContext ctx)
    {
        return
        [
            new XmlDiagnosticResult(ctx.Messages.Format("DamageTypes_ListOverflow", fact.Tag, fact.Count,
                BuiltInDamageTypes.ListCapacity, fact.FirstIgnored))
        ];
    }
}
