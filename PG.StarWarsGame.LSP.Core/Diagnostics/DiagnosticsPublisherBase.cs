// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Diagnostics.Suppression;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Core.Diagnostics;

/// <summary>
///     Shared plumbing for diagnostics publishers: subscribes to index changes, publishes
///     diagnostics for open documents of a given file extension, and clears stale URIs.
///     When debounceMs &gt; 0, rapid consecutive index changes (e.g. from a workspace-wide
///     rename) are batched: only the last change triggers a diagnostic run.
///     Subclasses can gate publishing entirely via <see cref="DiagnosticsEnabled" /> (the dialog
///     publisher, while no storyDialog directory is declared): while it returns false, index
///     changes publish nothing.
/// </summary>
public abstract class DiagnosticsPublisherBase : IDiagnosticsRepublisher
{
    /// <summary>Every diagnostic this server publishes names it, with the project when one is loaded.</summary>
    private const string SourceName = "aetswg";

    private readonly TimeProvider _clock;
    private readonly int _debounceMs;
    private readonly IGlobalSuppressionStore _globalSuppressions;
    private readonly IGameIndexService _indexService;

    private readonly IProjectLayerMap _layerMap;
    private readonly ILogger _logger;
    private readonly IMessageCatalog _messages;
    private readonly Lock _publishLock = new();

    // What was last sent per document, before the origin stamp. A project-wide suppression added
    // later can only remove diagnostics, so filtering this again is exactly what analysing again
    // would publish - at none of the cost. Guarded by its own lock: a publisher may send outside
    // the publish lock (a document closed, a dialog scope changed).
    private readonly Dictionary<string, PublishDiagnosticsParams> _sent = new(StringComparer.Ordinal);
    private readonly IDiagnosticsSink _sink;
    private readonly IGameWorkspaceHost _workspaceHost;
    private HashSet<string> _lastPublishedUris = [];

    // The index the last publish run was based on, for scoping the next run: documents whose
    // entry (and every cross-document input) is reference-identical to the last run cannot have
    // different diagnostics and are skipped. Guarded by _publishLock.
    private GameIndex? _lastRunIndex;
    private int _pendingVersion;

    /// <param name="options">
    ///     Carries the debounce window. Rapid consecutive index changes (a workspace-wide rename)
    ///     are batched within it, and a test that wants every change published sets it to zero.
    /// </param>
    protected DiagnosticsPublisherBase(
        IDiagnosticsSink sink,
        IGameIndexService indexService,
        IGameWorkspaceHost workspaceHost,
        ServerOptions options,
        ILogger logger,
        IGlobalSuppressionStore globalSuppressions,
        IProjectLayerMap layerMap,
        IMessageCatalog messages)
    {
        _layerMap = layerMap;
        _messages = messages;
        _sink = sink;
        _workspaceHost = workspaceHost;
        _debounceMs = (int)options.DiagnosticsDebounce.TotalMilliseconds;
        _clock = options.Clock;
        _logger = logger;
        _globalSuppressions = globalSuppressions;
        _indexService = indexService;
        indexService.IndexChanged += OnIndexChanged;
    }

    protected abstract string FileExtension { get; }

    /// <summary>Feature-flag gate: while false, index changes publish nothing.</summary>
    protected virtual bool DiagnosticsEnabled => true;

    /// <summary>
    ///     Republishes every open document of this language against the current index.
    ///     <para>
    ///         The per-document skip that <see cref="RunPublish" /> applies is deliberately bypassed:
    ///         it compares index references to decide what can have changed, and the reason for
    ///         republishing here is something the index does not model at all.
    ///     </para>
    /// </summary>
    public virtual Task RepublishAllAsync(CancellationToken ct)
    {
        if (!DiagnosticsEnabled) return Task.CompletedTask;

        lock (_publishLock)
        {
            _lastRunIndex = null;
            RunPublish(_indexService.Current);
        }

        return Task.CompletedTask;
    }

    /// <summary>
    ///     Applies the project-wide suppressions to what is already published, after one was added.
    ///     <para>
    ///         Nothing is analysed again: a suppression decides which findings are shown, never what
    ///         is found. Each document's last published set is filtered once more and sent only where
    ///         that removed something; a document the new suppression does not touch is left alone.
    ///     </para>
    /// </summary>
    public virtual Task ApplyGlobalSuppressionsAsync(CancellationToken ct)
    {
        if (!DiagnosticsEnabled) return Task.CompletedTask;

        List<PublishDiagnosticsParams> sent;
        lock (_sent)
        {
            sent = [.. _sent.Values];
        }

        foreach (var previous in sent)
        {
            ct.ThrowIfCancellationRequested();
            var before = previous.Diagnostics.ToList();
            var after = FilterSuppressed(before, []);
            if (after.Count == before.Count) continue;

            Publish(new PublishDiagnosticsParams
            {
                Uri = previous.Uri,
                Version = previous.Version,
                Diagnostics = new Container<Diagnostic>(after)
            });
        }

        return Task.CompletedTask;
    }

    protected abstract void PublishForDocument(string uri, string text, GameIndex index);

    /// <summary>
    ///     Republishes one document against the current index, when it is open. For an input the
    ///     index does not carry - a finding arriving from outside, such as the Lua analyzer's -
    ///     that changes one document's diagnostics and no other.
    /// </summary>
    protected void RepublishDocument(string uri)
    {
        if (!DiagnosticsEnabled || !_workspaceHost.TryGet(uri, out var doc)) return;

        lock (_publishLock)
        {
            try
            {
                PublishForDocument(doc.Uri, doc.Text, _indexService.Current);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Unhandled exception republishing diagnostics for {Uri}", doc.Uri);
            }
        }
    }

    /// <summary>
    ///     Drops every diagnostic silenced by <paramref name="ranges" /> or by a project-wide
    ///     suppression. This is where "suppressed" is defined for all languages - the merge with the
    ///     global store and the fail-safe on unnameable diagnostics live here, so a language decides
    ///     only <em>where</em> in its pipeline to apply it, never <em>what it means</em>.
    ///     <para>
    ///         Callers apply it where they hold both the diagnostics and the parsed document the
    ///         ranges come from, which every publisher already does when it builds them. Filtering
    ///         at publish time instead would re-resolve the document for a second time, and would
    ///         read the saved text rather than the staged text an on-demand caller passed in.
    ///     </para>
    /// </summary>
    protected IReadOnlyList<Diagnostic> FilterSuppressed(
        IReadOnlyList<Diagnostic> diagnostics, IReadOnlyList<SuppressionRange> ranges)
    {
        if (diagnostics.Count == 0) return diagnostics;

        var global = _globalSuppressions.GetAll();
        if (ranges.Count == 0 && global.Count == 0) return diagnostics;

        var suppressions = new DocumentSuppressions(ranges, global);
        return diagnostics.Where(d => !IsSuppressed(d, suppressions)).ToList();
    }

    protected void Publish(PublishDiagnosticsParams p)
    {
        var key = p.Uri.ToString();
        lock (_sent)
        {
            if (p.Diagnostics.Any())
                _sent[key] = p;
            else
                _sent.Remove(key);
        }

        _sink.Publish(WithOrigin(p));
    }

    /// <summary>
    ///     Stamps where a diagnostic came from. One server runs per open project, so a Problems
    ///     view is fed by several servers at once: the <c>source</c> names the project that raised
    ///     it, and a diagnostic on a dependency's document names that layer in its related
    ///     information. Applied here, once, rather than at every site that builds a
    ///     <see cref="Diagnostic" />; a source a producer set itself is kept.
    /// </summary>
    private PublishDiagnosticsParams WithOrigin(PublishDiagnosticsParams p)
    {
        if (!p.Diagnostics.Any())
            return p;

        var source = SourceName;
        string? layerName = null;
        var layers = _layerMap.Layers;
        if (layers.Count > 0)
        {
            var topRank = layers.Max(l => l.Rank);
            var project = _layerMap.GetLayerName(topRank);
            if (!string.IsNullOrEmpty(project))
                source = $"{SourceName} ({project})";
            else
                _logger.LogDebug("Diagnostic origin: the top layer (rank {Rank}) has no name; {Count} layer(s) known",
                    topRank, layers.Count);

            // In the server's own form, which the layer map's prefixes are written in. The protocol's
            // spelling of a drive ("c%3A") matches none of them and reads as the top layer, and its
            // unencoded one turns a folder that is really named %41 into A.
            var (rank, name) = _layerMap.GetLayer(DocumentUris.Normalize(p.Uri.ToString()));
            if (rank < topRank)
                layerName = name;
        }

        var layerLabel = layerName is null ? null : _messages.Format("Diagnostics_Layer", layerName);
        var stamped = p.Diagnostics.Select(d => Stamp(d, source, layerLabel, p.Uri)).ToList();
        return new PublishDiagnosticsParams
        {
            Uri = p.Uri,
            Version = p.Version,
            Diagnostics = new Container<Diagnostic>(stamped)
        };
    }

    private static Diagnostic Stamp(Diagnostic d, string source, string? layerLabel, DocumentUri uri)
    {
        var related = d.RelatedInformation;
        if (layerLabel is not null)
        {
            var mine = new DiagnosticRelatedInformation
            {
                Location = new Location { Uri = uri, Range = d.Range },
                Message = layerLabel
            };
            related = related is null
                ? new Container<DiagnosticRelatedInformation>(mine)
                : new Container<DiagnosticRelatedInformation>(related.Append(mine));
        }

        return new Diagnostic
        {
            Range = d.Range,
            Severity = d.Severity,
            Code = d.Code,
            CodeDescription = d.CodeDescription,
            // The producers stamp the server's id; that is what the project tag replaces. A source
            // that is not ours (a producer forwarding another tool's finding) stays as it is.
            Source = d.Source is null || d.Source == AppProperties.LspServerId ? source : d.Source,
            Message = d.Message,
            Tags = d.Tags,
            RelatedInformation = related,
            Data = d.Data
        };
    }

    /// <summary>
    ///     A diagnostic with no parseable id cannot be named by a suppression, so it always
    ///     survives. That is the safe direction: an unsuppressable diagnostic stays visible, and is
    ///     never silently dropped for lacking a code.
    /// </summary>
    private static bool IsSuppressed(Diagnostic diagnostic, DocumentSuppressions suppressions)
    {
        return diagnostic.Code?.String is { } code
               && DiagnosticId.TryParse(code, out var id)
               && suppressions.IsSuppressed(id, diagnostic.Range.Start.Line);
    }

    protected void ClearAllPublished()
    {
        // Under the lock the publish run holds while it reads and replaces this record: cleared
        // beside a run, the two left it holding what one of them had just emptied.
        lock (_publishLock)
        {
            foreach (var uri in _lastPublishedUris)
                Publish(EmptyParams(uri));
            _lastPublishedUris = [];
        }
    }

    /// <summary>
    ///     Publishes one document as a publish run does: under the publish lock, against the index as
    ///     it is now, and with a failure logged and answered by empty diagnostics. For a publisher that
    ///     walks the documents itself, as a validation of the whole workspace does.
    /// </summary>
    /// <param name="uri">The document.</param>
    /// <param name="read">
    ///     Its text as it is now, or null when there is none. Read under the lock: read before it, a
    ///     document edited and published in between was published once more with the text from before the
    ///     edit.
    /// </param>
    /// <returns>Whether there was a text to publish for.</returns>
    /// <remarks>
    ///     A walk over every document takes long enough for the index to change under it. Against one
    ///     snapshot taken at its start, a document edited meanwhile and published against the newer
    ///     index was overwritten with the result for the older one; outside the lock, the two could
    ///     publish the same document at once; and without the guard one failing document ended the
    ///     walk for all that followed.
    /// </remarks>
    protected bool PublishAgainstCurrent(string uri, Func<string?> read)
    {
        lock (_publishLock)
        {
            if (read() is not { } text) return false;
            PublishGuarded(uri, text, _indexService.Current);
            return true;
        }
    }

    private void PublishGuarded(string uri, string text, GameIndex index)
    {
        try
        {
            PublishForDocument(uri, text, index);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unhandled exception publishing diagnostics for {Uri}; sending empty diagnostics",
                uri);
            Publish(EmptyParams(uri));
        }
    }

    /// <summary>
    ///     Whether this publisher also publishes for documents that are not open, as a workspace validation
    ///     does. Its record of published documents then holds closed ones too, and a closed one the index no
    ///     longer holds - a file deleted - is cleared by the next publish run.
    /// </summary>
    protected virtual bool PublishesClosedDocuments => false;

    /// <summary>
    ///     Clears every document problems were sent for that is not open and that <paramref name="keep" />
    ///     does not keep. Taken from the record of what was sent, so a closed document is cleared as well.
    /// </summary>
    protected void ClearSentExcept(Func<string, bool> keep)
    {
        lock (_publishLock)
        {
            string[] sent;
            lock (_sent)
                // In the server's own form: these are compared with the open documents and handed
                // back to the protocol, and its unencoded spelling has a bare # where a folder has one.
                sent = [.. _sent.Values.Select(p => DocumentUris.Normalize(p.Uri.ToString()))];

            var open = new HashSet<string>(_workspaceHost.All.Select(d => d.Uri), DocumentUris.Comparer);
            foreach (var uri in sent)
                if (!open.Contains(uri) && !keep(uri))
                    Publish(EmptyParams(uri));
        }
    }

    protected static PublishDiagnosticsParams EmptyParams(string uri)
    {
        return new PublishDiagnosticsParams
        {
            Uri = DocumentUri.From(uri),
            Diagnostics = new Container<Diagnostic>()
        };
    }

    private void OnIndexChanged(GameIndex newIndex)
    {
        if (_debounceMs <= 0)
        {
            lock (_publishLock)
            {
                RunPublish(newIndex);
            }

            return;
        }

        // Assign a version to this change. Only the highest version (the latest
        // IndexChanged after the debounce window) actually runs diagnostics. It runs them against
        // the index as it is by then, not against the snapshot it was handed: a writer reads the
        // index and then raises the event, and another writer can do both in between, so the
        // snapshot handed over last can be the older one.
        var version = Interlocked.Increment(ref _pendingVersion);
        // The wait is started here, by whoever raised the change: a clock that is moved right after the
        // change finds its timer, where one started on the pool thread below might not be there yet.
        var window = Task.Delay(TimeSpan.FromMilliseconds(_debounceMs), _clock);
        _ = Task.Run(async () =>
        {
            await window;
            if (Volatile.Read(ref _pendingVersion) != version) return;
            lock (_publishLock)
            {
                if (Volatile.Read(ref _pendingVersion) != version) return;
                RunPublish(_indexService.Current);
            }
        });
    }

    private void RunPublish(GameIndex index)
    {
        if (!DiagnosticsEnabled) return;

        var openDocs = _workspaceHost.All
            .Where(d => d.PublishDiagnostics)
            .Where(d => Path.GetExtension(d.Uri).Equals(FileExtension, StringComparison.OrdinalIgnoreCase))
            .ToList();
        var openUris = new HashSet<string>(openDocs.Select(d => d.Uri), DocumentUris.Comparer);

        // Reference-diff against the last run: a document's diagnostics can only change when its
        // own Documents entry changed or when any other part of the index did, since a rule may read
        // all of it. GameIndex is an immutable record, so unchanged parts keep their references across
        // updates; a content-only edit replaces just the edited document's entry. A test holds this
        // list against the record.
        var last = _lastRunIndex;
        var crossDocInputsChanged = last is null
                                    || !ReferenceEquals(last.WorkspaceDefinitions, index.WorkspaceDefinitions)
                                    || !ReferenceEquals(last.WorkspaceReferences, index.WorkspaceReferences)
                                    || !ReferenceEquals(last.WorkspaceLuaVariables, index.WorkspaceLuaVariables)
                                    || !ReferenceEquals(last.WorkspaceGroupMemberships, index.WorkspaceGroupMemberships)
                                    || !ReferenceEquals(last.WorkspaceNameHashes, index.WorkspaceNameHashes)
                                    || !ReferenceEquals(last.Baseline, index.Baseline)
                                    || !ReferenceEquals(last.BaselineNameHashes, index.BaselineNameHashes)
                                    || !ReferenceEquals(last.Localisation, index.Localisation)
                                    || !ReferenceEquals(last.AssetFiles, index.AssetFiles)
                                    || !ReferenceEquals(last.ModelBones, index.ModelBones)
                                    || !ReferenceEquals(last.ModelTextures, index.ModelTextures)
                                    || !ReferenceEquals(last.ModelProxies, index.ModelProxies)
                                    || !ReferenceEquals(last.ModelParts, index.ModelParts)
                                    || !ReferenceEquals(last.ParticleSystems, index.ParticleSystems)
                                    || !ReferenceEquals(last.WorkspaceDynamicEnumValues,
                                        index.WorkspaceDynamicEnumValues)
                                    || !ReferenceEquals(last.WorkspaceEnumValueDefinitions,
                                        index.WorkspaceEnumValueDefinitions)
                                    || !ReferenceEquals(last.LoadOrder, index.LoadOrder);

        // A rule may read another document's tags - a hardpoint file is checked against the units that
        // attach it, a variant against its base - so a content-only edit also re-publishes every open
        // document it is related to: one that defines a name the edited document references, or
        // references a name it defines.
        var related = crossDocInputsChanged ? null : RelatedToChanged(last!, index, openUris);

        foreach (var doc in openDocs)
        {
            if (!crossDocInputsChanged
                && _lastPublishedUris.Contains(doc.Uri)
                && ReferenceEquals(last!.Documents.GetValueOrDefault(doc.Uri),
                    index.Documents.GetValueOrDefault(doc.Uri))
                && !related!.Contains(doc.Uri))
                continue;

            PublishGuarded(doc.Uri, doc.Text, index);
        }

        foreach (var uri in _lastPublishedUris)
            if (!openUris.Contains(uri))
                Publish(EmptyParams(uri));

        if (PublishesClosedDocuments)
            ClearSentExcept(index.Documents.ContainsKey);

        _lastPublishedUris = openUris;
        _lastRunIndex = index;
    }

    /// <summary>The open documents a definition or reference relates to a document whose entry changed.</summary>
    private static HashSet<string> RelatedToChanged(GameIndex last, GameIndex index, HashSet<string> openUris)
    {
        var defined = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var referenced = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        void Collect(DocumentIndex? document)
        {
            if (document is null) return;
            foreach (var symbol in document.Symbols) defined.Add(symbol.Id);
            foreach (var reference in document.References) referenced.Add(reference.TargetId);
        }

        foreach (var (uri, document) in index.Documents)
            if (!ReferenceEquals(last.Documents.GetValueOrDefault(uri), document))
            {
                Collect(document);
                Collect(last.Documents.GetValueOrDefault(uri));
            }

        foreach (var (uri, document) in last.Documents)
            if (!index.Documents.ContainsKey(uri))
                Collect(document);

        var related = new HashSet<string>(DocumentUris.Comparer);
        if (defined.Count == 0 && referenced.Count == 0) return related;
        foreach (var uri in openUris)
            if (index.Documents.GetValueOrDefault(uri) is { } document &&
                (document.Symbols.Any(s => referenced.Contains(s.Id)) ||
                 document.References.Any(r => defined.Contains(r.TargetId))))
                related.Add(uri);
        return related;
    }
}
