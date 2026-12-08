// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Xml;
using PG.StarWarsGame.LSP.Xml.Util;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     Base for handlers that warn when an asset-file reference (texture, model, audio, map) does
///     not resolve against the merged <see cref="IAssetFileIndex" /> on the
///     <see cref="DiagnosticsContext.Index" />. Gates on <see cref="TargetKind" />; what satisfies a
///     name of that kind, and what a missing one costs, comes from <see cref="AssetKindRules" /> -
///     the same rules an asset item of a tuple is checked by.
/// </summary>
/// <remarks>
///     A texture that resolves to a PNG carries an information recommending DDS (#420); the game loads
///     it, so it is never a warning. A missing <c>.dds</c> whose <c>.tga</c> exists says that the game does
///     not look for the <c>.tga</c>.
/// </remarks>
public abstract class AssetFileExistenceHandlerBase : XmlDiagnosticsHandler<XmlTagValueFact>
{
    protected abstract ReferenceKind TargetKind { get; }

    private AssetKindRule Rule => AssetKindRules.For(TargetKind)
                                  ?? throw new InvalidOperationException($"{TargetKind} names no asset kind.");

    /// <inheritdoc />
    /// <remarks>The kind's <see cref="AssetKindRule.MissingId" />, which a tuple's asset item is costed by.</remarks>
    public sealed override DiagnosticId? DefaultId => Rule.MissingId;

    private string AssetNounKey => Rule.NounKey;
    private IReadOnlyList<string> AllowedExtensions => Rule.AllowedExtensions;
    private bool TextureLookup => Rule.TextureLookup;
    private AssetLookup Lookup => Rule.Lookup;
    private bool ResolvesFromMegaTexture => Rule.ResolvesFromMegaTexture;

    protected sealed override IEnumerable<XmlDiagnosticResult> Handle(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        if (fact.Tag.ReferenceKind != TargetKind)
            return [];

        // The game reads only an animation override's base name and never loads its .alo;
        // AnimationOverrideHandler owns the tag.
        if (AnimationOverrideTags.IsOverride(fact.Tag.Tag))
            return [];

        if (string.IsNullOrWhiteSpace(fact.RawValue))
            return [];

        var results = new List<XmlDiagnosticResult>();
        foreach (var (se, offset, length) in AssetValueNames.Of(fact.RawValue, fact.Tag.ValueType))
        {
            if (ctx.Names.Find(se, AllowedExtensions, Lookup) is { } found)
            {
                if (TextureLookup && GameTextureName.IsPng(found))
                    results.Add(AssetValueNames.AtItem(new XmlDiagnosticResult(
                        ctx.Messages.Format("TextureIsPng_ResolvesToAPngFile", se),
                        Id: DiagnosticIds.TextureIsPng), fact, offset, length));

                // Emulate, then warn: the game opens the name as written from below a layer's own .dds.
                if (TextureLookup &&
                    ctx.Names.UnreachedDds(se, found, AllowedExtensions) is { } dds)
                    results.Add(AssetValueNames.AtItem(new XmlDiagnosticResult(
                        ctx.Messages.Format("TextureDdsNotReached_OpensTheNameAsWritten", se, found, dds),
                        Id: DiagnosticIds.TextureDdsNotReached), fact, offset, length));
                continue;
            }

            // Only now, with the file lookup already failed, is it worth asking the mega textures.
            // Unresolved references are the rare case, so the cost of opening a .mtd is paid on the
            // path that was about to warn rather than on every reference in the document.
            if (ResolvesFromMegaTexture && ctx.Names.IsIcon(se))
                continue;

            var alternates = AssetNameTable.AlternateNames(se, Lookup).ToList();
            var alsoChecked = alternates.Count > 0
                ? ctx.Messages.Format("AssetFileExistence_AlsoChecked",
                    string.Join(", ", alternates.Select(a => $"'{a}'")))
                : string.Empty;
            var unsearched = TextureLookup
                ? UnsearchedTgaHint.Of(ctx, se, AllowedExtensions)
                : string.Empty;
            var result = new XmlDiagnosticResult(
                ctx.Messages.Format("AssetFileExistenceHandlerBase_FileWasNotFoundIn",
                    ctx.Messages.Format(AssetNounKey), se, alsoChecked + unsearched));

            results.Add(AssetValueNames.AtItem(result, fact, offset, length));
        }

        return results;
    }
}
