// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

public sealed class AbilityModFlagHandler : CommaSeparatedPairHandlerBase
{
    private static readonly HashSet<string> ValidBoolValues =
        new(StringComparer.OrdinalIgnoreCase) { "true", "false", "yes", "no", "1", "0" };

    /// <summary>The enum the first field of the pair names a member of.</summary>
    public const string FlagTypeEnum = "AbilityFlagType";

    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.AbilityModFlag;

    protected override XmlValueType TargetType => XmlValueType.AbilityModFlag;

    protected override IEnumerable<XmlDiagnosticResult> HandleValue(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        var parts = SplitOnFirstComma(fact.RawValue.Trim());
        if (parts.Length != 2 || parts[0].Trim().Length == 0 ||
            !ValidBoolValues.Contains(parts[1].Trim()))
            return
            [
                new XmlDiagnosticResult(
                    ctx.Messages.Format("AbilityModFlag_IsNotAValidAbility", fact.RawValue.Trim(), fact.Tag.Tag))
            ];

        // The tag's enumName names the first field only, so the tag carries no enum of its own; the
        // set is looked up by name, as the ability SFX map looks up its ability types.
        var flag = parts[0].Trim();
        var valid = EnumValueSets.GetValidValues(ctx.Schema.GetEnum(FlagTypeEnum), ctx);
        if (valid is not null && !valid.Contains(flag))
            return
            [
                AtPairSlot(new XmlDiagnosticResult(
                    ctx.Messages.Format("AbilityModPair_IsNotAKnownValue", flag, FlagTypeEnum, fact.Tag.Tag)), fact, 0)
            ];

        return [];
    }
}