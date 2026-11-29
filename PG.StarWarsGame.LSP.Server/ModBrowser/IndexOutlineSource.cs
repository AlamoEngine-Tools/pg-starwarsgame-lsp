// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     The outlines the index answers (#270) - Game Data, Assets, Scripts, Schema - as one source
///     (#383): the catalog of the current index for the lists, the relations for an entry opened.
/// </summary>
public sealed class IndexOutlineSource(
    IGameIndexService index,
    ISchemaProvider schema,
    IVariantTagSource tags,
    IGameAssetResolver assets,
    IFileHelper fileHelper)
    : ISymbolOutlineSource
{
    private static readonly string[] s_outlines =
        [SymbolOutlines.GameData, SymbolOutlines.Assets, SymbolOutlines.Scripts, SymbolOutlines.Schema];

    public IReadOnlyList<string> Outlines => s_outlines;

    public IReadOnlyList<SymbolPageSummary> Pages(string outline)
    {
        return SymbolCatalog.For(index.Current, schema).Outline(outline);
    }

    public bool Owns(string page)
    {
        return SymbolCatalog.For(index.Current, schema).Has(page);
    }

    public GetSymbolPageResult Page(GetSymbolPageParams request)
    {
        var current = index.Current;
        var catalog = SymbolCatalog.For(current, schema);
        if (request.Parent is not { } parent) return catalog.Page(request);

        var rows = new SymbolRelations(current, schema, tags, catalog, ModelProxies.For(current, assets))
            .Rows(parent.Page, parent.Id, parent.Relation);
        return catalog.Filter(rows ?? [], request);
    }

    public GetSymbolNodeResult Node(string page, string id)
    {
        var current = index.Current;
        var catalog = SymbolCatalog.For(current, schema);
        return new SymbolRelations(current, schema, tags, catalog, ModelProxies.For(current, assets),
                EntryFiles.For(assets, fileHelper))
            .Node(page, id);
    }
}