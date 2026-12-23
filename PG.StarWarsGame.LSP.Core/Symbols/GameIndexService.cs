// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Concurrent;
using System.Collections.Immutable;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Localisation;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Core.Symbols;

public sealed class GameIndexService : IGameIndexService
{
    private readonly IFileHelper _fileHelper;

    // How often an editor's text was handed in for a document. One that came after the reading of the
    // file began is newer than what was read, and the versions cannot say so: they start at 1 again
    // with every open.
    private readonly ConcurrentDictionary<string, int> _editorWrites = new(DocumentUris.Comparer);

    private readonly ConcurrentDictionary<string, CancellationTokenSource> _inflightCts =
        new(DocumentUris.Comparer);

    private readonly IProjectLayerMap _layerMap;
    private readonly ILogger<GameIndexService> _logger;

    private readonly Lock _mergeLock = new();

    // Production passes a CachedObjectNameHash, so a name leaving or re-entering the index is not
    // hashed again.
    private readonly IObjectNameHash _nameHash;
    private readonly IEnumerable<IGameDocumentParser> _parsers;

    // Document operations deferred while a bulk update is open. Applying documents one-by-one to
    // the immutable index is quadratic on hot keys (every ImmutableArray.Add copies the array) and
    // makes parallel indexers CAS-retry whole documents, so bulk scopes queue their operations and
    // EndBulkUpdate merges them into the index in a single builder pass.
    private readonly ConcurrentQueue<PendingOp> _pendingOps = new();

    // Per-URI count of queued operations, so the unchanged-content fast path never skips a URI
    // that has a pending removal in the same bulk (e.g. didClose's remove-then-readd sequence).
    private readonly ConcurrentDictionary<string, int> _pendingUris = new(DocumentUris.Comparer);

    private GameIndex _current = GameIndex.Empty;
    private int _hasPendingEvent; // 0 = false, 1 = true; int for Interlocked
    private int _suppressionDepth;

    // The layer map stamps each document with its project layer's precedence; the name hash fills
    // the collision tables. Both REQUIRED: optional, they were the two dependencies a container
    // could skip without a word, leaving every rank 0 and every collision unfound (#305).
    public GameIndexService(IFileHelper fileHelper, IEnumerable<IGameDocumentParser> parsers,
        ILogger<GameIndexService> logger, IProjectLayerMap layerMap, IObjectNameHash nameHash)
    {
        _fileHelper = fileHelper;
        _parsers = parsers;
        _logger = logger;
        _layerMap = layerMap;
        _nameHash = nameHash;
    }

    public GameIndex Current => Volatile.Read(ref _current);

    public event Action<GameIndex>? IndexChanged;
    public event Action<ILocalisationIndex>? LocalisationChanged;
    public event Action<GameIndex>? DynamicEnumChanged;

    public IDisposable BeginBulkUpdate()
    {
        Interlocked.Increment(ref _suppressionDepth);
        return new BulkUpdateScope(this);
    }

    public Task UpdateDocumentAsync(string uri, string text, int version, CancellationToken ct)
    {
        return IndexDocumentAsync(uri, text, version, TextSource.Edited, CountEditorWrite(uri), ct);
    }

    public Task OpenDocumentAsync(string uri, string text, int version, CancellationToken ct)
    {
        return IndexDocumentAsync(uri, text, version, TextSource.Opened, CountEditorWrite(uri), ct);
    }

    public async Task UpdateFromDiskAsync(string uri, Func<CancellationToken, Task<string>> read, CancellationToken ct)
    {
        var editorWrites = EditorWrites(uri);
        await IndexDocumentAsync(uri, await read(ct), 0, TextSource.Disk, editorWrites, ct);
    }

    public void InjectDocument(DocumentIndex document)
    {
        var uri = NormalizeUri(document.DocumentUri);
        if (!DocumentUris.Same(document.DocumentUri, uri))
            document = document with { DocumentUri = uri };

        // Snapshots persist the LayerRank at write time; if the dependency graph changed between
        // sessions the ranks renumber, and a stale rank silently breaks the leaf-ownership gates
        // (IsLeafOwned, LayerRankOfUri == LeafLayerRank). Re-stamp from the live layer map, rank and
        // name in one read.
        var (layerRank, layerName) = _layerMap.GetLayer(uri);
        document = document with { LayerRank = layerRank, LayerName = layerName };

        var op = new PendingOp(document, null, TextSource.Disk, EditorWrites(uri));
        if (TryDeferToBulk(op))
        {
            _logger.LogDebug("Queued injected {Uri} for bulk merge", uri);
            return;
        }

        if (!TryCommit(uri, op)) return;

        _logger.LogDebug("Injected {Uri} ({Symbols} symbols, {Refs} refs)",
            uri, document.Symbols.Length, document.References.Length);
        RaiseIndexChanged(Volatile.Read(ref _current));
    }

    public void RemoveDocument(string uri)
    {
        uri = NormalizeUri(uri);

        // Deferred before the exists-check: the document may only exist as a queued upsert.
        if (TryDeferToBulk(new PendingOp(null, uri)))
        {
            _logger.LogDebug("Queued removal of {Uri} for bulk merge", uri);
            return;
        }

        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            if (!snapshot.Documents.ContainsKey(uri)) return;
            updated = StripDocumentFromIndex(snapshot, uri);
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        _logger.LogDebug("Removed document {Uri} from index", uri);
        RaiseIndexChanged(Volatile.Read(ref _current));
    }

    public void ApplyBaseline(BaselineIndex baseline)
    {
        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            updated = snapshot with
            {
                Baseline = baseline,
                BaselineNameHashes = HashedTable(ImmutableDictionary<uint, ImmutableArray<GameSymbol>>.Empty,
                    baseline.AllSymbols, [])
            };
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        _logger.LogInformation("Applied baseline: {Count} symbols, built {BuiltAt}", baseline.SymbolCount,
            baseline.BuiltAt);
        var afterBaseline = Volatile.Read(ref _current);
        RaiseIndexChanged(afterBaseline);
        DynamicEnumChanged?.Invoke(afterBaseline);
    }

    public void ApplyLoadOrder(LoadOrder order)
    {
        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            updated = snapshot with { LoadOrder = order };
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        RaiseIndexChanged(Volatile.Read(ref _current));
    }

    public void ApplyLocalisation(ILocalisationIndex index)
    {
        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            updated = snapshot with { Localisation = index };
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        RaiseIndexChanged(Volatile.Read(ref _current));
        LocalisationChanged?.Invoke(index);
    }

    public void ApplyAssetFiles(IAssetFileIndex index)
    {
        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            updated = snapshot with { AssetFiles = index };
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        RaiseIndexChanged(Volatile.Read(ref _current));
    }

    public void ApplyModelBones(ImmutableDictionary<string, ImmutableArray<string>> bones)
    {
        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            updated = snapshot with { ModelBones = bones };
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        RaiseIndexChanged(Volatile.Read(ref _current));
    }

    public void ApplyModelTextures(ImmutableDictionary<string, ImmutableArray<string>> textures)
    {
        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            updated = snapshot with { ModelTextures = textures };
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        RaiseIndexChanged(Volatile.Read(ref _current));
    }

    public void ApplyParticleSystems(ImmutableHashSet<string> particleSystems)
    {
        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            updated = snapshot with { ParticleSystems = particleSystems };
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        RaiseIndexChanged(Volatile.Read(ref _current));
    }

    public void ApplyModelProxies(ImmutableDictionary<string, ImmutableArray<string>> proxies)
    {
        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            updated = snapshot with { ModelProxies = proxies };
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        RaiseIndexChanged(Volatile.Read(ref _current));
    }

    public void ApplyModelParts(ImmutableDictionary<string, ImmutableArray<ModelPart>> parts)
    {
        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            updated = snapshot with { ModelParts = parts };
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        RaiseIndexChanged(Volatile.Read(ref _current));
    }

    public void ApplyWorkspaceDynamicEnumValues(ImmutableDictionary<string, ImmutableArray<string>> values)
    {
        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            updated = snapshot with { WorkspaceDynamicEnumValues = values };
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        var afterUpdate = Volatile.Read(ref _current);
        RaiseIndexChanged(afterUpdate);
        DynamicEnumChanged?.Invoke(afterUpdate);
    }

    public void ApplyWorkspaceEnumValueDefinitions(
        ImmutableDictionary<string, ImmutableDictionary<string, FileOrigin>> definitions)
    {
        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            updated = snapshot with { WorkspaceEnumValueDefinitions = definitions };
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        RaiseIndexChanged(Volatile.Read(ref _current));
    }

    private async Task IndexDocumentAsync(string uri, string text, int version, TextSource source, int editorWrites,
        CancellationToken ct)
    {
        uri = NormalizeUri(uri);
        var parser = _parsers.FirstOrDefault(p => p.CanParse(Path.GetExtension(uri)));
        if (parser is null) return;

        // Fast path: the index already holds what a parse would give - the same text, read with the
        // same inputs (re-opening or closing an unedited file, a reload over a file nothing changed
        // for). Skip the expensive re-parse, but still notify so diagnostics re-publish for the
        // document.
        // Not taken while an operation for this URI is queued in a bulk scope: a pending removal
        // followed by this re-add would otherwise merge to "removed" and drop the document.
        //
        // The text alone does not say what a parse gives: the XML parser also reads the types a
        // registry gives the file, and a reload changes those without touching the file. Compared by
        // text alone, a file listed in a registry after it was indexed kept defining nothing, and one
        // taken off the list kept its definitions, until the file was edited or the server restarted.
        //
        // The parser's inputs and the layer are read HERE, before the parse, and stamped on its
        // result: a registry or a layer map replaced while the parse runs leaves the document with
        // the older stamp, and the next load parses it once more. Read after the parse, a stamp could
        // be newer than the parse it describes, and the document stale for good.
        var contentHash = ContentHasher.Hash(text);
        var parseInputs = parser.ParseInputs(uri);
        var (layerRank, layerName) = _layerMap.GetLayer(uri);
        if (!_pendingUris.ContainsKey(uri)
            && Volatile.Read(ref _current).Documents.GetValueOrDefault(uri) is { } indexed
            && indexed.ContentHash == contentHash
            && indexed.ParseInputs == parseInputs)
        {
            // Two things a document is stamped with can change while it stays what a parse would
            // give. Its version: an open starts a new epoch. Its layer: a project file that gains or
            // loses a dependency moves every document's rank, and the skip used to return before the
            // layer was looked at, so an unchanged document kept the rank of the old order.
            var newEpoch = source == TextSource.Opened && indexed.Version != version;
            var layerMoved = indexed.LayerRank != layerRank || indexed.LayerName != layerName;
            if (!newEpoch && !layerMoved)
            {
                _logger.LogDebug("Skipping re-parse of {Uri}: content unchanged", uri);
                RaiseIndexChanged(Volatile.Read(ref _current));
                return;
            }

            // Unchanged-content open: no re-parse needed, but the stored version must still be
            // re-stamped to the new session's client version - otherwise its subsequent
            // didChanges (v2, v3, ...) are dropped as stale against the previous session's version.
            if (TryRestamp(uri, contentHash, parseInputs, newEpoch ? version : null, layerRank, layerName))
            {
                _logger.LogDebug(
                    "{Uri} unchanged; stamped again (new version epoch: {NewEpoch}, layer moved: {LayerMoved})",
                    uri, newEpoch, layerMoved);
                RaiseIndexChanged(Volatile.Read(ref _current));
                return;
            }
            // The document changed concurrently - fall through to the full parse.
        }

        // Cancel any in-flight parse for this URI and register the new one. AddOrUpdate is NOT one
        // step: it reads the entry, runs the delegate outside the dictionary's lock, and runs it
        // again when another writer got in between. So the prior source may be cancelled twice,
        // which is harmless, and may already be disposed by its own parse's finally below, which a
        // plain Cancel throws on. Both lambdas run inside AddOrUpdate, before this parse's own
        // dispose, so the "captured variable is disposed" warning does not apply.
        //
        // A text from disk that an editor has written over since keeps out of the way of that parse: it
        // would end the newer one and then be dropped itself. An editor's write is counted before its
        // parse is registered, so the parse found here has been counted.
        var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var registered = _inflightCts.AddOrUpdate(
            uri,
            // ReSharper disable once AccessToDisposedClosure
            _ => cts,
            (_, prior) =>
            {
                if (source == TextSource.Disk && EditorWrites(uri) != editorWrites) return prior;
                prior.CancelUnlessDisposed();
                // ReSharper disable once AccessToDisposedClosure
                return cts;
            });
        if (registered != cts)
        {
            cts.Dispose();
            return;
        }

        // Parse outside the CAS loop - potentially slow, must not hold a lock.
        DocumentIndex newDoc;
        try
        {
            newDoc = await parser.ParseAsync(uri, text, version, cts.Token);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            // Cancelled internally by a newer edit for the same URI - silently discard.
            return;
        }
        finally
        {
            // Remove our slot only if it hasn't been replaced by a newer edit.
            _inflightCts.TryRemove(new KeyValuePair<string, CancellationTokenSource>(uri, cts));
            cts.Dispose();
        }

        // Stamp the owning project layer's precedence (and name) so same-id overrides resolve by
        // rank and the override hint can name the shadowed layer, plus what the fast path above
        // compares: the text's hash and the parser's inputs, both as read before the parse.
        newDoc = newDoc with
        {
            LayerRank = layerRank,
            LayerName = layerName,
            ContentHash = contentHash,
            ParseInputs = parseInputs
        };

        var op = new PendingOp(newDoc, null, source, editorWrites);
        if (TryDeferToBulk(op))
        {
            _logger.LogDebug("Queued {Uri} v{Version} for bulk merge", uri, newDoc.Version);
            return;
        }

        if (!TryCommit(uri, op)) return;

        _logger.LogDebug("Indexed {Uri} v{Version} ({Symbols} symbols, {Refs} refs)",
            uri, newDoc.Version, newDoc.Symbols.Length, newDoc.References.Length);
        RaiseIndexChanged(Volatile.Read(ref _current));
    }

    private int EditorWrites(string uri)
    {
        return _editorWrites.GetValueOrDefault(NormalizeUri(uri));
    }

    private int CountEditorWrite(string uri)
    {
        return _editorWrites.AddOrUpdate(NormalizeUri(uri), 1, (_, count) => count + 1);
    }

    /// <summary>Applies a document outside a bulk scope. False when <see cref="Settle" /> drops it.</summary>
    private bool TryCommit(string uri, PendingOp op)
    {
        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            if (Settle(uri, op, snapshot.Documents.GetValueOrDefault(uri)) is not { } document) return false;
            updated = ApplyDocumentIndex(snapshot, document);
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        return true;
    }

    /// <summary>
    ///     What a document handed in leaves in the index over the one that is there: the document at its
    ///     version, or null when the one that is there is newer. The one rule for both ways in, alone and
    ///     merged from a bulk scope.
    /// </summary>
    private DocumentIndex? Settle(string uri, PendingOp op, DocumentIndex? prior)
    {
        var document = op.Document!;
        switch (op.Source)
        {
            case TextSource.Disk when EditorWrites(uri) != op.EditorWrites:
                _logger.LogDebug("Dropping the text read from disk for {Uri}: an editor has written it since", uri);
                return null;

            case TextSource.Disk:
                return prior is null ? document : document with { Version = prior.Version };

            // A strictly newer version is there already. Strict, so that a document handed in again at
            // the version it has still raises the change and has its diagnostics published again.
            case TextSource.Edited when prior is not null && prior.Version > document.Version:
                _logger.LogDebug("Dropping stale parse for {Uri} v{Incoming} (committed v{Current})", uri,
                    document.Version, prior.Version);
                return null;

            default:
                return document;
        }
    }

    // CAS-replaces what is stamped on an unchanged document: its version (a didOpen resets the
    // epoch; null keeps the one it has) and its layer (a reload moved it). The layer is read per
    // lookup from the Documents entry, so replacing the entry is all a moved layer needs.
    // Returns false when the document disappeared or was parsed again concurrently, in which
    // case the caller falls back to a full parse.
    private bool TryRestamp(string uri, long contentHash, long parseInputs, int? version, int layerRank,
        string? layerName)
    {
        GameIndex snapshot, updated;
        do
        {
            snapshot = Volatile.Read(ref _current);
            if (snapshot.Documents.GetValueOrDefault(uri) is not { } current
                || current.ContentHash != contentHash
                || current.ParseInputs != parseInputs)
                return false;
            var stampedVersion = version ?? current.Version;
            if (current.Version == stampedVersion && current.LayerRank == layerRank && current.LayerName == layerName)
                return true;
            updated = snapshot with
            {
                Documents = snapshot.Documents.SetItem(uri,
                    current with { Version = stampedVersion, LayerRank = layerRank, LayerName = layerName })
            };
        } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

        return true;
    }

    private void EndBulkUpdate()
    {
        if (Interlocked.Decrement(ref _suppressionDepth) > 0)
            return;
        DrainPendingOps();
        if (Interlocked.Exchange(ref _hasPendingEvent, 0) != 0)
            RaiseIndexChanged(Volatile.Read(ref _current));
    }

    // Queues the operation when a bulk scope is open. Returns false outside bulk so callers fall
    // through to the direct CAS path.
    private bool TryDeferToBulk(PendingOp op)
    {
        if (Volatile.Read(ref _suppressionDepth) <= 0) return false;

        var uri = op.Document?.DocumentUri ?? op.RemoveUri!;
        _pendingUris.AddOrUpdate(uri, 1, (_, count) => count + 1);
        _pendingOps.Enqueue(op);

        // The bulk may have ended between the depth check and the enqueue - drain so the
        // operation is not stranded until the next bulk opens.
        if (Volatile.Read(ref _suppressionDepth) == 0)
            DrainPendingOps();

        RaiseIndexChanged(Volatile.Read(ref _current));
        return true;
    }

    private void DrainPendingOps()
    {
        lock (_mergeLock)
        {
            if (_pendingOps.IsEmpty) return;

            var ops = new List<PendingOp>();
            while (_pendingOps.TryDequeue(out var op))
                ops.Add(op);

            GameIndex snapshot, updated;
            do
            {
                snapshot = Volatile.Read(ref _current);
                updated = MergePendingOps(snapshot, ops);
            } while (Interlocked.CompareExchange(ref _current, updated, snapshot) != snapshot);

            foreach (var op in ops)
                ReleasePendingUri(op.Document?.DocumentUri ?? op.RemoveUri!);

            _logger.LogDebug("Bulk merge applied {Count} pending document operation(s)", ops.Count);
        }
    }

    private void ReleasePendingUri(string uri)
    {
        while (_pendingUris.TryGetValue(uri, out var count))
            if (count <= 1)
            {
                if (_pendingUris.TryRemove(KeyValuePair.Create(uri, count))) return;
            }
            else if (_pendingUris.TryUpdate(uri, count - 1, count))
            {
                return;
            }
    }

    // Applies all queued operations to the index in one builder pass: O(ops + size of the touched
    // keys), instead of one immutable-dictionary rewrite per symbol/reference per document.
    private GameIndex MergePendingOps(GameIndex index, List<PendingOp> ops)
    {
        // Resolve the final operation per URI in arrival order (null = remove), by the rule that holds
        // outside a bulk scope; after a queued removal any version applies, exactly as it would
        // sequentially.
        var finalDocs = new Dictionary<string, DocumentIndex?>(DocumentUris.Comparer);
        foreach (var op in ops)
        {
            if (op.Document is null)
            {
                finalDocs[op.RemoveUri!] = null;
                continue;
            }

            var doc = op.Document;
            var prior = finalDocs.TryGetValue(doc.DocumentUri, out var queued)
                ? queued
                : index.Documents.GetValueOrDefault(doc.DocumentUri);
            if (Settle(doc.DocumentUri, op, prior) is { } settled)
                finalDocs[doc.DocumentUri] = settled;
        }

        var docs = index.Documents.ToBuilder();
        var addedSymbols = new List<GameSymbol>();
        var removedSymbols = new List<GameSymbol>();
        var defDeltas = new Dictionary<string, Delta<GameSymbol>>(StringComparer.OrdinalIgnoreCase);
        var refDeltas = new Dictionary<string, Delta<GameReference>>(StringComparer.OrdinalIgnoreCase);
        var groupDeltas = new Dictionary<string, Delta<GroupMembership>>(StringComparer.OrdinalIgnoreCase);

        foreach (var (uri, newDoc) in finalDocs)
        {
            if (docs.TryGetValue(uri, out var old))
            {
                foreach (var sym in DefinitionsIn(old)) DeltaFor(defDeltas, sym.Id).Removed.Add(sym);
                removedSymbols.AddRange(old.Symbols);
                foreach (var reference in old.References)
                    DeltaFor(refDeltas, reference.TargetId).Removed.Add(reference);
                if (!old.GroupMemberships.IsDefault)
                    foreach (var dgm in old.GroupMemberships)
                        DeltaFor(groupDeltas, dgm.Membership.GroupKey).Removed.Add(dgm.Membership);
            }

            if (newDoc is null)
            {
                docs.Remove(uri);
                continue;
            }

            docs[uri] = newDoc;
            foreach (var sym in DefinitionsIn(newDoc)) DeltaFor(defDeltas, sym.Id).Added.Add(sym);
            addedSymbols.AddRange(newDoc.Symbols);
            foreach (var reference in newDoc.References) DeltaFor(refDeltas, reference.TargetId).Added.Add(reference);
            if (!newDoc.GroupMemberships.IsDefault)
                foreach (var dgm in newDoc.GroupMemberships)
                    DeltaFor(groupDeltas, dgm.Membership.GroupKey).Added.Add(dgm.Membership);
        }

        return index with
        {
            Documents = docs.ToImmutable(),
            WorkspaceDefinitions = ApplyDeltas(index.WorkspaceDefinitions, defDeltas),
            WorkspaceReferences = ApplyDeltas(index.WorkspaceReferences, refDeltas),
            WorkspaceLuaVariables = VariableTable(index.WorkspaceLuaVariables, addedSymbols, removedSymbols),
            WorkspaceGroupMemberships = ApplyDeltas(index.WorkspaceGroupMemberships, groupDeltas),
            WorkspaceNameHashes = HashedTable(index.WorkspaceNameHashes, addedSymbols, removedSymbols)
        };
    }

    private uint HashOf(string name)
    {
        return _nameHash.Of(name);
    }

    // A script's variables have a table of their own (GameIndex.WorkspaceLuaVariables).
    private static IEnumerable<GameSymbol> DefinitionsIn(DocumentIndex document)
    {
        return document.Symbols.Where(s => s.Kind != GameSymbolKind.LuaVariable);
    }

    /// <summary>
    ///     <paramref name="table" /> with <paramref name="removed" /> taken out and <paramref name="added" />
    ///     put in - the variables of scripts only.
    /// </summary>
    private static ImmutableDictionary<string, ImmutableArray<GameSymbol>> VariableTable(
        ImmutableDictionary<string, ImmutableArray<GameSymbol>> table, IEnumerable<GameSymbol> added,
        IEnumerable<GameSymbol> removed)
    {
        var deltas = new Dictionary<string, Delta<GameSymbol>>(StringComparer.Ordinal);
        foreach (var symbol in removed)
            if (symbol.Kind == GameSymbolKind.LuaVariable)
                DeltaFor(deltas, symbol.Id).Removed.Add(symbol);
        foreach (var symbol in added)
            if (symbol.Kind == GameSymbolKind.LuaVariable)
                DeltaFor(deltas, symbol.Id).Added.Add(symbol);
        return ApplyDeltas(table, deltas);
    }

    /// <summary>
    ///     <paramref name="table" /> with <paramref name="removed" /> taken out and <paramref name="added" />
    ///     put in - game objects only.
    /// </summary>
    private ImmutableDictionary<uint, ImmutableArray<GameSymbol>> HashedTable(
        ImmutableDictionary<uint, ImmutableArray<GameSymbol>> table, IEnumerable<GameSymbol> added,
        IEnumerable<GameSymbol> removed)
    {
        Dictionary<uint, List<GameSymbol>>? touched = null;

        List<GameSymbol> Bucket(uint hash)
        {
            touched ??= [];
            if (!touched.TryGetValue(hash, out var list))
                touched[hash] = list = table.TryGetValue(hash, out var existing) ? [.. existing] : [];
            return list;
        }

        foreach (var symbol in removed)
            if (GameIndex.IsNameHashedObject(symbol))
                Bucket(HashOf(symbol.Id)).Remove(symbol);

        foreach (var symbol in added)
            if (GameIndex.IsNameHashedObject(symbol))
                Bucket(HashOf(symbol.Id)).Add(symbol);

        if (touched is null) return table;

        var builder = table.ToBuilder();
        foreach (var (hash, list) in touched)
            if (list.Count == 0) builder.Remove(hash);
            else builder[hash] = [.. list];
        return builder.ToImmutable();
    }

    private static Delta<T> DeltaFor<T>(Dictionary<string, Delta<T>> deltas, string key)
    {
        if (!deltas.TryGetValue(key, out var delta))
            deltas[key] = delta = new Delta<T>();
        return delta;
    }

    private static ImmutableDictionary<string, ImmutableArray<T>> ApplyDeltas<T>(
        ImmutableDictionary<string, ImmutableArray<T>> dict, Dictionary<string, Delta<T>> deltas)
    {
        if (deltas.Count == 0) return dict;

        var builder = dict.ToBuilder();
        foreach (var (key, delta) in deltas)
        {
            List<T> items = builder.TryGetValue(key, out var existing) ? [.. existing] : [];
            foreach (var removed in delta.Removed)
                items.Remove(removed); // first value-equal occurrence, same as ImmutableArray.Remove
            items.AddRange(delta.Added);

            if (items.Count == 0) builder.Remove(key);
            else builder[key] = items.ToImmutableArray();
        }

        return builder.ToImmutable();
    }

    private void RaiseIndexChanged(GameIndex index)
    {
        if (Volatile.Read(ref _suppressionDepth) > 0)
        {
            Interlocked.Exchange(ref _hasPendingEvent, 1);
            return;
        }

        IndexChanged?.Invoke(index);
    }

    private GameIndex ApplyDocumentIndex(GameIndex index, DocumentIndex doc)
    {
        // Content-only re-parse (an edit in a comment or non-indexed value): the symbol,
        // reference, and group sets are value-identical, so skip the strip/re-add and replace only
        // the Documents entry. This keeps the workspace dictionaries reference-identical, which
        // the diagnostics publisher uses to re-publish only the edited document.
        if (index.Documents.TryGetValue(doc.DocumentUri, out var previous)
            && previous.Symbols.SequenceEqual(doc.Symbols)
            && previous.References.SequenceEqual(doc.References)
            && NormalizedGroups(previous).SequenceEqual(NormalizedGroups(doc)))
            return index with { Documents = index.Documents.SetItem(doc.DocumentUri, doc) };

        // Strip the previous version of this document before applying the new one.
        var stripped = index.Documents.ContainsKey(doc.DocumentUri)
            ? StripDocumentFromIndex(index, doc.DocumentUri)
            : index;

        var defs = stripped.WorkspaceDefinitions;
        foreach (var sym in DefinitionsIn(doc))
            defs = defs.TryGetValue(sym.Id, out var arr)
                ? defs.SetItem(sym.Id, arr.Add(sym))
                : defs.Add(sym.Id, [sym]);

        var refs = stripped.WorkspaceReferences;
        foreach (var reference in doc.References)
            refs = refs.TryGetValue(reference.TargetId, out var arr)
                ? refs.SetItem(reference.TargetId, arr.Add(reference))
                : refs.Add(reference.TargetId, [reference]);

        var groups = stripped.WorkspaceGroupMemberships;
        if (!doc.GroupMemberships.IsDefault)
            foreach (var dgm in doc.GroupMemberships)
            {
                var key = dgm.Membership.GroupKey;
                groups = groups.TryGetValue(key, out var arr)
                    ? groups.SetItem(key, arr.Add(dgm.Membership))
                    : groups.Add(key, [dgm.Membership]);
            }

        return stripped with
        {
            Documents = stripped.Documents.SetItem(doc.DocumentUri, doc),
            WorkspaceDefinitions = defs,
            WorkspaceReferences = refs,
            WorkspaceLuaVariables = VariableTable(stripped.WorkspaceLuaVariables, doc.Symbols, []),
            WorkspaceGroupMemberships = groups,
            WorkspaceNameHashes = HashedTable(stripped.WorkspaceNameHashes, doc.Symbols, [])
        };
    }

    private GameIndex StripDocumentFromIndex(GameIndex index, string uri)
    {
        if (!index.Documents.TryGetValue(uri, out var existing))
            return index;

        var defs = index.WorkspaceDefinitions;
        foreach (var sym in DefinitionsIn(existing))
        {
            if (!defs.TryGetValue(sym.Id, out var arr)) continue;
            var trimmed = arr.Remove(sym);
            defs = trimmed.IsEmpty ? defs.Remove(sym.Id) : defs.SetItem(sym.Id, trimmed);
        }

        var refs = index.WorkspaceReferences;
        foreach (var reference in existing.References)
        {
            if (!refs.TryGetValue(reference.TargetId, out var arr)) continue;
            var trimmed = arr.Remove(reference);
            refs = trimmed.IsEmpty ? refs.Remove(reference.TargetId) : refs.SetItem(reference.TargetId, trimmed);
        }

        var groups = index.WorkspaceGroupMemberships;
        if (!existing.GroupMemberships.IsDefault)
            foreach (var dgm in existing.GroupMemberships)
            {
                var key = dgm.Membership.GroupKey;
                if (!groups.TryGetValue(key, out var arr)) continue;
                var trimmed = arr.Remove(dgm.Membership);
                groups = trimmed.IsEmpty ? groups.Remove(key) : groups.SetItem(key, trimmed);
            }

        return index with
        {
            Documents = index.Documents.Remove(uri),
            WorkspaceDefinitions = defs,
            WorkspaceReferences = refs,
            WorkspaceLuaVariables = VariableTable(index.WorkspaceLuaVariables, [], existing.Symbols),
            WorkspaceGroupMemberships = groups,
            WorkspaceNameHashes = HashedTable(index.WorkspaceNameHashes, [], existing.Symbols)
        };
    }

    private static ImmutableArray<DocumentGroupMembership> NormalizedGroups(DocumentIndex doc)
    {
        return doc.GroupMemberships.IsDefault
            ? ImmutableArray<DocumentGroupMembership>.Empty
            : doc.GroupMemberships;
    }

    private string NormalizeUri(string uri)
    {
        return _fileHelper.NormalizeUri(uri);
    }

    /// <summary>Where the text of a document handed in comes from, which decides what it may replace.</summary>
    private enum TextSource
    {
        /// <summary>A change in an editor. Never replaces a newer version.</summary>
        Edited,

        /// <summary>
        ///     A document an editor opened. The client's versions start at 1 again with every open while the
        ///     index keeps the version of the time before, so an open is never the older one.
        /// </summary>
        Opened,

        /// <summary>The file, or a snapshot of what it parsed to: no version, and older than any editor's text.</summary>
        Disk
    }

    private sealed record PendingOp(
        DocumentIndex? Document,
        string? RemoveUri,
        TextSource Source = TextSource.Edited,
        int EditorWrites = 0);

    private sealed class Delta<T>
    {
        public List<T> Removed { get; } = [];
        public List<T> Added { get; } = [];
    }

    private sealed class BulkUpdateScope : IDisposable
    {
        private readonly GameIndexService _owner;
        private int _disposed;

        public BulkUpdateScope(GameIndexService owner)
        {
            _owner = owner;
        }

        public void Dispose()
        {
            if (Interlocked.Exchange(ref _disposed, 1) == 0)
                _owner.EndBulkUpdate();
        }
    }
}
