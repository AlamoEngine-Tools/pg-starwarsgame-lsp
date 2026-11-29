// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     Every outline the Mod Browser serves (#383): the sources in the order a sidebar lists their
///     outlines, and each request handed to the source that owns its outline or page.
/// </summary>
public sealed class ModBrowserOutlines(IEnumerable<ISymbolOutlineSource> sources)
{
    private readonly IReadOnlyList<ISymbolOutlineSource> _sources = [.. sources];

    /// <summary>Every outline's key, in source order.</summary>
    public IReadOnlyList<string> Keys => [.. _sources.SelectMany(s => s.Outlines)];

    /// <summary>An outline's pages with their counts; none for an outline no source serves.</summary>
    public IReadOnlyList<SymbolPageSummary> Pages(string outline)
    {
        return _sources.FirstOrDefault(s => s.Outlines.Contains(outline, StringComparer.Ordinal))?.Pages(outline) ?? [];
    }

    /// <summary>
    ///     One page, from the source that owns it; empty for a page no source owns. A relation is its
    ///     entry's, so the entry's page decides the source.
    /// </summary>
    public GetSymbolPageResult Page(GetSymbolPageParams request)
    {
        return Owner(request.Parent?.Page ?? request.Page)?.Page(request) ?? new GetSymbolPageResult([], 0);
    }

    /// <summary>One entry, from the source that owns its page; no entry for a page no source owns.</summary>
    public GetSymbolNodeResult Node(string page, string id)
    {
        return Owner(page)?.Node(page, id) ?? new GetSymbolNodeResult(null, []);
    }

    private ISymbolOutlineSource? Owner(string page)
    {
        return _sources.FirstOrDefault(s => s.Owns(page));
    }
}