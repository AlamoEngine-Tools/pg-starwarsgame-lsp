// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     The checks one item of a tuple value gets from its slot: an enum item against its enum, an
///     asset item against the asset catalog. Shared by the tuple slot handlers and the
///     <see cref="ListMapHandler" />, so a model item is judged the same wherever it sits.
/// </summary>
/// <remarks>
///     Object items are not here: the parser records them as references, and the reference pipeline
///     owns whether they exist.
/// </remarks>
internal static class SlotItemChecks
{
    /// <summary>
    ///     The enum check, or null when the item is a value of its enum or there is nothing to check
    ///     it against - no enum, or a dynamic one nobody indexed.
    /// </summary>
    public static XmlDiagnosticResult? Enum(XmlTagDefinition tag, TupleSlotDefinition slot, string value,
        DiagnosticsContext ctx)
    {
        if (slot.ReferenceKind != ReferenceKind.Enum)
            return null;

        var valid = EnumValueSets.GetValidValues(slot.Enum, ctx);
        if (valid is null || valid.Contains(value))
            return null;

        return new XmlDiagnosticResult(
            ctx.Messages.Format("SlotItemChecks_IsNotAValueWhich", value, slot.Enum!.Name, slot.Label, tag.Tag),
            Id: DiagnosticIds.TupleSlotEnumValue);
    }

    /// <summary>
    ///     The asset check, by the rules a whole tag of that kind gets, or null when the item resolves
    ///     or names no asset. A texture resolving to a PNG is the information a whole tag gets, and one
    ///     opened from below a layer's own <c>.dds</c> the warning; an item carries one result, so the
    ///     warning stands before the information (#420).
    /// </summary>
    public static XmlDiagnosticResult? Asset(XmlTagDefinition tag, TupleSlotDefinition slot, string value,
        DiagnosticsContext ctx)
    {
        if (AssetKindRules.For(slot.ReferenceKind) is not { } rule)
            return null;

        if (ctx.Names.Find(value, rule.AllowedExtensions, rule.Lookup) is { } found)
        {
            // The model loader opens the name as written, then the .alo of its stem (GameModelName): a
            // name that is no .alo loads that file, which the item does not say.
            if (slot.ReferenceKind == ReferenceKind.ModelFile &&
                !value.EndsWith(GameModelName.FallbackExtension, StringComparison.OrdinalIgnoreCase))
                return new XmlDiagnosticResult(
                    ctx.Messages.Format("SlotItemChecks_LoadsTheAloOfItsStem", value, slot.Label, tag.Tag,
                        GameModelName.Fallback(value)),
                    Id: DiagnosticIds.TupleSlotModelFileFormat);

            if (rule.TextureLookup &&
                ctx.Names.UnreachedDds(value, found, rule.AllowedExtensions) is { } dds)
                return new XmlDiagnosticResult(
                    ctx.Messages.Format("TextureDdsNotReached_OpensTheNameAsWritten", value, found, dds),
                    Id: DiagnosticIds.TextureDdsNotReached);

            return rule.TextureLookup && GameTextureName.IsPng(found)
                ? new XmlDiagnosticResult(
                    ctx.Messages.Format("TextureIsPng_ResolvesToAPngFile", value), Id: DiagnosticIds.TextureIsPng)
                : null;
        }

        if (rule.ResolvesFromMegaTexture && ctx.Names.IsIcon(value))
            return null;

        // One id for every asset kind a slot can name, so the kind's cost decides the level: a
        // missing map is the id's Error, a missing texture or sound less.
        var id = slot.ReferenceKind == ReferenceKind.ModelFile
            ? DiagnosticIds.TupleSlotModelFileExistence
            : DiagnosticIds.TupleSlotAssetFileExistence;
        return new XmlDiagnosticResult(
            ctx.Messages.Format("SlotItemChecks_FileWasNotFoundIn", ctx.Messages.Format(rule.NounKey), value)
            + (rule.TextureLookup
                ? UnsearchedTgaHint.Of(ctx, value, rule.AllowedExtensions)
                : string.Empty),
            Id: id, Level: id.LevelUnlessDefault(rule.MissingSeverity));
    }
}