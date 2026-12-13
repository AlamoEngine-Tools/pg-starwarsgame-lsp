// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Concurrent;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.LSP.Localisation.Rows;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     The Localisation outline (#383, #386): the project's texts and its credits, each a list of the
///     languages its files hold.
/// </summary>
/// <remarks>
///     <para>
///         A projection of what the localisation services already answer: the files are the
///         registry's, the languages inside one the row reader's. Nothing is indexed for it. Only a file
///         the registry names is ever read or answered for: an id comes from the client.
///     </para>
///     <para>
///         A language is listed once, whatever number of files holds it, and holds those files beneath
///         it, the highest project's first. A file opens as the grid (#384). The keys in a file are the
///         grid's to show and are no entries.
///     </para>
///     <para>
///         A format that holds one language per file spreads one logical file over several, named
///         <c>&lt;file&gt;_&lt;LANGUAGE&gt;</c>. Such language siblings are ONE file here, named without
///         the language, as the grid opens them as one table with a column per language: each of their
///         languages holds that one file. A file with no sibling is itself.
///     </para>
/// </remarks>
public sealed class LocalisationOutlineSource(
    ILocalisationProjectRegistry registry,
    ILocalisationRowReader reader,
    IFileHelper fileHelper,
    IProjectLayerMap layers,
    IMessageCatalog messages,
    ILogger<LocalisationOutlineSource> logger)
    : ISymbolOutlineSource
{
    /// <summary>The languages of the project's texts.</summary>
    public const string TextList = "loc:text";

    /// <summary>The languages of the project's credits.</summary>
    public const string CreditsList = "loc:credits";

    /// <summary>The page every file is an entry of, by its path; no list of the outline.</summary>
    public const string FileEntries = "loc:files";

    /// <summary>The relation of a language that holds its files.</summary>
    public const string FilesRelation = "files";

    /// <summary>What a grid's key starts with; the path of the file or of the set follows.</summary>
    private const string GridPrefix = "loc:";

    /// <summary>The id of the row that holds the files whose languages are not known.</summary>
    private const string NoLanguage = "noLanguage";

    private static readonly string[] s_outlines = [SymbolOutlines.Localisation];

    // The languages inside a file, kept while the file stays as it was when it was read. An outline, a
    // list and an entry are asked for one after the other and each needs them; a master text file runs
    // to thousands of rows.
    private readonly ConcurrentDictionary<string, Read> _read = new(StringComparer.OrdinalIgnoreCase);

    public IReadOnlyList<string> Outlines => s_outlines;

    public IReadOnlyList<DossierPage> DossierPages => field ??=
        [new LanguageFiles(this, TextList), new LanguageFiles(this, CreditsList)];

    public IReadOnlyList<SymbolPageSummary> Pages(string outline)
    {
        return outline == SymbolOutlines.Localisation
            ?
            [
                new SymbolPageSummary(TextList, Languages(TextList).Count),
                new SymbolPageSummary(CreditsList, Languages(CreditsList).Count)
            ]
            : [];
    }

    public bool Owns(string page)
    {
        return page is TextList or CreditsList or FileEntries;
    }

    // A language is of the kind its list is; a file is of none a page sits beneath.
    public IReadOnlyList<DossierBinding> Binds(string page, string id)
    {
        return Language(page, id) is { } language ? [new DossierBinding(page, language.Id)] : [];
    }

    public GetSymbolPageResult Page(GetSymbolPageParams request)
    {
        // What a language holds is a page of its dossier, and a file has no relations.
        return request.Parent is null
            ? SymbolPageFilter.Apply([.. Languages(request.Page).Select(l => Row(request.Page, l))], request, [])
            : new GetSymbolPageResult([], 0);
    }

    public GetSymbolNodeResult Node(string page, string id)
    {
        if (page == FileEntries) return FileNode(id);
        if (Language(page, id) is not { } language) return new GetSymbolNodeResult(null, []);

        // One file opens in the language's place. With several there is no one grid to open: the
        // reader picks the file beneath the language.
        return new GetSymbolNodeResult(Row(page, language), [])
        {
            Open = new SymbolAction("open", language.Files.Count == 1 ? null : "severalFiles"),
            Opens = language.Files.Count == 1 ? new SymbolStep(FileEntries, language.Files[0].Path) : null
        };
    }

    // A file by its own path, or by the path of any file of its set.
    private GetSymbolNodeResult FileNode(string id)
    {
        var wanted = fileHelper.NormalizeUri(id);
        foreach (var file in Files())
        {
            var asked = file.Members.FirstOrDefault(m => Same(m.FilePath));
            if (asked is null && !Same(file.Path)) continue;

            var list = file.Category == LocCategory.Credits ? CreditsList : TextList;
            var languages = Languages(list).Where(l => l.Files.Any(f => f.Path == file.Path)).ToList();
            var under = languages.FirstOrDefault(l => asked?.Language is { } own && SameLanguage(l.Id, own)) ??
                        languages[0];
            return new GetSymbolNodeResult(Row(file), [])
            {
                File = (asked ?? file.Members[0]).FilePath,
                Actions = Actions(file),
                Grid = new SymbolGrid(GridPrefix + file.Path, [.. file.Members.Select(m => m.FilePath)], file.Name),
                ListedUnder = new SymbolStep(list, under.Id)
            };
        }

        return new GetSymbolNodeResult(null, []);

        bool Same(string path)
        {
            return string.Equals(fileHelper.NormalizeUri(path), wanted, StringComparison.OrdinalIgnoreCase);
        }
    }

    // What can be done to a file besides opening it. An export and a conversion write beside it, which a
    // dependency's folder is not for.
    private IReadOnlyList<SymbolAction> Actions(LocFile file)
    {
        var path = file.Members[0].FilePath;
        var compiled = path.EndsWith(".dat", StringComparison.OrdinalIgnoreCase);
        var foreign = LocalisationLayerGuard.ReadOnlyObjection(layers, fileHelper, path, messages) is null
            ? null
            : "dependency";
        return
        [
            new SymbolAction("openAsText", compiled ? "binary" : null),
            new SymbolAction("exportDat", compiled ? "alreadyDat" : foreign),
            new SymbolAction("convertFormat", foreign)
        ];
    }

    // The file of a set in a language; of a file that holds every language itself, that file.
    private static LocProjectInfo Member(LocFile file, string language)
    {
        return file.Members.FirstOrDefault(m => m.Language is { } own && SameLanguage(own, language)) ??
               file.Members[0];
    }

    private static bool SameLanguage(string one, string other)
    {
        return string.Equals(one, other, StringComparison.OrdinalIgnoreCase);
    }

    // A list's languages by name, each with its files; last the files whose languages are not known.
    private List<LanguageEntry> Languages(string list)
    {
        if (list is not (TextList or CreditsList)) return [];

        var files = Files().Where(f => f.Category == LocCategory.Credits == (list == CreditsList))
            .OrderByDescending(f => f.Members[0].Rank)
            .Select(f => (File: f, Languages: LanguagesOf(f))).ToList();
        var known = files.SelectMany(f => f.Languages).Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(l => l.ToUpperInvariant()).Order(StringComparer.Ordinal)
            .Select(l => new LanguageEntry(l, l,
                [.. files.Where(f => f.Languages.Contains(l, StringComparer.OrdinalIgnoreCase)).Select(f => f.File)]));
        var unknown = files.Where(f => f.Languages.Count == 0).Select(f => f.File).ToList();
        return
        [
            .. known,
            .. unknown.Count == 0
                ? Array.Empty<LanguageEntry>()
                : [new LanguageEntry(NoLanguage, messages.Format("ModBrowser_NoLanguage"), unknown)]
        ];
    }

    private LanguageEntry? Language(string list, string id)
    {
        return Languages(list).FirstOrDefault(l => SameLanguage(l.Id, id));
    }

    // A language's row names the files that hold it: of a set the one in this language, a name that two
    // projects share once.
    private static SymbolRow Row(string list, LanguageEntry language)
    {
        var first = language.Files[0].Members[0];
        return new SymbolRow(language.Id, language.Name, null, [], Origin(first), first.ProjectName, [], list)
        {
            Value = string.Join(", ", language.Files
                .Select(f => Member(f, language.Id).Label).Distinct(StringComparer.OrdinalIgnoreCase))
        };
    }

    private SymbolRow Row(LocFile file)
    {
        var first = file.Members[0];
        return new SymbolRow(file.Path, file.Name, null, [], Origin(first), first.ProjectName, [], FileEntries)
        {
            Value = string.Join(", ", LanguagesOf(file).Select(l => l.ToUpperInvariant()))
        };
    }

    private static string Origin(LocProjectInfo file)
    {
        return "layer:" + file.Rank;
    }

    // The registry's files in registry order: language siblings gathered into the one file they are, by
    // the rule the grid merges them by - same layer, same category, same folder, same name once the
    // language is taken out of it. A set of one is that file.
    private List<LocFile> Files()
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
                ? new LocFile(g.Members[0].FilePath, g.Members[0].Label, g.Members)
                // By language: the order the grid gives the set's columns.
                : new LocFile(g.Directory + g.Separator + g.Label, g.Label,
                    [.. g.Members.OrderBy(m => m.Language, StringComparer.OrdinalIgnoreCase)]))
        ];
    }

    // A file's name with its language taken out of it, and the folder it sits in; null for a file
    // that names no language, which holds every language itself and has no siblings - and for a credits
    // file, whose rows go by their place: two of them have no table in common to be opened as.
    private static (string Directory, char Separator, string Label)? SiblingName(LocProjectInfo project)
    {
        if (string.IsNullOrEmpty(project.Language) || project.Category == LocCategory.Credits) return null;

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

    // The languages a file holds, in its own order: what its members' names say, or what is inside one
    // that names none. None where that cannot be told.
    private IReadOnlyList<string> LanguagesOf(LocFile file)
    {
        return file.Members[0].Language is null
            ? Inside(file.Members[0].FilePath)
            : [.. file.Members.Select(m => m.Language!)];
    }

    private IReadOnlyList<string> Inside(string path)
    {
        var info = fileHelper.FileSystem.FileInfo.New(path);
        DateTime? written = info.Exists ? info.LastWriteTimeUtc : null;
        var length = info.Exists ? info.Length : 0;
        if (_read.TryGetValue(path, out var kept) && kept.Written == written && kept.Length == length)
            return kept.Languages;

        IReadOnlyList<string> languages = [];
        // A file that is gone has none; the grid says so when the file is opened.
        if (written is not null)
            try
            {
                languages = reader.ReadFile(path).Languages;
            }
            catch (Exception ex)
            {
                // The file stays listed: the grid says why it cannot be read.
                logger.LogWarning(ex, "Mod Browser: localisation file '{Path}' could not be read", path);
            }

        _read[path] = new Read(written, length, languages);
        return languages;
    }

    /// <summary>One file as the grid opens it: a file, or the language siblings of one logical file.</summary>
    /// <param name="Path">What it is looked up by: the file's path, or the set's without its language.</param>
    /// <param name="Name">What it is listed as.</param>
    /// <param name="Members">The files it is, by language.</param>
    private sealed record LocFile(string Path, string Name, IReadOnlyList<LocProjectInfo> Members)
    {
        public string Category => Members[0].Category;
    }

    /// <summary>A language of a list with the files that hold it, the highest project's first.</summary>
    private sealed record LanguageEntry(string Id, string Name, IReadOnlyList<LocFile> Files);

    /// <summary>What a file held when it was read; no write time for one that was not there.</summary>
    private sealed record Read(DateTime? Written, long Length, IReadOnlyList<string> Languages);

    /// <summary>A language's files, listed in its place.</summary>
    private sealed class LanguageFiles(LocalisationOutlineSource on, string list) : DossierPage
    {
        public override string Kind => list;
        public override string Key => FilesRelation;
        public override string Lists => FileEntries;
        public override bool IsInline => true;

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            return on.Language(list, bound[list]) is { } language
                ? [.. language.Files.Select(f => on.Row(f) with { File = Member(f, language.Id).FilePath })]
                : [];
        }
    }
}
