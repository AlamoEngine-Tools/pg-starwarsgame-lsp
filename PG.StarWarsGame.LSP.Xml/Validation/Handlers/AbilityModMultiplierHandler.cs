// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

public sealed class AbilityModMultiplierHandler : CommaSeparatedPairHandlerBase
{
    /// <summary>The enum the first field of the pair names a member of.</summary>
    public const string MultiplierTypeEnum = "AbilityMultiplierType";

    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.AbilityModMultiplier;

    protected override XmlValueType TargetType => XmlValueType.AbilityModMultiplier;

    protected override IEnumerable<XmlDiagnosticResult> HandleValue(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        var parts = SplitOnFirstComma(fact.RawValue.Trim());
        if (parts.Length != 2 || parts[0].Trim().Length == 0 ||
            !EngineNumber.TryParseFloat(parts[1].Trim(), out _))
            return
            [
                new XmlDiagnosticResult(
                    ctx.Messages.Format("AbilityModMultiplier_IsNotAValidAbility", fact.RawValue.Trim(), fact.Tag.Tag))
            ];

        // The tag's enumName names the first field only, so the tag carries no enum of its own; the
        // set is looked up by name, as the ability SFX map looks up its ability types.
        var multiplier = parts[0].Trim();
        var valid = EnumValueSets.GetValidValues(ctx.Schema.GetEnum(MultiplierTypeEnum), ctx);
        if (valid is not null && !valid.Contains(multiplier))
            return
            [
                AtPairSlot(new XmlDiagnosticResult(
                    ctx.Messages.Format("AbilityModPair_IsNotAKnownValue", multiplier, MultiplierTypeEnum,
                        fact.Tag.Tag),
                    Id: DiagnosticIds.AbilityModMultiplierUnknownType), fact, 0)
            ];

        return [];
    }
}