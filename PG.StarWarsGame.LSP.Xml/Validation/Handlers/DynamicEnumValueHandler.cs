// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     A value that names a member of an enum: an enum value tag, and every tag that names schema-fixed
///     enum members by name, one or a list (see <see cref="EnumTokens" />). One handler, so one id says
///     "not a member of its enum" wherever the value sits.
/// </summary>
/// <remarks>
///     The named members were the hardcoded sets' until schema 3.0.0, under
///     <see cref="DiagnosticIds.UnknownHardcodedSetValue" /> and
///     <see cref="DiagnosticIds.DeprecatedHardcodedSetValue" />, both retired (#503). Such a token is
///     checked against the tag's value groups and placed on itself, not on the whole list.
/// </remarks>
public sealed partial class DynamicEnumValueHandler : XmlDiagnosticsHandler<XmlTagValueFact>
{
    private static readonly char[] ValueSeparators = ['|', ','];

    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.DynamicEnumValue;

    // Every type it reads: a value of a type not named here never reaches this handler.
    public override IEnumerable<XmlValueType> HandledValueTypes =>
        [XmlValueType.DynamicEnumValue, .. EnumTokens.ValueTypes];

    protected override IEnumerable<XmlDiagnosticResult> Handle(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        if (fact.Tag.ValueType == XmlValueType.DynamicEnumValue) return HandleValue(fact, ctx);
        return EnumTokens.Applies(fact.Tag) ? HandleTokens(fact, ctx) : [];
    }

    /// <summary>
    ///     Every token the tag does not accept as written: unknown to the enum or ruled out by the tag's
    ///     value groups is an error, a member the schema marks deprecated a warning. The engine reads
    ///     these names from a table compiled into it, so a misspelling is a name it cannot resolve.
    /// </summary>
    private static IEnumerable<XmlDiagnosticResult> HandleTokens(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        var tag = fact.Tag;
        var accepted = new Dictionary<string, EnumValueDefinition>(StringComparer.OrdinalIgnoreCase);
        foreach (var value in EnumTokens.Accepted(tag))
            accepted.TryAdd(value.Name, value);

        foreach (var (offset, token) in EnumTokens.Split(tag, fact.RawValue))
        {
            XmlDiagnosticResult result;
            if (!accepted.TryGetValue(token, out var member))
                result = new XmlDiagnosticResult(
                    ctx.Messages.Format("DynamicEnumValue_IsNotAKnownValue", token, tag.Enum!.Name, tag.Tag),
                    Id: DiagnosticIds.DynamicEnumValue);
            else if (member.Notes.Has(SchemaNoteKind.Deprecated))
                result = new XmlDiagnosticResult(
                    ctx.Messages.Format("EnumToken_Deprecated", token),
                    Id: DiagnosticIds.EnumValueDeprecated);
            else
                continue;

            var (line, column) = fact.PositionOf(offset);
            yield return result with { OverrideLine = line, OverrideColumn = column, OverrideLength = token.Length };
        }
    }

    private static HashSet<string>? GetValidValues(EnumDefinition? enumDef, DiagnosticsContext ctx)
    {
        return EnumValueSets.GetValidValues(enumDef, ctx);
    }

    private static IEnumerable<XmlDiagnosticResult> HandleValue(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        var trimmed = fact.RawValue.Trim();
        if (string.IsNullOrEmpty(trimmed))
            return
            [
                new XmlDiagnosticResult(
                    ctx.Messages.Format("DynamicEnumValue_IsNotAValidEnum", fact.Tag.Tag),
                    Id: DiagnosticIds.DynamicEnumEmptyValue)
            ];

        var isFlagList = fact.Tag.SemanticType == TagSemanticType.FlagList;

        if (!isFlagList && trimmed.Contains('|'))
            return
            [
                new XmlDiagnosticResult(
                    ctx.Messages.Format("DynamicEnumValue_ExpectsASingleEnumIdentifier", fact.Tag.Tag),
                    Id: DiagnosticIds.DynamicEnumOrNotAllowed)
            ];

        foreach (var segment in trimmed.Split(isFlagList ? ValueSeparators : [',']))
        {
            var part = segment.Trim();
            if (part.Length == 0 || !SegmentPattern().IsMatch(part))
                return
                [
                    new XmlDiagnosticResult(
                        ctx.Messages.Format("DynamicEnumValue_IsNotAValidEnum2", trimmed, fact.Tag.Tag),
                        Id: DiagnosticIds.DynamicEnumInvalidIdentifier)
                ];
        }

        // The owner's own subset is NOT checked here - AllowedValuesHandler does it for every value
        // type, because the restriction lives on the tag rather than on this one type.
        var enumDef = fact.Tag.Enum;
        if (enumDef is null)
            return [];

        // SchemaFixed: known at compile time - unknown value is an Error.
        if (enumDef.Kind == EnumKind.SchemaFixed)
        {
            var valid = GetValidValues(enumDef, ctx);
            if (valid is not null)
                foreach (var seg in trimmed.Split(ValueSeparators,
                             StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
                    if (!valid.Contains(seg))
                        return
                        [
                            new XmlDiagnosticResult(
                                ctx.Messages.Format("DynamicEnumValue_IsNotAKnownValue", seg, enumDef.Name,
                                    fact.Tag.Tag))
                        ];
        }

        // DynamicXml: defined in data files - unknown value is a Warning (baseline may be incomplete).
        if (enumDef.Kind == EnumKind.DynamicXml)
        {
            var valid = GetValidValues(enumDef, ctx);
            if (valid is not null)
                foreach (var seg in trimmed.Split(ValueSeparators,
                             StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
                    if (!valid.Contains(seg))
                        return
                        [
                            new XmlDiagnosticResult(
                                ctx.Messages.Format("DynamicEnumValue_IsNotAKnownValue2", seg, enumDef.Name),
                                // The list comes from data the baseline may not hold in full.
                                Level: DiagnosticLevel.Warning)
                        ];
        }

        return [];
    }

    [GeneratedRegex(@"^[\w ]+$")]
    private static partial Regex SegmentPattern();
}