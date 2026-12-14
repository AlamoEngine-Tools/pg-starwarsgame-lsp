// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     One source of Mod Browser outlines (#383). What a source lists is its own - the index's
///     symbols, the localisation files, the campaigns - and every source answers in the same pages
///     and rows, so a client reads all of them one way.
/// </summary>
public interface ISymbolOutlineSource
{
    /// <summary>The keys of the outlines the source serves; <see cref="SymbolOutlines.InOrder" /> orders them.</summary>
    IReadOnlyList<string> Outlines { get; }

    /// <summary>
    ///     The pages the source gives to entries (#497), each for the kind of entry it sits beneath -
    ///     an entry of this source's, or of another's. A relation that is not among them is a
    ///     reference.
    /// </summary>
    IReadOnlyList<DossierPage> DossierPages { get; }

    /// <summary>An outline's pages with their counts; none for an outline that is not the source's.</summary>
    IReadOnlyList<SymbolPageSummary> Pages(string outline);

    /// <summary>Whether a page is one of the source's.</summary>
    bool Owns(string page);

    /// <summary>One page of entries, or one relation of an entry, filtered and paged.</summary>
    GetSymbolPageResult Page(GetSymbolPageParams request);

    /// <summary>One entry, opened: its row and its relations.</summary>
    GetSymbolNodeResult Node(string page, string id);

    /// <summary>
    ///     What an entry binds on a path (#497): each kind it is of to itself, and what it stands for
    ///     besides; nothing for an entry the source does not list.
    /// </summary>
    IReadOnlyList<DossierBinding> Binds(string page, string id);

    /// <summary>
    ///     The preview page of one of the source's entries: its tiles on their grid. Null for an
    ///     entry the source has no page of its own for - the index's entries, which the index's
    ///     adapters preview, and every entry that only selects.
    /// </summary>
    /// <param name="page">The page the entry is listed on.</param>
    /// <param name="id">The entry's id.</param>
    /// <param name="saved">The layout the person saved for a page definition, by its id; null for none.</param>
    GetSymbolPreviewResult? Preview(string page, string id, Func<string, TileLayout?> saved)
    {
        return null;
    }
}

/// <summary>
///     What loads a script besides the objects whose tags name it (#497): the index's entries are
///     one source's, and what else attaches a script - a story's plots, a battle's - is another's.
/// </summary>
public interface IScriptLoaders
{
    /// <summary>The entries that load a script, by its file name; none for one nothing here attaches.</summary>
    IReadOnlyList<SymbolRow> LoadersOf(string scriptFile);
}

/// <summary>
///     What another source knows about the rows of a list (#497): the index lists a campaign, and the
///     story chain knows which faction it is played as. A row is described before its list is
///     searched and sorted, so what is said of it sorts and filters as the rest of the row does.
/// </summary>
public interface IRowFacts
{
    /// <summary>Whether the source has something to say about the rows of a page.</summary>
    bool Describes(string page);

    /// <summary>A row of such a page, with what the source knows of it.</summary>
    SymbolRow Describe(SymbolRow row);
}