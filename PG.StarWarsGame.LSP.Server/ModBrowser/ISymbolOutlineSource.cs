// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     One source of Mod Browser outlines (#383). What a source lists is its own - the index's
///     symbols, the localisation files, the campaigns - and every source answers in the same pages
///     and rows, so a client reads all of them one way.
/// </summary>
public interface ISymbolOutlineSource
{
    /// <summary>The keys of the outlines the source serves, in the order a sidebar lists them.</summary>
    IReadOnlyList<string> Outlines { get; }

    /// <summary>An outline's pages with their counts; none for an outline that is not the source's.</summary>
    IReadOnlyList<SymbolPageSummary> Pages(string outline);

    /// <summary>Whether a page is one of the source's.</summary>
    bool Owns(string page);

    /// <summary>One page of entries, or one relation of an entry, filtered and paged.</summary>
    GetSymbolPageResult Page(GetSymbolPageParams request);

    /// <summary>One entry, opened: its row and its relations.</summary>
    GetSymbolNodeResult Node(string page, string id);
}