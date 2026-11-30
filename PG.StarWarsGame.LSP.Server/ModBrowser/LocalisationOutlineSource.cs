// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Concurrent;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.LSP.Localisation.Rows;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     The Localisation outline (#383): a page per localisation file of the project, an entry per
///     key with how many of the page's languages hold a text for it.
/// </summary>
/// <remarks>
///     <para>
///         A projection of what the localisation services already answer: the files are the
///         registry's, the rows the row reader's, as the grid reads them - the file as it is on disk,
///         credits files included, which the translation index leaves out. Nothing is indexed for it.
///         Only a file the registry names is ever read: a page key comes from the client.
///     </para>
///     <para>
///         A format that holds one language per file spreads one logical file over several, named
///         <c>&lt;file&gt;_&lt;LANGUAGE&gt;</c>. Such language siblings are ONE page (#384), as the
///         grid opens them as one table with a column per language: the page is named for the file
///         without its language, lists every key of its files in the order the merged table has, and
///         counts coverage across the set's languages. A file with no sibling is its own page.
///     </para>
/// </remarks>
public sealed class LocalisationOutlineSource(
    ILocalisationProjectRegistry registry,
    ILocalisationRowReader reader,
    IFileHelper fileHelper,
    ILogger<LocalisationOutlineSource> logger)
    : ISymbolOutlineSource
{
    /// <summary>What a localisation page's key starts with; the path of the file or of the set follows.</summary>
    public const string PagePrefix = "loc:";

    private static readonly string[] s_outlines = [SymbolOutlines.Localisation];

    // A page's entries, kept while its files and their registry entries stay as they were when they
    // were read. An outline, a page and an entry are asked for one after the other and each needs
    // the rows; a master text file runs to thousands of them.
    private readonly ConcurrentDictionary<string, Listing> _listings = new(StringComparer.OrdinalIgnoreCase);

    public IReadOnlyList<string> Outlines => s_outlines;

    public IReadOnlyList<DossierPage> DossierPages => [];

    public IReadOnlyList<SymbolPageSummary> Pages(string outline)
    {
        if (outline != SymbolOutlines.Localisation) return [];

        var sets = Sets();
        foreach (var page in _listings.Keys)
            if (!sets.Any(s => string.Equals(s.Page, page, StringComparison.OrdinalIgnoreCase)))
                _listings.TryRemove(page, out _);
        return
        [
            .. sets.Select(s => new SymbolPageSummary(s.Page, Entries(s).Rows.Count)
                { Files = [.. s.Members.Select(m => m.FilePath)] })
        ];
    }

    public bool Owns(string page)
    {
        return page.StartsWith(PagePrefix, StringComparison.Ordinal);
    }

    // A key is of no kind a page is about, and stands for nothing else.
    public IReadOnlyList<DossierBinding> Binds(string page, string id)
    {
        return [];
    }

    public GetSymbolPageResult Page(GetSymbolPageParams request)
    {
        // A key has no relations, so a relation of one lists nothing.
        if (request.Parent is not null || Set(request.Page) is not { } set)
            return new GetSymbolPageResult([], 0);
        return SymbolPageFilter.Apply(Entries(set).Rows, request, []);
    }

    public GetSymbolNodeResult Node(string page, string id)
    {
        if (Set(page) is not { } set) return new GetSymbolNodeResult(null, []);

        var listing = Entries(set);
        var entry = listing.Rows.FirstOrDefault(r => string.Equals(r.Id, id, StringComparison.Ordinal));
        if (entry is null) return new GetSymbolNodeResult(null, []);

        // A key has no preview of its own: its page is the file's, where the grid shows it.
        return new GetSymbolNodeResult(entry, [])
            { File = listing.FileOf[entry.Id], Open = new SymbolAction("open", "noPreview") };
    }

    // The registry's files as pages, in registry order: language siblings gathered into the set
    // they are, by the rule the navigator groups them with - same layer, same category, same
    // folder, same name once the language is taken out of it. A set of one is that file.
    private List<FileSet> Sets()
    {
        var groups = new List<(string Label, char Separator, string Directory, List<LocProjectInfo> Members)>();
        var byName = new Dictionary<(int, string, string, string, string), int>();
        foreach (var project in registry.Projects)
        {
            if (SiblingName(project) is not { } name)
            {
                groups.Add((string.Empty, '/', string.Empty, [project]));
                continue;
            }

            var key = (project.Rank, project.ProjectName, project.Category,
                name.Directory.Length == 0 ? string.Empty : fileHelper.NormalizeUri(name.Directory).ToLowerInvariant(),
                name.Label);
            if (byName.TryGetValue(key, out var at))
            {
                groups[at].Members.Add(project);
                continue;
            }

            byName[key] = groups.Count;
            groups.Add((name.Label, name.Separator, name.Directory, [project]));
        }

        return
        [
            .. groups.Select(g => g.Members.Count == 1
                ? new FileSet(PagePrefix + g.Members[0].FilePath, g.Members)
                // By language: the order the grid gives the set's columns.
                : new FileSet(PagePrefix + g.Directory + g.Separator + g.Label,
                    [.. g.Members.OrderBy(m => m.Language, StringComparer.OrdinalIgnoreCase)]))
        ];
    }

    // A file's name with its language taken out of it, and the folder it sits in; null for a file
    // that names no language, which holds every language itself and has no siblings.
    private static (string Directory, char Separator, string Label)? SiblingName(LocProjectInfo project)
    {
        if (string.IsNullOrEmpty(project.Language)) return null;

        var path = project.FilePath;
        var at = Math.Max(path.LastIndexOf('/'), path.LastIndexOf('\\'));
        var dot = project.Label.LastIndexOf('.');
        var stem = dot < 0 ? project.Label : project.Label[..dot];
        var extension = dot < 0 ? string.Empty : project.Label[dot..];
        // Case-insensitively: the engine reads names either way, and older files are PascalCase.
        var suffix = "_" + project.Language;
        if (stem.EndsWith(suffix, StringComparison.OrdinalIgnoreCase)) stem = stem[..^suffix.Length];
        return (at < 0 ? string.Empty : path[..at], at < 0 ? '/' : path[at],
            (stem + extension).ToLowerInvariant());
    }

    // The set a page key names; null for a key that names anything the registry does not.
    private FileSet? Set(string page)
    {
        if (!Owns(page)) return null;

        var wanted = fileHelper.NormalizeUri(page[PagePrefix.Length..]);
        return Sets().FirstOrDefault(s => string.Equals(fileHelper.NormalizeUri(s.Page[PagePrefix.Length..]), wanted,
            StringComparison.OrdinalIgnoreCase));
    }

    private Listing Entries(FileSet set)
    {
        var files = fileHelper.FileSystem;
        var stamps = set.Members.Select(member =>
        {
            var info = files.FileInfo.New(member.FilePath);
            return info.Exists
                ? new Stamp(member, info.LastWriteTimeUtc, info.Length)
                : new Stamp(member, null, 0);
        }).ToList();

        if (_listings.TryGetValue(set.Page, out var kept) && kept.Stamps.SequenceEqual(stamps)) return kept;

        var listing = Read(set, stamps);
        _listings[set.Page] = listing;
        return listing;
    }

    // One entry per key, in first-seen order over the set's files - the order the grid's merged
    // table has. A blank spacer row has no key and is no entry; a key repeated - by a credits file
    // row after row, or across files - is one entry, and the first text a language has for it counts.
    private Listing Read(FileSet set, IReadOnlyList<Stamp> stamps)
    {
        var languages = new List<string>();
        var texts = new Dictionary<string, Dictionary<string, string>>(StringComparer.Ordinal);
        var fileOf = new Dictionary<string, string>(StringComparer.Ordinal);
        var order = new List<string>();
        foreach (var (member, written, _) in stamps)
        {
            // A file that is gone lists nothing; the grid says so when the page is opened.
            if (written is null) continue;

            LocDocument document;
            try
            {
                document = reader.ReadFile(member.FilePath);
            }
            catch (Exception ex)
            {
                // The page stays, without this file's keys: the grid says why it cannot be read.
                logger.LogWarning(ex, "Mod Browser: localisation file '{Path}' could not be read", member.FilePath);
                continue;
            }

            foreach (var language in document.Languages)
                if (!languages.Contains(language, StringComparer.OrdinalIgnoreCase))
                    languages.Add(language);
            foreach (var row in document.Rows)
            {
                if (row.Key.Length == 0) continue;

                if (!texts.TryGetValue(row.Key, out var known))
                {
                    texts[row.Key] = known = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                    fileOf[row.Key] = member.FilePath;
                    order.Add(row.Key);
                }

                foreach (var value in row.Values) known.TryAdd(value.Language, value.Value);
            }
        }

        var origin = "layer:" + set.Members[0].Rank;
        var originName = set.Members[0].ProjectName;
        var rows = order.Select(key => new SymbolRow(key, key, null, [], origin, originName, [], set.Page)
        {
            Value = languages.Count(l => !string.IsNullOrWhiteSpace(texts[key].GetValueOrDefault(l)))
                    + "/" + languages.Count
        }).ToList();

        return new Listing(stamps, rows, fileOf);
    }

    /// <summary>A page's files: one file, or the language siblings of one logical file.</summary>
    private sealed record FileSet(string Page, IReadOnlyList<LocProjectInfo> Members);

    /// <summary>A file as it was when it was read; no write time for one that was not there.</summary>
    private sealed record Stamp(LocProjectInfo Project, DateTime? Written, long Length);

    private sealed record Listing(
        IReadOnlyList<Stamp> Stamps,
        IReadOnlyList<SymbolRow> Rows,
        IReadOnlyDictionary<string, string> FileOf);
}
