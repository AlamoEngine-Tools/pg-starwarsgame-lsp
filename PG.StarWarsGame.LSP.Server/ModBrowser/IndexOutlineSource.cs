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
    IFileHelper fileHelper,
    IEnumerable<IScriptLoaders> scriptLoaders,
    IEnumerable<IRowFacts> rowFacts)
    : ISymbolOutlineSource
{
    private const string XmlPrefix = "xml:";

    private static readonly string[] s_outlines =
        [SymbolOutlines.GameData, SymbolOutlines.Assets, SymbolOutlines.Scripts, SymbolOutlines.Schema];

    public IReadOnlyList<string> Outlines => s_outlines;

    public IReadOnlyList<DossierPage> DossierPages => field ??= SymbolRelations.PagesOver(Relations);

    public IReadOnlyList<SymbolPageSummary> Pages(string outline)
    {
        return SymbolCatalog.For(index.Current, assets.Names, schema).Outline(outline);
    }

    public bool Owns(string page)
    {
        return SymbolCatalog.For(index.Current, assets.Names, schema).Has(page);
    }

    public GetSymbolPageResult Page(GetSymbolPageParams request)
    {
        var current = index.Current;
        var catalog = SymbolCatalog.For(current, assets.Names, schema);
        if (request.Parent is not { } parent)
        {
            // A list another source knows more of is described row by row first, then searched,
            // sorted and cut as every list is.
            var facts = rowFacts.Where(f => f.Describes(request.Page)).ToList();
            return facts.Count == 0
                ? catalog.Page(request)
                : catalog.Filter(
                    [.. catalog.Rows(request.Page).Select(row => facts.Aggregate(row, (r, f) => f.Describe(r)))],
                    request);
        }

        var rows = Relations().Rows(parent.Page, parent.Id, parent.Relation);
        return catalog.Filter(rows ?? [], request);
    }

    public GetSymbolNodeResult Node(string page, string id)
    {
        return Relations().Node(page, id);
    }

    // The relations of the index as it is now: asked afresh by every request, and by a page each
    // time it is asked on a path.
    private SymbolRelations Relations()
    {
        var current = index.Current;
        var catalog = SymbolCatalog.For(current, assets.Names, schema);
        return new SymbolRelations(current, schema, tags, catalog, assets.Names, ModelProxies.For(current, assets),
            EntryFiles.For(assets, fileHelper), script => scriptLoaders.SelectMany(l => l.LoadersOf(script)),
            EntryFiles.InMegaTexture(assets));
    }

    public IReadOnlyList<DossierBinding> Binds(string page, string id)
    {
        if (SymbolCatalog.For(index.Current, assets.Names, schema).Find(page, id) is not { } row) return [];

        // An XML entry is of its type, and a game object of each kind the schema says it behaves
        // as; an asset, a script and a schema element are of the page that lists them.
        var kinds = page.StartsWith(XmlPrefix, StringComparison.Ordinal)
            ? row.Kinds.Prepend(row.Type ?? page[XmlPrefix.Length..])
            : [row.Page ?? page];
        // To the id as asked for - a row is found by its id or its name - so the entry is of the
        // kinds it binds whichever of the two it was asked by.
        return [.. kinds.Select(kind => new DossierBinding(kind, id))];
    }
}
