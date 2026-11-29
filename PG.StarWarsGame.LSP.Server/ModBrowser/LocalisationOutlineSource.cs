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
///     key with how many of the file's languages hold a text for it.
/// </summary>
/// <remarks>
///     A projection of what the localisation services already answer: the files are the registry's,
///     the rows the row reader's, as the grid reads them - the file as it is on disk, credits files
///     included, which the translation index leaves out. Nothing is indexed for it. Only a file the
///     registry names is ever read: a page key comes from the client.
/// </remarks>
public sealed class LocalisationOutlineSource(
    ILocalisationProjectRegistry registry,
    ILocalisationRowReader reader,
    IFileHelper fileHelper,
    ILogger<LocalisationOutlineSource> logger)
    : ISymbolOutlineSource
{
    /// <summary>What a localisation page's key starts with; the file's path follows.</summary>
    public const string PagePrefix = "loc:";

    private static readonly string[] s_outlines = [SymbolOutlines.Localisation];

    // A file's entries, kept while the file and its registry entry stay as they were when it was
    // read. An outline, a page and an entry are asked for one after the other and each needs the
    // rows; a master text file runs to thousands of them.
    private readonly ConcurrentDictionary<string, Listing> _listings = new(StringComparer.OrdinalIgnoreCase);

    public IReadOnlyList<string> Outlines => s_outlines;

    public IReadOnlyList<SymbolPageSummary> Pages(string outline)
    {
        if (outline != SymbolOutlines.Localisation) return [];

        var projects = registry.Projects;
        foreach (var path in _listings.Keys)
            if (!projects.Any(p => string.Equals(p.FilePath, path, StringComparison.OrdinalIgnoreCase)))
                _listings.TryRemove(path, out _);
        return [.. projects.Select(p => new SymbolPageSummary(PageOf(p), Entries(p).Count))];
    }

    public bool Owns(string page)
    {
        return page.StartsWith(PagePrefix, StringComparison.Ordinal);
    }

    public GetSymbolPageResult Page(GetSymbolPageParams request)
    {
        // A key has no relations, so a relation of one lists nothing.
        if (request.Parent is not null || Project(request.Page) is not { } project)
            return new GetSymbolPageResult([], 0);
        return SymbolPageFilter.Apply(Entries(project), request, []);
    }

    public GetSymbolNodeResult Node(string page, string id)
    {
        if (Project(page) is not { } project) return new GetSymbolNodeResult(null, []);

        var entry = Entries(project).FirstOrDefault(r => string.Equals(r.Id, id, StringComparison.Ordinal));
        return new GetSymbolNodeResult(entry, []) { File = entry is null ? null : project.FilePath };
    }

    private static string PageOf(LocProjectInfo project)
    {
        return PagePrefix + project.FilePath;
    }

    // The registered file a page key names; null for a key that names any other path.
    private LocProjectInfo? Project(string page)
    {
        if (!Owns(page)) return null;

        var wanted = fileHelper.NormalizeUri(page[PagePrefix.Length..]);
        return registry.Projects.FirstOrDefault(p =>
            string.Equals(fileHelper.NormalizeUri(p.FilePath), wanted, StringComparison.OrdinalIgnoreCase));
    }

    private IReadOnlyList<SymbolRow> Entries(LocProjectInfo project)
    {
        var info = fileHelper.FileSystem.FileInfo.New(project.FilePath);
        if (!info.Exists)
        {
            _listings.TryRemove(project.FilePath, out _);
            return [];
        }

        var written = info.LastWriteTimeUtc;
        var length = info.Length;
        if (_listings.TryGetValue(project.FilePath, out var kept) && kept.Project == project &&
            kept.Written == written && kept.Length == length)
            return kept.Entries;

        var entries = Read(project);
        _listings[project.FilePath] = new Listing(project, written, length, entries);
        return entries;
    }

    // One entry per key, in file order. A blank spacer row has no key and is no entry; a key a
    // credits file repeats row after row is one entry, its first row's.
    private IReadOnlyList<SymbolRow> Read(LocProjectInfo project)
    {
        LocDocument document;
        try
        {
            document = reader.ReadFile(project.FilePath);
        }
        catch (Exception ex)
        {
            // The page stays, empty: the grid says why the file cannot be read when it is opened.
            logger.LogWarning(ex, "Mod Browser: localisation file '{Path}' could not be read", project.FilePath);
            return [];
        }

        var page = PageOf(project);
        var origin = "layer:" + project.Rank;
        var languages = document.Languages.Count;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var entries = new List<SymbolRow>();
        foreach (var row in document.Rows)
        {
            if (row.Key.Length == 0 || !seen.Add(row.Key)) continue;

            var filled = row.Values.Count(v => !string.IsNullOrWhiteSpace(v.Value));
            entries.Add(new SymbolRow(row.Key, row.Key, null, [], origin, project.ProjectName, [], page)
                { Value = filled + "/" + languages });
        }

        return entries;
    }

    private sealed record Listing(
        LocProjectInfo Project,
        DateTime Written,
        long Length,
        IReadOnlyList<SymbolRow> Entries);
}
