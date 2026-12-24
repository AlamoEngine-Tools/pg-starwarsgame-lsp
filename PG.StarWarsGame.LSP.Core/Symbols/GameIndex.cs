// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Concurrent;
using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Localisation;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Core.Symbols;

public sealed record GameIndex(
    BaselineIndex Baseline,
    ImmutableDictionary<string, DocumentIndex> Documents,
    ImmutableDictionary<string, ImmutableArray<GameSymbol>> WorkspaceDefinitions,
    ImmutableDictionary<string, ImmutableArray<GameReference>> WorkspaceReferences
)
{
    /// <summary>
    ///     Separates the owning object's id from the symbol's own name in an owner-scoped symbol id
    ///     (<c>MY_UNIT$Medic_Healing</c>), as written by the ability symbol pass.
    /// </summary>
    public const char OwnerScopeSeparator = '$';

    public static readonly GameIndex Empty = new(
        BaselineIndex.Empty,
        ImmutableDictionary.Create<string, DocumentIndex>(DocumentUris.Comparer),
        ImmutableDictionary.Create<string, ImmutableArray<GameSymbol>>(StringComparer.OrdinalIgnoreCase),
        ImmutableDictionary.Create<string, ImmutableArray<GameReference>>(StringComparer.OrdinalIgnoreCase));

    // Memoization fields for the computed members below. The custom copy constructor deliberately
    // does NOT copy them: a `with` mutation produces a copy that must recompute against its own
    // (possibly changed) dictionaries. -1 marks LeafLayerRank as not-yet-computed (ranks are >= 0).
    // ReSharper disable once ReplaceWithFieldKeyword - reset by the copy constructor, out of a field keyword's reach.
    private ImmutableDictionary<string, ImmutableArray<GroupMembership>>? _allGroupMemberships;

    // What consumers derive from this snapshot and keep beside it (#311): a symbol catalog, a bone
    // resolver, a projectile list. Created on first use, never copied by `with`, so it dies with
    // the snapshot - which is what a per-index cache means. Lazy per key, so parallel first callers
    // run a factory once.
    private ConcurrentDictionary<string, Lazy<object>>? _derived;
    private ImmutableHashSet<string>? _indexedTypeNames;

    // ReSharper disable once ReplaceWithFieldKeyword - reset to -1 by the copy constructor, out of a field keyword's reach.
    private int _leafLayerRank = -1;
    private ImmutableDictionary<string, ImmutableArray<GameSymbol>>? _ownerScopedByBareName;

    // Replaces the compiler-synthesised copy constructor used by `with` expressions. Every
    // property must be copied here - add new properties to this list when extending the record.
    // NOTE: field initializers do NOT run in a user-defined record copy constructor, so the
    // LeafLayerRank sentinel must be reset explicitly (the group-memberships cache defaults to
    // null, which is already "not computed").
    private GameIndex(GameIndex original)
    {
        _leafLayerRank = -1;
        _ownerScopedByBareName = null;
        _indexedTypeNames = null;
        _derived = null;
        Baseline = original.Baseline;
        Documents = original.Documents;
        WorkspaceDefinitions = original.WorkspaceDefinitions;
        WorkspaceReferences = original.WorkspaceReferences;
        WorkspaceLuaVariables = original.WorkspaceLuaVariables;
        WorkspaceGroupMemberships = original.WorkspaceGroupMemberships;
        WorkspaceNameHashes = original.WorkspaceNameHashes;
        BaselineNameHashes = original.BaselineNameHashes;
        Localisation = original.Localisation;
        AssetFiles = original.AssetFiles;
        ModelBones = original.ModelBones;
        ModelTextures = original.ModelTextures;
        ParticleSystems = original.ParticleSystems;
        ModelProxies = original.ModelProxies;
        ModelParts = original.ModelParts;
        WorkspaceDynamicEnumValues = original.WorkspaceDynamicEnumValues;
        WorkspaceEnumValueDefinitions = original.WorkspaceEnumValueDefinitions;
        LoadOrder = original.LoadOrder;
    }

    /// <summary>How many things consumers have derived from this snapshot so far - the status report's number.</summary>
    public int DerivedCount => _derived?.Count ?? 0;

    /// <summary>
    ///     The thing <paramref name="key" /> names, derived from this snapshot by
    ///     <paramref name="factory" /> on the first call and kept beside it for every later one. A
    ///     key names one kind of thing - the type the first caller asked for is the type every caller
    ///     gets. A <c>with</c> copy starts with none, since it is a different snapshot.
    /// </summary>
    public T Derived<T>(string key, Func<GameIndex, T> factory) where T : class
    {
        var derived = _derived ?? Interlocked.CompareExchange(ref _derived,
            new ConcurrentDictionary<string, Lazy<object>>(StringComparer.Ordinal), null) ?? _derived;
        var lazy = derived.GetOrAdd(key,
            _ => new Lazy<object>(() => factory(this), LazyThreadSafetyMode.ExecutionAndPublication));
        return (T)lazy.Value;
    }

    /// <summary>Whether <paramref name="key" /> has been derived from this snapshot already - without deriving it.</summary>
    public bool HasDerived(string key)
    {
        return _derived is { } derived && derived.TryGetValue(key, out var lazy) && lazy.IsValueCreated;
    }

    // WorkspaceDefinitions and WorkspaceReferences are keyed by game object Name, which
    // the engine resolves case-insensitively. Use OrdinalIgnoreCase so "X-wing" and
    // "X-Wing" always refer to the same slot. Documents is keyed by canonical URI and takes
    // DocumentUris.Comparer for the same reason: the URI keeps the file's real case now, so an
    // ordinal dictionary would hold one file under two keys - a lookup that misses rather than
    // fails, which is the whole hazard of folding in the value instead of the comparison.
    /// <summary>
    ///     The documents, always keyed by <see cref="DocumentUris.Comparer" /> whatever the caller
    ///     passed in.
    /// </summary>
    /// <remarks>
    ///     Enforced rather than assumed. Every construction site would otherwise have to remember,
    ///     and forgetting produces a dictionary that holds one file under two spellings and answers
    ///     "not indexed" for the other - a miss, not a failure, which is exactly the class of bug
    ///     that keeping the fold in the value used to hide. <c>WithComparers</c> is a no-op when the
    ///     comparer already matches.
    /// </remarks>
    public ImmutableDictionary<string, DocumentIndex> Documents { get; init; } =
        Documents.WithComparers(DocumentUris.Comparer);

    /// <summary>
    ///     The globals the workspace's scripts assign at their top level
    ///     (<see cref="GameSymbolKind.LuaVariable" />), by name, compared with its case as Lua does. Kept
    ///     apart from <see cref="WorkspaceDefinitions" />: a script's variable means nothing to a name in
    ///     the data, and one named as an object would hide it there.
    /// </summary>
    public ImmutableDictionary<string, ImmutableArray<GameSymbol>> WorkspaceLuaVariables { get; init; } =
        ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty;

    /// <summary>
    ///     Group memberships aggregated across all workspace documents. Keyed case-insensitively by
    ///     <see cref="GroupMembership.GroupKey" />. Multiple <see cref="GroupMembership" /> entries under
    ///     the same key represent all objects that belong to that reference group.
    /// </summary>
    public ImmutableDictionary<string, ImmutableArray<GroupMembership>> WorkspaceGroupMemberships { get; init; } =
        ImmutableDictionary.Create<string, ImmutableArray<GroupMembership>>(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    ///     Workspace game objects by the hash the engine files them under (<see cref="IObjectNameHash" />),
    ///     kept by the same per-document deltas as <see cref="WorkspaceDefinitions" /> - a name is
    ///     hashed once, when it enters the index. Empty when the index service was given no hash.
    /// </summary>
    public ImmutableDictionary<uint, ImmutableArray<GameSymbol>> WorkspaceNameHashes { get; init; } =
        ImmutableDictionary<uint, ImmutableArray<GameSymbol>>.Empty;

    /// <summary>The shipped game objects by name hash, built once when the baseline is applied.</summary>
    public ImmutableDictionary<uint, ImmutableArray<GameSymbol>> BaselineNameHashes { get; init; } =
        ImmutableDictionary<uint, ImmutableArray<GameSymbol>>.Empty;

    /// <summary>
    ///     The files the game loads and in which order, from the last metafile scan. Decides which
    ///     shipped definitions count and which of two definitions of one name wins.
    /// </summary>
    public LoadOrder LoadOrder { get; init; } = LoadOrder.Unknown;

    /// <summary>
    ///     The shipped definitions the game loads under <see cref="LoadOrder" />. Every lookup reads the
    ///     baseline through this, never through <see cref="BaselineIndex.Symbols" />. By id, one entry
    ///     per type that defines the id and case folded, as <see cref="WorkspaceDefinitions" /> keeps a
    ///     mod's.
    /// </summary>
    public ImmutableDictionary<string, ImmutableArray<GameSymbol>> ShippedSymbols => LoadOrder.VisibleOf(Baseline);

    /// <summary>Every loaded shipped definition, whatever its id and type.</summary>
    public IEnumerable<GameSymbol> AllShippedSymbols => ShippedSymbols.Values.SelectMany(s => s);

    /// <summary>
    ///     Merged (baseline + workspace) localisation key set. Used by
    ///     <c>LocalisationKeyExistenceHandler</c> and <c>LocalisationKeyCompletionProvider</c>.
    /// </summary>
    public ILocalisationIndex Localisation { get; init; } = EmptyLocalisationIndex.Instance;

    /// <summary>
    ///     Merged (baseline + workspace) asset-file catalog: the listing <see cref="IGameAssetResolver" />
    ///     reads. The checks and completions of <c>textureFile</c>, <c>modelFile</c>, <c>audioFile</c>
    ///     and <c>mapFile</c> references ask the resolver, never this.
    /// </summary>
    public IAssetFileIndex AssetFiles { get; init; } = EmptyAssetFileIndex.Instance;

    /// <summary>
    ///     Merged (baseline + workspace) bone-name catalog, keyed by the bare lowercased <c>.alo</c>
    ///     file name (<see cref="ModelBoneKey" />). Used by <c>BoneNameCompletionHelper</c> to complete
    ///     <c>boneName</c> references against the model(s) referenced by sibling model tags.
    /// </summary>
    public ImmutableDictionary<string, ImmutableArray<string>> ModelBones { get; init; } =
        ImmutableDictionary.Create<string, ImmutableArray<string>>(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    ///     Merged (baseline + workspace) catalog of the texture names each <c>.alo</c> carries
    ///     INSIDE itself, keyed like <see cref="ModelBones" />.
    /// </summary>
    /// <remarks>
    ///     An empty entry means "this model names no textures"; a MISSING entry means the catalog
    ///     has never seen the model, and the caller must open it rather than report its textures
    ///     as absent. Conflating the two would turn every unscanned model into a silent pass.
    /// </remarks>
    public ImmutableDictionary<string, ImmutableArray<string>> ModelTextures { get; init; } =
        ImmutableDictionary.Create<string, ImmutableArray<string>>(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    ///     Merged (baseline + workspace) set of the <c>.alo</c> files that are particle systems, keyed
    ///     like <see cref="ModelBones" /> (#270). Models and particle systems share the extension; the
    ///     catalog scan tells them apart from the root chunk. An <c>.alo</c> missing here is a model,
    ///     or one no scan has seen.
    /// </summary>
    public ImmutableHashSet<string> ParticleSystems { get; init; } =
        ImmutableHashSet.Create<string>(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    ///     Merged (baseline + workspace) catalog of the particle names each model's proxies carry, as
    ///     the file spells them, keyed like <see cref="ModelBones" /> (#270). What lets a particle
    ///     system name the models that carry it without opening every model.
    /// </summary>
    public ImmutableDictionary<string, ImmutableArray<string>> ModelProxies { get; init; } =
        ImmutableDictionary.Create<string, ImmutableArray<string>>(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    ///     Merged (baseline and workspace) catalog of each model's meshes and proxies with whether the
    ///     file marks each visible and whether a mesh is drawn as a surface, keyed like
    ///     <see cref="ModelBones" /> (#449). A model missing here has unknown parts - never scanned, or
    ///     from a baseline built before the field - and a rule about its parts says nothing.
    /// </summary>
    public ImmutableDictionary<string, ImmutableArray<ModelPart>> ModelParts { get; init; } =
        ImmutableDictionary.Create<string, ImmutableArray<ModelPart>>(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    ///     Dynamic enum values discovered by scanning the workspace XML enum files - values the mod has
    ///     added or overridden beyond the shipped baseline. Keyed case-insensitively by enum name
    ///     (e.g. <c>SurfaceFXTriggerType</c>). Unioned with <see cref="BaselineIndex.DynamicEnumValues" />
    ///     by <c>NamedEnumValueHandlerBase</c> so workspace-defined values are never flagged as unknown.
    /// </summary>
    public ImmutableDictionary<string, ImmutableArray<string>> WorkspaceDynamicEnumValues { get; init; } =
        ImmutableDictionary.Create<string, ImmutableArray<string>>(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    ///     File origins for individual values in workspace-defined <see cref="Schema.EnumKind.DynamicXml" /> enum
    ///     files. Outer key: enum name (case-insensitive, e.g. <c>SurfaceFXTriggerType</c>).
    ///     Inner key: value name (case-insensitive). Used by go-to-definition on enum-value references.
    /// </summary>
    public ImmutableDictionary<string, ImmutableDictionary<string, FileOrigin>> WorkspaceEnumValueDefinitions
    {
        get;
        init;
    } =
        ImmutableDictionary.Create<string, ImmutableDictionary<string, FileOrigin>>(
            StringComparer.OrdinalIgnoreCase);

    /// <summary>
    ///     Merged (baseline + workspace) group memberships. Prefer this over
    ///     <see cref="WorkspaceGroupMemberships" /> in LSP handlers so shipped-game members are included
    ///     alongside mod-workspace members when resolving group keys.
    /// </summary>
    public ImmutableDictionary<string, ImmutableArray<GroupMembership>> AllGroupMemberships =>
        _allGroupMemberships ??= ComputeAllGroupMemberships();

    // The highest LayerRank among all indexed documents; 0 when no documents exist. Memoized -
    // callers use it per symbol in loops (IsLeafOwned, shadow facts) and the record is immutable.
    public int LeafLayerRank
    {
        get
        {
            var rank = _leafLayerRank;
            if (rank >= 0) return rank;
            return _leafLayerRank = Documents.Count == 0 ? 0 : Documents.Values.Max(d => d.LayerRank);
        }
    }

    /// <summary>
    ///     Every type name the index holds at least one instance of, across baseline and workspace.
    ///     A type the schema declares but that appears nowhere here is not indexed AT ALL, which is a
    ///     different answer from "this name is missing" - see
    ///     <see cref="Diagnostics.DiagnosticIds.ReferenceTypeNotIndexed" />.
    /// </summary>
    /// <remarks>
    ///     Computed once for the index rather than per diagnostic: the unresolved-reference handler
    ///     asks this for every failed reference in the document, and the answer is a property of the
    ///     whole index. Memoized the way <see cref="AllGroupMemberships" /> is, so a <c>with</c>
    ///     mutation recomputes against its own dictionaries instead of inheriting a stale set.
    /// </remarks>
    public IReadOnlySet<string> IndexedTypeNames => _indexedTypeNames ??= ComputeIndexedTypeNames();

    /// <summary>
    ///     Whether a symbol is in the engine's name-hashed object table. Only game objects are:
    ///     factions, SFX events, hardpoints and the rest are kept by managers of their own.
    /// </summary>
    public static bool IsNameHashedObject(GameSymbol symbol)
    {
        return symbol.Kind == GameSymbolKind.XmlObject &&
               string.Equals(symbol.TypeName, GameTypeNames.GameObjectType, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    ///     The game objects - workspace and shipped - whose DIFFERENT names share
    ///     <paramref name="hash" /> with <paramref name="symbol" />, one per name. The same name in
    ///     another case or layer is one name to the engine, so it is never in the answer.
    /// </summary>
    public IReadOnlyList<GameSymbol> SharingNameHash(GameSymbol symbol, uint hash)
    {
        var byName = new Dictionary<string, GameSymbol>(StringComparer.OrdinalIgnoreCase) { [symbol.Id] = symbol };
        var others = new List<GameSymbol>();
        var shipped = ShippedSymbols;
        foreach (var table in (ImmutableDictionary<uint, ImmutableArray<GameSymbol>>[])
                 [WorkspaceNameHashes, BaselineNameHashes])
        {
            if (!table.TryGetValue(hash, out var named)) continue;
            foreach (var other in named)
                if ((ReferenceEquals(table, WorkspaceNameHashes) ||
                     (shipped.TryGetValue(other.Id, out var loaded) && loaded.Contains(other))) &&
                    byName.TryAdd(other.Id, other))
                    others.Add(other);
        }

        return others;
    }

    private ImmutableHashSet<string> ComputeIndexedTypeNames()
    {
        var builder = ImmutableHashSet.CreateBuilder<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var symbol in AllShippedSymbols)
            if (symbol.TypeName is { } baselineType)
                builder.Add(baselineType);
        foreach (var symbols in WorkspaceDefinitions.Values)
        foreach (var symbol in symbols)
            if (symbol.TypeName is { } workspaceType)
                builder.Add(workspaceType);
        return builder.ToImmutable();
    }

    private ImmutableDictionary<string, ImmutableArray<GroupMembership>> ComputeAllGroupMemberships()
    {
        if (Baseline.GroupMemberships.IsEmpty) return WorkspaceGroupMemberships;
        if (WorkspaceGroupMemberships.IsEmpty) return Baseline.GroupMemberships;

        var result = WorkspaceGroupMemberships;
        foreach (var (key, baselineMembers) in Baseline.GroupMemberships)
            result = result.TryGetValue(key, out var ws)
                ? result.SetItem(key, ws.AddRange(baselineMembers))
                : result.Add(key, baselineMembers);
        return result;
    }

    /// <summary>
    ///     Resolves an owner-scoped symbol (an ability, indexed as <c>{ownerId}$Name</c>) by its bare
    ///     name, for the tags whose values name abilities without saying which object defines them -
    ///     see <see cref="Schema.TagSemanticType.OwnerAgnosticReference" />. When several objects define
    ///     an ability of that name the engine treats them as interchangeable, so any one of them is a
    ///     valid answer; the highest project layer wins, matching <see cref="Resolve(string)" />.
    ///     <para>
    ///         Deliberately separate from <see cref="Resolve(string)" /> rather than a fallback inside it:
    ///         a global fallback would let an unrelated misspelled reference resolve against a
    ///         coincidentally-named ability and silently lose its unresolved-reference diagnostic.
    ///     </para>
    /// </summary>
    public GameSymbol? ResolveOwnerAgnostic(string bareName)
    {
        var lookup = _ownerScopedByBareName ??= ComputeOwnerScopedByBareName();
        if (!lookup.TryGetValue(bareName, out var matches) || matches.Length == 0)
            return null;

        // Workspace definitions shadow shipped ones, and among workspace definitions the highest
        // project layer wins - the same precedence Resolve applies.
        if (matches.Length == 1) return matches[0];

        var workspace = matches.Where(m => m.Origin is FileOrigin { IsNavigable: true }).ToList();
        var candidates = workspace.Count > 0 ? workspace : matches.ToList();
        return candidates.Count == 1 ? candidates[0] : candidates.OrderByDescending(LayerRankOf).First();
    }

    /// <summary>
    ///     Every owner-scoped symbol keyed by the name after the <see cref="OwnerScopeSeparator" />.
    ///     Covers the baseline as well as the workspace: stock abilities live only in the baseline, and
    ///     omitting them would report every reference to one as unresolved.
    /// </summary>
    private ImmutableDictionary<string, ImmutableArray<GameSymbol>> ComputeOwnerScopedByBareName()
    {
        var builder = new Dictionary<string, List<GameSymbol>>(StringComparer.OrdinalIgnoreCase);

        void Add(string id, IEnumerable<GameSymbol> symbols)
        {
            var separator = id.IndexOf(OwnerScopeSeparator);
            if (separator < 0 || separator == id.Length - 1) return;

            var bare = id[(separator + 1)..];
            if (!builder.TryGetValue(bare, out var list))
                builder[bare] = list = [];
            list.AddRange(symbols);
        }

        foreach (var (id, symbols) in WorkspaceDefinitions)
            Add(id, symbols);
        foreach (var (id, symbols) in ShippedSymbols)
            Add(id, symbols);

        return builder.ToImmutableDictionary(kv => kv.Key, kv => kv.Value.ToImmutableArray(),
            StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>
    ///     Every behaviour the object has as the engine reads it: its own when it declares any,
    ///     otherwise its variant base's, walked up the chain. Case-insensitive, empty when nothing
    ///     in the chain declares one.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Behaviour tags carry no variant mode, so they default to replace: declaring a list
    ///         overrides the base's, and declaring none overrides nothing and leaves the base's
    ///         standing. Measured over the shipped corpus - half the base chain and every faction
    ///         leader read as behaviour-less without this walk, which would make them no kind at all.
    ///     </para>
    ///     <para>
    ///         The chain is bounded rather than trusted. A variant loop is authorable, and it must
    ///         cost a lookup rather than hang the server.
    ///     </para>
    /// </remarks>
    public ImmutableHashSet<string> BehaviorsOf(GameSymbol symbol)
    {
        var current = symbol;
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        while (true)
        {
            if (current.Behaviors is { Length: > 0 } own)
                return own.ToImmutableHashSet(StringComparer.OrdinalIgnoreCase);

            if (string.IsNullOrEmpty(current.VariantBaseId) || !seen.Add(current.Id))
                return ImmutableHashSet.Create<string>(StringComparer.OrdinalIgnoreCase);

            var next = VariantBaseOf(current);
            if (next is null)
                return ImmutableHashSet.Create<string>(StringComparer.OrdinalIgnoreCase);

            current = next;
        }
    }

    /// <summary>
    ///     The factions <paramref name="symbol" /> belongs to (#286): its own <c>Affiliation</c>
    ///     names, or - when it declares none - those of the nearest variant base that does. Empty
    ///     when no object in the chain declares one, the chain breaks or it loops.
    /// </summary>
    /// <remarks>
    ///     The tag carries no <c>variantMode</c> in the schema and so replaces on a variant: a variant
    ///     that declares its own has only its own, as <see cref="EffectiveObjectResolver" /> reads it.
    /// </remarks>
    public ImmutableArray<string> AffiliationOf(GameSymbol symbol)
    {
        var current = symbol;
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        while (true)
        {
            if (current.Affiliation is { Length: > 0 } own)
                return [.. own];

            if (string.IsNullOrEmpty(current.VariantBaseId) || !seen.Add(current.Id))
                return [];

            var next = VariantBaseOf(current);
            if (next is null)
                return [];

            current = next;
        }
    }

    /// <summary>
    ///     The definition of <paramref name="id" /> for a caller that does not know its type: the
    ///     winner in the id space of the type the highest project layer defines it as.
    /// </summary>
    /// <remarks>
    ///     Every type is an id space of its own - the metafile that lists a file decides its type - so
    ///     an id may name objects of several types on one layer: the shipped game has a Sarlacc faction
    ///     and a Sarlacc indigenous unit. Without a type there is no right answer between them, only a
    ///     stable one: they are ordered by type, file and line rather than by which the parallel scan
    ///     inserted first. A caller that knows the type asks <see cref="ResolveOfType" />.
    /// </remarks>
    public GameSymbol? Resolve(string id)
    {
        if (WorkspaceDefinitions.TryGetValue(id, out var ws) && ws.Length > 0)
        {
            var type = ws.Length == 1 ? ws[0].TypeName : InPrecedence(ws).First().TypeName;
            return InLoadOrder(id, type).First();
        }

        // The shipped list is in projection order, game objects first, so a bare id that the shipped
        // game gives several types means its game object - the Sarlacc unit, not the Sarlacc faction.
        return ShippedSymbols.TryGetValue(id, out var shipped) ? shipped[0] : null;
    }

    /// <summary>
    ///     The definition of <paramref name="id" /> in the id space of <paramref name="typeName" /> that
    ///     the game keeps (see <see cref="InLoadOrder" />), or null when that type defines no such
    ///     object, whatever other types do.
    /// </summary>
    public GameSymbol? ResolveOfType(string id, string typeName)
    {
        return InLoadOrder(id, typeName).FirstOrDefault();
    }

    /// <summary>
    ///     The object <paramref name="symbol" /> is a variant of, looked up in the symbol's own type:
    ///     the parser types the base reference with it, so a same-named object of another type is
    ///     never the base. Null when there is no base or it does not resolve.
    /// </summary>
    public GameSymbol? VariantBaseOf(GameSymbol symbol)
    {
        if (string.IsNullOrEmpty(symbol.VariantBaseId))
            return null;
        return symbol.TypeName is { } type ? ResolveOfType(symbol.VariantBaseId, type) : Resolve(symbol.VariantBaseId);
    }

    /// <summary>
    ///     The workspace definitions of <paramref name="id" /> in the id space of
    ///     <paramref name="typeName" />, highest layer first; every type's when it is null.
    /// </summary>
    public IEnumerable<GameSymbol> DefinitionsOf(string id, string? typeName)
    {
        return WorkspaceDefinitions.TryGetValue(id, out var ws)
            ? InPrecedence(ws).Where(s => typeName is null || IsOfType(s, typeName))
            : [];
    }

    /// <summary>
    ///     The definitions the game parses into one object for <paramref name="symbol" />: every
    ///     definition of its name and type in load order when its registry merges them - the
    ///     targeting sets - otherwise the symbol alone.
    /// </summary>
    public IReadOnlyList<GameSymbol> MergedDefinitionsOf(GameSymbol symbol)
    {
        if (LoadOrder.PositionOf(symbol) is not { } position ||
            LoadOrder.RuleOf(position) != Schema.DuplicateNameRule.MERGE)
            return [symbol];
        return InLoadOrder(symbol.Id, symbol.TypeName);
    }

    /// <summary>
    ///     The workspace references that mean the object <paramref name="id" /> of
    ///     <paramref name="typeName" />: those its tag types so, and those whose tag names no type and
    ///     whose id resolves to that type. Every reference to the id when the type is null.
    /// </summary>
    public IEnumerable<GameReference> ReferencesTo(string id, string? typeName)
    {
        if (!WorkspaceReferences.TryGetValue(id, out var references))
            return [];
        if (typeName is null)
            return references;

        var untypedMeans = Resolve(id)?.TypeName;
        return references.Where(r => r.IdSpace is { } expected
            ? string.Equals(expected, typeName, StringComparison.OrdinalIgnoreCase)
            : string.Equals(untypedMeans, typeName, StringComparison.OrdinalIgnoreCase));
    }

    // Workspace definitions ordered highest layer first, then the baseline. Multiple workspace
    // entries of one type at the SAME rank are a duplicate-ID error; the diagnostics publisher uses
    // this to find all offending sites. Cross-layer entries are valid overrides.
    public IEnumerable<GameSymbol> ResolveAll(string id)
    {
        if (WorkspaceDefinitions.TryGetValue(id, out var ws))
            foreach (var s in InPrecedence(ws))
                yield return s;
        if (ShippedSymbols.TryGetValue(id, out var b))
            foreach (var s in b)
                yield return s;
    }

    /// <summary>
    ///     The winning definition in the id space of <paramref name="typeName" /> - by id alone when
    ///     it is null - and the definition of the same type it overrides: the next the registry's rule
    ///     drops, or with no load order the next layer below.
    /// </summary>
    public (GameSymbol Winner, GameSymbol? Shadowed)? ResolveWithShadow(string id, string? typeName = null)
    {
        var winner = typeName is null ? Resolve(id) : ResolveOfType(id, typeName);
        if (winner is null) return null;

        var candidates = Candidates(id, winner.TypeName);
        if (ByLoadOrder(candidates) is { } ordered)
            return (winner, ordered.FirstOrDefault(s => !ReferenceEquals(s, winner)));

        // The shadowed definition is the next layer below the winner IN THE WINNER'S TYPE: a
        // lower-ranked workspace definition if one exists, otherwise the baseline symbol. A
        // same-named object of another type is a different object, not an override.
        GameSymbol? shadowed = null;
        if (WorkspaceDefinitions.TryGetValue(id, out var ws) && ws.Length > 1)
        {
            var winnerRank = LayerRankOf(winner);
            shadowed = InPrecedence(ws).FirstOrDefault(s =>
                LayerRankOf(s) < winnerRank && IsOfType(s, winner.TypeName));
        }

        if (shadowed is null && ShippedSymbols.TryGetValue(id, out var b))
            shadowed = b.FirstOrDefault(s => IsOfType(s, winner.TypeName));

        // Only report a shadow when it is a different object than the winner.
        return (winner, !ReferenceEquals(winner, shadowed) ? shadowed : null);
    }

    // Precedence rank of the project layer that owns a workspace symbol, read from its originating
    // document. Symbols not tied to a tracked document (e.g. baseline) resolve to 0.
    public int LayerRankOf(GameSymbol symbol)
    {
        return symbol.Origin is FileOrigin fo && Documents.TryGetValue(fo.Uri, out var doc)
            ? doc.LayerRank
            : 0;
    }

    // Same lookup as LayerRankOf, but keyed directly by URI - for origins that don't carry a
    // GameSymbol (e.g. WorkspaceEnumValueDefinitions' FileOrigin). Every workspace .xml file is
    // indexed as a Document regardless of whether it defines any symbols (XmlGameDocumentParser
    // accepts any .xml), so dynamic-enum source files land here with a correctly stamped rank too.
    public int LayerRankOfUri(string uri)
    {
        return Documents.TryGetValue(uri, out var doc) ? doc.LayerRank : 0;
    }

    /// <summary>
    ///     True iff every workspace definition of <paramref name="id" /> is a file symbol in the leaf
    ///     layer: false when the id is absent, when a definition has another origin, or when one lives
    ///     in a dependency layer. Within the id space of <paramref name="typeName" /> when it is given:
    ///     a dependency's same-named object of another type is another object and does not block it.
    /// </summary>
    public bool IsLeafOwned(string id, string? typeName = null)
    {
        var definitions = DefinitionsOf(id, typeName).ToList();
        return definitions.Count > 0
               && definitions.All(s => s.Origin is FileOrigin && LayerRankOf(s) == LeafLayerRank);
    }

    /// <summary>
    ///     The type an occurrence of <paramref name="id" /> means: the one its tag or definition gives,
    ///     else the type its id resolves to - the rule <see cref="ReferencesTo" /> applies.
    /// </summary>
    public string? TypeMeant(string id, string? typeName)
    {
        return typeName ?? Resolve(id)?.TypeName;
    }

    // True iff the given symbol belongs to the leaf (highest-rank) layer.
    public bool IsLeafSymbol(GameSymbol symbol)
    {
        return LayerRankOf(symbol) == LeafLayerRank;
    }

    /// <summary>The definition a reference means, looked up in its <see cref="GameReference.IdSpace" />.</summary>
    public GameSymbol? ResolveReference(GameReference reference)
    {
        return Resolve(reference.TargetId, reference.IdSpace);
    }

    // Resolve with optional type preference: the definition in <preferredTypeName>'s id space, else
    // the untyped winner - so a reference to an object of the wrong type reaches TypeMismatchHandler
    // rather than UnresolvedReferenceHandler.
    public GameSymbol? Resolve(string id, string? preferredTypeName)
    {
        if (preferredTypeName is null) return Resolve(id);
        return ResolveOfType(id, preferredTypeName) ?? Resolve(id);
    }

    private static bool IsOfType(GameSymbol symbol, string? typeName)
    {
        return string.Equals(symbol.TypeName, typeName, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    ///     Every definition of <paramref name="id" /> in the id space of <paramref name="typeName" />, the
    ///     one the game keeps first. When the load order places them all in one registry, they are in
    ///     the order the game reads them - by list place, then line - and the registry's rule picks:
    ///     the first for first wins and first by name, the last for last wins, the first as the base
    ///     of a merge. Otherwise the highest layer comes first and the shipped definition last.
    /// </summary>
    private List<GameSymbol> InLoadOrder(string id, string? typeName)
    {
        var candidates = Candidates(id, typeName);
        return candidates.Count <= 1 ? candidates : ByLoadOrder(candidates) ?? candidates;
    }

    // The workspace definitions of the type in layer precedence, then the shipped one if it counts.
    private List<GameSymbol> Candidates(string id, string? typeName)
    {
        var candidates = WorkspaceDefinitions.TryGetValue(id, out var ws)
            ? InPrecedence(ws).Where(s => IsOfType(s, typeName)).ToList()
            : [];
        if (ShippedSymbols.TryGetValue(id, out var shipped))
            candidates.AddRange(shipped.Where(s => IsOfType(s, typeName)));
        return candidates;
    }

    // The candidates the way the registry's rule ranks them, or null when the load order does not
    // place every one of them in the same registry.
    private List<GameSymbol>? ByLoadOrder(List<GameSymbol> candidates)
    {
        if (candidates.Count < 2) return null;

        var placed = new List<(GameSymbol Symbol, LoadPosition Position)>(candidates.Count);
        foreach (var candidate in candidates)
        {
            if (LoadOrder.PositionOf(candidate) is not { } position) return null;
            if (placed.Count > 0 && placed[0].Position.Registry != position.Registry) return null;
            placed.Add((candidate, position));
        }

        var line = (Func<(GameSymbol Symbol, LoadPosition Position), int>)(p =>
            (p.Symbol.Origin as FileOrigin)?.Line ?? 0);
        var ranked = LoadOrder.RuleOf(placed[0].Position) == Schema.DuplicateNameRule.LAST_WINS
            ? placed.OrderByDescending(p => p.Position.Last).ThenByDescending(line)
            : placed.OrderBy(p => p.Position.First).ThenBy(line);
        return [.. ranked.Select(p => p.Symbol)];
    }

    /// <summary>
    ///     Highest layer first; within a layer by type, file and line, so the order never depends on
    ///     which definition the parallel scan inserted first.
    /// </summary>
    private IOrderedEnumerable<GameSymbol> InPrecedence(IEnumerable<GameSymbol> definitions)
    {
        return definitions
            .OrderByDescending(LayerRankOf)
            .ThenBy(s => s.TypeName ?? string.Empty, StringComparer.OrdinalIgnoreCase)
            .ThenBy(s => (s.Origin as FileOrigin)?.Uri ?? string.Empty, StringComparer.OrdinalIgnoreCase)
            .ThenBy(s => (s.Origin as FileOrigin)?.Line ?? 0)
            .ThenBy(s => (s.Origin as FileOrigin)?.Column ?? 0);
    }
}