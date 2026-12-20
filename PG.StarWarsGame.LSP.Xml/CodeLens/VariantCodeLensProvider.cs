// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Globalization;
using Newtonsoft.Json.Linq;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Symbols;
using LspCodeLens = OmniSharp.Extensions.LanguageServer.Protocol.Models.CodeLens;
using LspRange = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Xml.CodeLens;

/// <summary>
///     Emits a code lens on variant objects ("^ Variant of BASE - show effective object", which triggers the
///     effective-object view), on objects that copy a preset ("^ Copies preset P - show effective object",
///     SFXEvent.Use_Preset) and on base objects ("N variants").
/// </summary>
internal sealed class VariantCodeLensProvider : IXmlCodeLensProvider
{
    public const string ShowEffectiveCommand = "aet-eaw-edit.lsp.showEffectiveObject";

    public LspCodeLens? Handle(CodeLensSymbolContext ctx)
    {
        var range = new LspRange(new Position(ctx.Origin.Line, 0), new Position(ctx.Origin.Line, 0));

        if (!string.IsNullOrEmpty(ctx.Symbol.VariantBaseId))
        {
            return new LspCodeLens
            {
                Range = range,
                Command = new Command
                {
                    Title = ctx.Messages.Format("VariantCodeLens_VariantShowEffectiveObject", ctx.Symbol.VariantBaseId),
                    Name = ShowEffectiveCommand,
                    // The id, no project (the command asks for the active one), and the type: one id
                    // may name objects of several types.
                    Arguments = JArray.FromObject(new object?[] { ctx.Symbol.Id, null, ctx.Symbol.TypeName })
                }
            };
        }

        if (!string.IsNullOrEmpty(ctx.Symbol.PresetId))
        {
            return new LspCodeLens
            {
                Range = range,
                Command = new Command
                {
                    Title = ctx.Messages.Format("VariantCodeLens_PresetShowEffectiveObject", ctx.Symbol.PresetId),
                    Name = ShowEffectiveCommand,
                    Arguments = JArray.FromObject(new object?[] { ctx.Symbol.Id, null, ctx.Symbol.TypeName })
                }
            };
        }

        var variants = CollectVariants(ctx.Index, ctx.Symbol.Id);
        if (variants.Count == 0) return null;

        var title = variants.Count == 1
            ? ctx.Messages.Format("VariantCodeLens_Variant")
            : ctx.Messages.Format("VariantCodeLens_Variants", variants.Count.ToString(CultureInfo.InvariantCulture));

        // Open the references peek showing just the child variant objects (their definition sites).
        var locations = variants.Select(o => new
        {
            uri = o.Uri,
            range = new
            {
                start = new { line = o.Line, character = o.Column ?? 0 },
                end = new { line = o.Line, character = o.Column ?? 0 }
            }
        });

        return new LspCodeLens
        {
            Range = range,
            Command = new Command
            {
                Title = title,
                Name = "aet-eaw-edit.lsp.showReferences",
                Arguments = JArray.FromObject(new object[]
                {
                    ctx.Origin.Uri,
                    new { line = ctx.Origin.Line, character = ctx.Origin.Column ?? 0 },
                    locations.ToArray()
                })
            }
        };
    }

    private static IReadOnlyList<FileOrigin> CollectVariants(GameIndex index, string baseId)
    {
        var origins = new List<FileOrigin>();
        foreach (var defs in index.WorkspaceDefinitions.Values)
        foreach (var sym in defs)
            if (string.Equals(sym.VariantBaseId, baseId, StringComparison.OrdinalIgnoreCase)
                && sym.Origin is FileOrigin fo)
                origins.Add(fo);
        return origins;
    }
}