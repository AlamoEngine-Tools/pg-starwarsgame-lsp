// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Persistence;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Persistence;
using PG.StarWarsGame.LSP.Server.Project;
using PG.StarWarsGame.LSP.Server.Startup;

namespace PG.StarWarsGame.LSP.Server.Story;

/// <summary>
///     One saved node position. The node is named by its thread and event here, in memory - the
///     file on disk holds the two hashed together and nothing else.
/// </summary>
/// <param name="NodeId">
///     Set for a virtual node - a junction, portal, tactical stub or script state - which has no
///     thread and event to be named by; the thread and event are then empty.
/// </param>
public sealed record StoryLayoutEntry(string ThreadUri, string EventName, double X, double Y, string? NodeId = null);

/// <summary>A node the caller is holding, and can therefore name a stored key with.</summary>
public sealed record StoryLayoutNode(string ThreadUri, string EventName, string? NodeId = null);

/// <summary>An edge the caller is holding: its two ends and its kind.</summary>
public sealed record StoryLayoutEdge(StoryLayoutNode From, StoryLayoutNode To, string Kind);

/// <summary>A point on the canvas, in the coordinates node positions use.</summary>
public sealed record StoryLayoutPoint(double X, double Y);

/// <summary>The corners an author set on an edge, in the order the edge passes them.</summary>
public sealed record StoryLayoutWaypoints(StoryLayoutEdge Edge, IReadOnlyList<StoryLayoutPoint> Points);

/// <summary>Per campaign-faction story graph layout persistence.</summary>
public interface IStoryLayoutStore
{
    /// <summary>
    ///     The saved positions for a graph, for the nodes it actually has.
    ///     <para>
    ///         The nodes are passed in because the file names them by key: turning a key back into
    ///         a thread and an event is only possible against the candidates the caller is holding,
    ///         and that is deliberate - it is what stops the file from carrying either.
    ///     </para>
    /// </summary>
    IReadOnlyList<StoryLayoutEntry> Get(StoryModelKey key, IReadOnlyList<StoryLayoutNode> nodes);

    /// <summary>Upserts by node; entries not mentioned keep their stored position.</summary>
    void Set(StoryModelKey key, IReadOnlyList<StoryLayoutEntry> entries);

    /// <summary>
    ///     The saved corners of the edges the caller is holding, for those that have any. Named
    ///     against the caller's edges for the reason <see cref="Get" /> is.
    /// </summary>
    IReadOnlyList<StoryLayoutWaypoints> GetWaypoints(StoryModelKey key, IReadOnlyList<StoryLayoutEdge> edges);

    /// <summary>
    ///     Upserts by edge; an edge with no points left loses its entry, and edges not mentioned keep
    ///     theirs. Node positions are untouched.
    /// </summary>
    void SetWaypoints(StoryModelKey key, IReadOnlyList<StoryLayoutWaypoints> waypoints);
}

/// <summary>
///     JSON sidecar under the project's <c>.aetswg/</c> directory (<c>story-layout.json</c>), held
///     by a <see cref="SidecarStore{T}" />. Layout is editor state, not game data - it deliberately
///     lives next to the index caches, not in the mod's xml tree. Without a .pgproj the store
///     degrades to in-memory. Orphaned entries (deleted events) are harmless and left in place. A file
///     that cannot be read is kept as it is: a layout is not saved over it, and the reader is told once.
/// </summary>
public sealed class StoryLayoutStore : IStoryLayoutStore
{
    private readonly Lock _gate = new();
    private readonly ProjectDocumentKeys _keys;
    private readonly SidecarStore<StoryLayoutDocument.Payload> _store;

    public StoryLayoutStore(
        IModProjectReloadService reloadService,
        IFileHelper fileHelper,
        ILogger<StoryLayoutStore> logger,
        IMessageCatalog messages,
        IUserNotifier notifier)
    {
        _keys = new ProjectDocumentKeys(reloadService, fileHelper);
        _store = new SidecarStore<StoryLayoutDocument.Payload>(
            "story-layout.json", StoryLayoutDocument.TypeName,
            StoryLayoutDocument.InventoryUsing(_keys.NodeKeyForBaseName, BucketKey),
            new AetswgSidecarLocator(reloadService), fileHelper, logger,
            () => new StoryLayoutDocument.Payload(), messages, tell: notifier.ShowWarning);
    }

    public IReadOnlyList<StoryLayoutEntry> Get(StoryModelKey key, IReadOnlyList<StoryLayoutNode> nodes)
    {
        lock (_gate)
        {
            var graphs = _store.Load().Value.Graphs;

            // Only the nodes this graph holds can be named, which is also the filter: an entry
            // whose event is not in the campaign any more simply does not come back.
            var byKey = new Dictionary<Guid, StoryLayoutNode>();
            foreach (var node in nodes)
                if (KeyOf(node.ThreadUri, node.EventName, node.NodeId) is { } nodeKey)
                    byKey[nodeKey] = node;

            var stored = graphs.TryGetValue(GraphKeyOf(key), out var scoped)
                ? scoped
                // A sidecar written before layouts were faction-scoped keyed by the campaign alone.
                // Both factions read it once, which is right: an entry names a node, so each graph
                // picks up only the positions of nodes it actually has. The next Set writes the
                // scoped key and the old entry stops being consulted.
                : graphs.GetValueOrDefault(
                    ProjectDocumentKeys.LegacyGraphKey(key.Campaign).ToString()) ?? [];

            return stored
                .Where(e => byKey.ContainsKey(e.Key))
                .Select(e => new StoryLayoutEntry(
                    byKey[e.Key].ThreadUri, byKey[e.Key].EventName, e.X, e.Y, byKey[e.Key].NodeId))
                .ToList();
        }
    }

    public void Set(StoryModelKey key, IReadOnlyList<StoryLayoutEntry> entries)
    {
        lock (_gate)
        {
            var document = _store.Load().Value;
            if (!document.Graphs.TryGetValue(GraphKeyOf(key), out var existing))
                document.Graphs[GraphKeyOf(key)] = existing = [];

            foreach (var entry in entries)
            {
                // A thread outside the project has no key that survives a clone, so there is
                // nothing worth writing down for it.
                if (KeyOf(entry.ThreadUri, entry.EventName, entry.NodeId) is not { } nodeKey) continue;

                var index = existing.FindIndex(e => e.Key == nodeKey);
                var updated = new StoryLayoutDocument.Entry { Key = nodeKey, X = entry.X, Y = entry.Y };

                if (index >= 0) existing[index] = updated;
                else existing.Add(updated);
            }

            _store.TrySave(document, out _);
        }
    }

    public IReadOnlyList<StoryLayoutWaypoints> GetWaypoints(
        StoryModelKey key, IReadOnlyList<StoryLayoutEdge> edges)
    {
        lock (_gate)
        {
            if (!_store.Load().Value.Waypoints.TryGetValue(GraphKeyOf(key), out var stored)) return [];

            var byKey = new Dictionary<Guid, StoryLayoutEdge>();
            foreach (var edge in edges)
                if (EdgeKeyOf(edge) is { } edgeKey)
                    byKey[edgeKey] = edge;

            return
            [
                .. stored
                    .Where(e => byKey.ContainsKey(e.Key) && e.Points.Count > 0)
                    .Select(e => new StoryLayoutWaypoints(
                        byKey[e.Key], [.. e.Points.Select(p => new StoryLayoutPoint(p.X, p.Y))]))
            ];
        }
    }

    public void SetWaypoints(StoryModelKey key, IReadOnlyList<StoryLayoutWaypoints> waypoints)
    {
        lock (_gate)
        {
            var document = _store.Load().Value;
            if (!document.Waypoints.TryGetValue(GraphKeyOf(key), out var existing))
                document.Waypoints[GraphKeyOf(key)] = existing = [];

            foreach (var (edge, points) in waypoints)
            {
                // An end outside the project has no key that survives a clone, as for a position.
                if (EdgeKeyOf(edge) is not { } edgeKey) continue;

                existing.RemoveAll(e => e.Key == edgeKey);
                if (points.Count > 0)
                    existing.Add(new StoryLayoutDocument.EdgeWaypoints
                    {
                        Key = edgeKey,
                        Points = [.. points.Select(p => new StoryLayoutDocument.Point { X = p.X, Y = p.Y })]
                    });
            }

            if (existing.Count == 0) document.Waypoints.Remove(GraphKeyOf(key));
            _store.TrySave(document, out _);
        }
    }

    /// <summary>
    ///     A version-zero bucket name to its key. Those buckets were <c>campaign/faction</c>, or the
    ///     campaign alone before layouts were faction-scoped; both are hashed as what they were.
    /// </summary>
    private static Guid BucketKey(string bucket)
    {
        var slash = bucket.IndexOf('/');
        return slash < 0
            ? ProjectDocumentKeys.LegacyGraphKey(bucket)
            : ProjectDocumentKeys.GraphKey(bucket[..slash], bucket[(slash + 1)..]);
    }

    private static string GraphKeyOf(StoryModelKey key)
    {
        return ProjectDocumentKeys.GraphKey(key.Campaign, key.Faction).ToString();
    }

    /// <summary>An event is named by thread and event; anything else by its node id, URIs made relative.</summary>
    private Guid? KeyOf(string threadUri, string eventName, string? nodeId)
    {
        return nodeId is { Length: > 0 } ? _keys.VirtualNodeKey(nodeId) : _keys.NodeKey(threadUri, eventName);
    }

    /// <summary>An edge by its two ends' keys and its kind, hashed together; null when an end has no key.</summary>
    private Guid? EdgeKeyOf(StoryLayoutEdge edge)
    {
        return KeyOf(edge.From.ThreadUri, edge.From.EventName, edge.From.NodeId) is { } from
               && KeyOf(edge.To.ThreadUri, edge.To.EventName, edge.To.NodeId) is { } to
            ? DocumentKey.Composite(from.ToString(), to.ToString(), edge.Kind)
            : null;
    }
}
