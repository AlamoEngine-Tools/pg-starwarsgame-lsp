// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     Every outline the Mod Browser serves (#383): the sources in the order a sidebar lists their
///     outlines, and each request handed to the source that owns its outline or page. An entry's
///     pages (#497) are decided here, for the path the entry was reached on: every source's pages
///     are one set, so one source's page may sit beneath another's entry.
/// </summary>
public sealed class ModBrowserOutlines(IEnumerable<ISymbolOutlineSource> sources, DossierFilter filter)
{
    private readonly IReadOnlyList<ISymbolOutlineSource> _sources = [.. sources];

    /// <summary>
    ///     Every outline's key, as <see cref="SymbolOutlines.InOrder" /> lists them, whatever source serves
    ///     them; one it does not name stands after those, in source order.
    /// </summary>
    public IReadOnlyList<string> Keys
    {
        get
        {
            var served = _sources.SelectMany(s => s.Outlines).ToList();
            return [.. SymbolOutlines.InOrder.Where(served.Contains), .. served.Except(SymbolOutlines.InOrder)];
        }
    }

    /// <summary>An outline's pages with their counts; none for an outline no source serves.</summary>
    public IReadOnlyList<SymbolPageSummary> Pages(string outline)
    {
        return _sources.FirstOrDefault(s => s.Outlines.Contains(outline, StringComparer.Ordinal))?.Pages(outline) ?? [];
    }

    /// <summary>
    ///     One page, from the source that owns it; empty for a page no source owns. A relation is its
    ///     entry's, so the entry's page decides the source - unless it is a page of the entry's
    ///     dossier, which answers for the path asked for and lists nothing where an exclusion leaves
    ///     it out.
    /// </summary>
    public GetSymbolPageResult Page(GetSymbolPageParams request)
    {
        return DossierRows(request) ??
               Owner(request.Parent?.Page ?? request.Page)?.Page(request) ?? new GetSymbolPageResult([], 0);
    }

    // The rows of a page of a dossier, for its path; null for anything else - a list of an outline
    // or a reference, which is its entry's source's to answer.
    private GetSymbolPageResult? DossierRows(GetSymbolPageParams request)
    {
        if (request.Parent is not { } parent) return null;

        var steps = Steps(request.Path, parent.Page, parent.Id);
        var asked = PagesOf(steps[^1]).Where(p => p.Key == parent.Relation).ToList();
        if (asked.Count == 0) return null;

        var shown = DossierRules.Shown(asked, steps, filter);
        return SymbolPageFilter.Apply(shown.Count == 0 ? [] : shown[0].Rows(DossierRules.Bound(steps)), request, []);
    }

    /// <summary>
    ///     One entry, from the source that owns its page; no entry for a page no source owns. Of the
    ///     pages its source lists, those its path does not answer or an exclusion leaves out are left
    ///     out; a page another source adds comes first, counted. What is left besides is the entry's
    ///     references, as its source lists them.
    /// </summary>
    /// <param name="page">The page the entry is listed on.</param>
    /// <param name="id">The entry's id.</param>
    /// <param name="path">The entries above it in its dossier, root first; none when it is the root.</param>
    public GetSymbolNodeResult Node(string page, string id, IReadOnlyList<SymbolStep>? path = null)
    {
        var node = Owner(page)?.Node(page, id) ?? new GetSymbolNodeResult(null, []);
        if (node.Entry is null) return node;

        var steps = Steps(path, page, id);
        var pages = PagesOf(steps[^1]).ToList();
        if (pages.Count == 0) return node;

        var shown = DossierRules.Shown(pages, steps, filter);
        var bound = DossierRules.Bound(steps);
        // A page the entry's own source lists keeps the count and the reason that source gave it.
        var listed = node.Relations
            .Where(r => r.Role != SymbolRoles.Page || shown.Any(p => p.Key == r.Relation));
        var added = shown
            .Where(p => node.Relations.All(r => r.Relation != p.Key))
            .Select(p =>
            {
                var count = p.Rows(bound).Count;
                // A page the path answers with nothing is still the entry's: listed, with why it is empty.
                return new SymbolRelation(p.Key, count, count == 0 ? "none" : null)
                    { Role = p.Role, Lists = p.Lists, Part = p.IsPart, Inline = p.IsInline };
            });
        return node with { Relations = [.. added, .. listed] };
    }

    // A path down to an entry, each step with what its own source says it binds.
    private List<DossierStep> Steps(IReadOnlyList<SymbolStep>? above, string page, string id)
    {
        return
        [
            .. (above ?? []).Append(new SymbolStep(page, id))
            .Select(s => new DossierStep(s.Id, Owner(s.Page)?.Binds(s.Page, s.Id) ?? []))
        ];
    }

    // The pages an entry may have, whatever its path: those of a kind it is of.
    private IEnumerable<DossierPage> PagesOf(DossierStep entry)
    {
        var kinds = entry.Kinds.ToHashSet(StringComparer.OrdinalIgnoreCase);
        return _sources.SelectMany(s => s.DossierPages).Where(p => kinds.Contains(p.Kind));
    }

    private ISymbolOutlineSource? Owner(string page)
    {
        return _sources.FirstOrDefault(s => s.Owns(page));
    }

    /// <summary>
    ///     One entry's preview page, from the source that owns its page; null where that source has
    ///     none of its own for the entry.
    /// </summary>
    /// <param name="page">The page the entry is listed on.</param>
    /// <param name="id">The entry's id.</param>
    /// <param name="saved">The layout the person saved for a page definition, by its id; none without it.</param>
    public GetSymbolPreviewResult? Preview(string page, string id, Func<string, TileLayout?>? saved = null)
    {
        return Owner(page)?.Preview(page, id, saved ?? (_ => null));
    }
}