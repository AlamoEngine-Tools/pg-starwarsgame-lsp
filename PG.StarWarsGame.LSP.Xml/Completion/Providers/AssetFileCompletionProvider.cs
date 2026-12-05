// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Completion.Providers;

/// <summary>
///     Completes asset-file references (texture, model, audio, map) from the merged
///     <see cref="Core.Assets.IAssetFileIndex" />, filtered by the extensions allowed for the tag's
///     <see cref="ReferenceKind" /> and prefix-filtered against the token being typed.
/// </summary>
/// <summary>The asset files of a reference's kind, as the resolver lists them (#498).</summary>
public sealed class AssetFileCompletionProvider(IGameAssetResolver assets) : IXmlCompletionProvider
{
    public bool CanHandle(XmlTagDefinition tag)
    {
        return AllowedExtensions(tag.ReferenceKind) is not null;
    }

    public IReadOnlyList<ValueProposal> GetProposals(XmlTagDefinition tag, string partialValue, GameIndex index)
    {
        var extensions = AllowedExtensions(tag.ReferenceKind);
        if (extensions is null)
            return [];

        var partial = GamePaths.Forward(partialValue);
        var names = assets.Names;

        return extensions
            .SelectMany(names.Enumerate)
            .Where(path => Matches(path, partial))
            .Select(path =>
            {
                var slash = path.LastIndexOf('/');
                var fileName = slash >= 0 ? path[(slash + 1)..] : path;
                var isPacked = names.IsShipped(path);
                return new ValueProposal
                {
                    Label = fileName,
                    Detail = path,
                    Description = isPacked ? "packed" : null
                };
            })
            .ToList();
    }

    private static bool Matches(string path, string partial)
    {
        if (partial.Length == 0)
            return true;
        if (path.StartsWith(partial, StringComparison.OrdinalIgnoreCase))
            return true;

        var slash = path.LastIndexOf('/');
        var fileName = slash >= 0 ? path[(slash + 1)..] : path;
        return fileName.StartsWith(partial, StringComparison.OrdinalIgnoreCase);
    }

    // The same rules the existence check uses, so completion never offers a file it would then flag.
    private static IReadOnlyList<string>? AllowedExtensions(ReferenceKind kind)
    {
        return AssetKindRules.For(kind)?.AllowedExtensions;
    }
}