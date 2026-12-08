// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     A default armour type, <c>Armor_Default</c> or <c>Shield_Default</c>, that the <c>Armor_Types</c> list
///     does not hold by its exact name among the entries the game reads.
/// </summary>
/// <remarks>
///     Measured in the game (FoC x64, 2024 release): an object type starts with these names and keeps a
///     checksum of each, and the damage-to-armour lookup finds the row by that checksum. Without the row,
///     damage to a type that sets no armour of its own is not modified by armour. Silently.
/// </remarks>
public sealed class DefaultArmorTypeMissingHandler : XmlDiagnosticsHandler<ArmorTypeListFact>
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.ArmorDefaultNotListed;

    protected override IEnumerable<XmlDiagnosticResult> Handle(ArmorTypeListFact fact, DiagnosticsContext ctx)
    {
        foreach (var (name, tag) in BuiltInDamageTypes.DefaultArmorTypes)
        {
            var (found, other) = BuiltInDamageTypes.Find(fact.Entries, name);
            if (found) continue;

            yield return other is null
                ? new XmlDiagnosticResult(ctx.Messages.Format("ArmorTypes_DefaultNotListed", name, tag))
                : new XmlDiagnosticResult(ctx.Messages.Format("ArmorTypes_DefaultInAnotherCase", name, other.Name, tag),
                    OverrideLine: other.Line, OverrideColumn: other.Column, OverrideLength: other.Name.Length);
        }
    }
}
