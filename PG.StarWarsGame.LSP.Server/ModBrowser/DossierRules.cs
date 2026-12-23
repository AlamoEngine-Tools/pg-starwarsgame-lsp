// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     What an entry binds on a path (#497): a kind, to the entry that is of it. An entry binds each
///     kind it is of to itself; one that stands for others binds theirs to them - a story its
///     campaign and its faction.
/// </summary>
/// <param name="Kind">
///     What an entry behaves as: its type, and for a game object each kind the schema says it is -
///     never the element it is declared with.
/// </param>
/// <param name="Id">The entry the kind is bound to.</param>
/// <param name="Self">
///     Whether the entry that binds it is of the kind itself. False for what it stands for besides:
///     the binding then says nothing about what the entry is, whatever name the two share.
/// </param>
public sealed record DossierBinding(string Kind, string Id, bool Self = true);

/// <summary>One entry of a path, with what it binds.</summary>
/// <param name="Id">The entry's id.</param>
/// <param name="Binds">What it binds: the kinds it is of, and what it stands for besides.</param>
// ReSharper disable once NotAccessedPositionalProperty.Global - names the step in a failed test's message.
public sealed record DossierStep(string Id, IReadOnlyList<DossierBinding> Binds)
{
    /// <summary>The kinds the entry is of itself.</summary>
    public IEnumerable<string> Kinds => Binds.Where(b => b.Self).Select(b => b.Kind);
}

/// <summary>
///     A relation of an entry (#497). An entry reached from a list or from a reference is the root of
///     a dossier, and every relation it or an entry below it has is one of two things - which one is
///     the class the relation derives from, so none can be neither.
/// </summary>
public interface IDossierRelation
{
    /// <summary>The relation's key: <c>animations</c>, <c>referencedBy</c> and the rest.</summary>
    string Key { get; }

    /// <summary><see cref="SymbolRoles.Page" /> or <see cref="SymbolRoles.Reference" />.</summary>
    string Role { get; }

    /// <summary>
    ///     The list the relation's rows are rows of: the page that lists their kind at the top -
    ///     <c>xml:TradeRoute</c>, <c>models</c> - or, for a kind no list holds at the top, the key of
    ///     that kind's own list - <c>events</c>, <c>flags</c>. Null for rows of several kinds. The
    ///     relation shows the columns of the list it names, so a kind's rows look alike wherever they
    ///     are listed.
    /// </summary>
    string? Lists { get; }

    /// <summary>
    ///     Whether the relation's rows are listed in its place: directly beneath its entry, with no
    ///     node of the relation between.
    /// </summary>
    bool IsInline { get; }
}

/// <summary>
///     A page of a dossier: a relation an entry of one kind has while the path it was reached on can
///     answer it. What it lists is the dossier's own, so its rows stay on the path.
/// </summary>
public abstract class DossierPage : IDossierRelation
{
    /// <summary>The kind of entry the page sits beneath.</summary>
    public abstract string Kind { get; }

    public abstract string Key { get; }

    public abstract string? Lists { get; }

    /// <summary>
    ///     The kinds the path must hold besides the entry's own, for the page to have an answer. Only a
    ///     page that means nothing outside a context names one, such as a planet's starting forces.
    /// </summary>
    public virtual IReadOnlyList<string> About => [];

    /// <summary>
    ///     Whether the page is a part of its entry: it holds one entry, shown in the page's place
    ///     rather than as a list of one.
    /// </summary>
    public virtual bool IsPart => false;

    public virtual bool IsInline => false;

    public string Role => SymbolRoles.Page;

    /// <summary>What the page lists, filtered by everything the path holds; none where it has no answer.</summary>
    /// <param name="bound">What the path holds down to the page's entry, each kind to its entry.</param>
    public abstract IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound);
}

/// <summary>
///     A reference: a relation that leads from an entry to others, each the root of a dossier of its
///     own. It is asked with its entry and nothing else, so no path can change what it lists.
/// </summary>
public abstract class DossierReference : IDossierRelation
{
    public abstract string Key { get; }

    public abstract string? Lists { get; }

    public string Role => SymbolRoles.Reference;

    public virtual bool IsInline => false;

    /// <summary>What the reference lists for an entry.</summary>
    public abstract IReadOnlyList<SymbolRow> Rows(SymbolRow entry);
}

/// <summary>
///     A page one dossier leaves out although its path could answer it. The tree is recursive, so a
///     page is never left out for its kind being on the path: only an exclusion leaves one out, and
///     it says why.
/// </summary>
public sealed record DossierExclusion
{
    /// <param name="root">The kind of the dossier's root.</param>
    /// <param name="node">The kind of the entry the page would sit beneath.</param>
    /// <param name="key">The page's key.</param>
    /// <param name="reason">Why the dossier leaves the page out; required.</param>
    public DossierExclusion(string root, string node, string key, string reason)
    {
        if (string.IsNullOrWhiteSpace(reason))
            throw new ArgumentException(
                $"The exclusion of page '{key}' beneath '{node}' in the dossier of '{root}' states no reason.",
                nameof(reason));
        (Root, Node, Key, Reason) = (root, node, key, reason);
    }

    public string Root { get; }
    public string Node { get; }
    public string Key { get; }

    // ReSharper disable once UnusedAutoPropertyAccessor.Global - required, for the next reader; nothing reads it back.
    public string Reason { get; }
}

/// <summary>
///     The pages dossiers leave out. Every page a path can answer is shown unless an exclusion names
///     it, so a dossier with none needs no definition.
/// </summary>
public sealed class DossierFilter(IEnumerable<DossierExclusion> exclusions)
{
    private readonly IReadOnlyList<DossierExclusion> _exclusions = [.. exclusions];

    /// <summary>The filter that leaves nothing out.</summary>
    public static DossierFilter None { get; } = new([]);

    /// <summary>Whether a dossier whose root is of one of the kinds leaves the page out.</summary>
    public bool Excludes(IEnumerable<string> rootKinds, DossierPage page)
    {
        return _exclusions.Any(e =>
            string.Equals(e.Node, page.Kind, StringComparison.OrdinalIgnoreCase) &&
            string.Equals(e.Key, page.Key, StringComparison.Ordinal) &&
            rootKinds.Contains(e.Root, StringComparer.OrdinalIgnoreCase));
    }
}

/// <summary>
///     The rules of the Mod Browser's tree (#497). Each entry picked below a dossier's root binds its
///     kinds; what the path binds is the context every page beneath filters its rows by. A page shows
///     while the path holds everything the page is about, unless an exclusion leaves it out. The tree
///     is recursive: no page is cut because the kind its rows are of is on the path already, and the
///     rail stops it at a depth of its own. A reference is under no rule.
/// </summary>
public static class DossierRules
{
    /// <summary>
    ///     What a path holds: each kind, to the nearest entry that binds it - the last on the path.
    ///     Kinds are compared without case.
    /// </summary>
    /// <param name="path">The entries from the dossier's root down, root first.</param>
    public static IReadOnlyDictionary<string, string> Bound(IReadOnlyList<DossierStep> path)
    {
        var bound = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var binding in path.SelectMany(step => step.Binds))
            bound[binding.Kind] = binding.Id;
        return bound;
    }

    /// <summary>
    ///     The pages the last entry of a path shows, in the order given: those of a kind the entry is
    ///     of, that the path answers, and that the dossier's filter does not leave out.
    /// </summary>
    /// <param name="pages">Every page there is.</param>
    /// <param name="path">The entries from the dossier's root down to the entry, root first.</param>
    /// <param name="filter">The pages dossiers leave out.</param>
    public static IReadOnlyList<DossierPage> Shown(IEnumerable<DossierPage> pages, IReadOnlyList<DossierStep> path,
        DossierFilter filter)
    {
        if (path.Count == 0) return [];

        var bound = Bound(path);
        var kinds = path[^1].Kinds.ToHashSet(StringComparer.OrdinalIgnoreCase);
        var rootKinds = path[0].Kinds.ToList();
        return
        [
            .. pages.Where(p => kinds.Contains(p.Kind) &&
                                p.About.All(bound.ContainsKey) &&
                                !filter.Excludes(rootKinds, p))
        ];
    }
}
