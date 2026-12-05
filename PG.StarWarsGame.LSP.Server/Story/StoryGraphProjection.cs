// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.Symbols;
using PG.StarWarsGame.LSP.Story.Graph;
using PG.StarWarsGame.LSP.Story.Model;

namespace PG.StarWarsGame.LSP.Server.Story;

/// <summary>
///     Projects a campaign model to the filtered graph the webview renders. Shared by
///     <see cref="GetStoryGraphHandler" /> (over the committed model) and
///     <see cref="PreviewStoryGraphHandler" /> (over a model built from the staged working copy),
///     so a preview looks exactly like the committed graph would after Save.
/// </summary>
internal static class StoryGraphProjection
{
    /// <summary>
    ///     Whether a plot is registered as <c>Active_Plot</c> or <c>Suspended_Plot</c> by the
    ///     faction's manifest - a property of the THREAD, not of an event.
    ///     <para>
    ///         Not the same question as an event's lifecycle, which is why it is its own filter: a
    ///         suspended plot's events read Inactive, and so does an event in a running plot whose
    ///         prereq has not fired. Filtering by lifecycle cannot separate the two.
    ///     </para>
    /// </summary>
    private const string Active = "Active";

    private const string Suspended = "Suspended";

    /// <summary>What leads TO the anchored event, rather than what it leads to.</summary>
    private const string Upstream = "Upstream";

    /// <summary>The whole path through the anchored event - both directions at once.</summary>
    private const string Both = "Both";

    /// <param name="model">The assembled campaign.</param>
    /// <param name="nameFilter">A pattern an event's label must answer, or null for every event.</param>
    /// <param name="branch">The branch an event must belong to, or null for every branch.</param>
    /// <param name="lifecycle">The lifecycle an event must be in, or null for every lifecycle.</param>
    /// <param name="reachableFrom">The event the reachability filter is anchored on, or null for none.</param>
    /// <param name="plotState"><c>Active</c> or <c>Suspended</c> to show only such plots, or null for both.</param>
    /// <param name="reachableDirection"><c>Upstream</c>, <c>Both</c>, or null for downstream of the anchored event.</param>
    /// <param name="scope">The battle whose panel asks, or null for the galactic level.</param>
    /// <param name="readOnlyOwner">
    ///     The referenced project that owns a thread, or null when this workspace may edit it. A
    ///     thread that comes in through a referenced project is read-only, and the node names its
    ///     owner rather than letting the client offer an edit the command boundary would refuse.
    ///     Omitted means everything is editable, which is the unlayered case and every existing
    ///     caller.
    /// </param>
    /// <param name="nameFilterMode">
    ///     How <paramref name="nameFilter" /> is read - see <see cref="NamePattern" />. Null is
    ///     plain text.
    /// </param>
    public static GetStoryGraphResult Project(
        StoryCampaignModel model, string? nameFilter, string? branch, string? lifecycle,
        string? reachableFrom, string? plotState = null, string? reachableDirection = null,
        string? scope = null, Func<string?, string?>? readOnlyOwner = null,
        string? nameFilterMode = null)
    {
        var nameAnswers = NamePattern.Compile(nameFilter, nameFilterMode);
        // The scope decides which nodes a panel can show at all; the filters below then choose
        // among them. Lifecycles and reachability still come from the WHOLE graph, because a
        // battle's event is armed by the same campaign whichever panel shows it.
        var scoped = StoryGraphScoper.Scope(model, scope);
        // Null or empty is every plot the manifest registers, in either state - a suspended plot is
        // part of the chain, waiting for something to resume it.
        var wantSuspended = string.Equals(plotState, Suspended, StringComparison.OrdinalIgnoreCase);
        var wantActive = string.Equals(plotState, Active, StringComparison.OrdinalIgnoreCase);
        var evaluator = new StoryEvaluator(model.Graph);
        var state = StoryRuntimeState.Initial with
        {
            SuspendedThreads = StoryRuntimeState.Initial.SuspendedThreads.Union(model.SuspendedThreadUris)
        };
        // Not cached, though it is a fixpoint over every event and every request recomputes it: caching
        // it per model was measured on the shipped Underworld campaign (2196 nodes) at 135 -> 132 ms,
        // so the cost is the RESULT - 2196 node DTOs built and serialised - not this (#131).
        var reachable = evaluator.ComputeReachableEvents();
        var eventOf = model.Graph.Nodes.Where(n => n.Event is not null)
            .ToDictionary(n => n.Id, n => n.Event!, StringComparer.Ordinal);
        // A battle's stand-in says where the battle comes in the order of play - the galactic
        // scope is the only one that holds stand-ins, so no other scope finds any.
        var battleOrderOf = new Dictionary<string, StoryBattleOrderDto>(StringComparer.Ordinal);
        foreach (var battle in model.Battles)
            battleOrderOf.TryAdd(StoryGraphScoper.TacticalNodeId(battle.Key),
                new StoryBattleOrderDto(battle.Rank, model.Battles.Count));

        // Filters select EVENT nodes; virtual nodes and edges survive when both endpoints do.
        var keptEvents = new HashSet<string>(StringComparer.Ordinal);
        foreach (var node in scoped.Nodes.Where(n => n.Kind == StoryNodeKind.Event))
        {
            if (!nameAnswers(node.Label)) continue;
            if (branch is { Length: > 0 } branchFilter &&
                !string.Equals(node.Event!.Branch, branchFilter, StringComparison.OrdinalIgnoreCase)) continue;
            if (lifecycle is { Length: > 0 } lifecycleFilter &&
                !string.Equals(evaluator.GetLifecycle(node.Id, state).ToString(), lifecycleFilter,
                    StringComparison.OrdinalIgnoreCase)) continue;

            // The node's own thread decides, so a virtual node follows the events it joins - which
            // the pass below already arranges.
            if (wantActive || wantSuspended)
            {
                var suspended = node.ThreadUri is not null
                                && model.SuspendedThreadUris.Contains(node.ThreadUri);
                if (suspended != wantSuspended) continue;
            }

            keptEvents.Add(node.Id);
        }

        HashSet<string>? closure = null;
        if (reachableFrom is { Length: > 0 } fromId)
        {
            closure = Closure(scoped, fromId, reachableDirection);
            keptEvents.IntersectWith(closure);
        }

        // A virtual node survives when an edge joins it to a kept event. A battle's exit portal
        // is the exception: it stands for the galactic listener that fires on the outcome, and
        // its one edge is the "outcome" link from the entry portal - so it follows the portal it
        // hangs off, or the battle would show its way in and never its way out.
        var keptVirtual = new HashSet<string>(StringComparer.Ordinal);
        foreach (var node in scoped.Nodes.Where(n => n.Kind != StoryNodeKind.Event))
            if (scoped.Edges.Any(e =>
                    (e.FromId == node.Id && keptEvents.Contains(e.ToId)) ||
                    (e.ToId == node.Id && keptEvents.Contains(e.FromId))))
                keptVirtual.Add(node.Id);
        var portals = scoped.Nodes.Where(n => n.Kind == StoryNodeKind.GalacticPortal).Select(n => n.Id)
            .ToHashSet(StringComparer.Ordinal);
        // A chain asked for from a portal, or reaching one, keeps the portal: it is the end of the
        // battle the walk arrived at, even when no event of the battle lies on the way.
        if (closure is not null)
            keptVirtual.UnionWith(portals.Where(closure.Contains));
        foreach (var edge in scoped.Edges)
            if (portals.Contains(edge.FromId) && portals.Contains(edge.ToId) && keptVirtual.Contains(edge.FromId))
                keptVirtual.Add(edge.ToId);

        var keptNodes = new List<StoryGraphNodeDto>();
        var keptIds = new HashSet<string>(StringComparer.Ordinal);
        foreach (var node in scoped.Nodes)
        {
            var keep = node.Kind == StoryNodeKind.Event
                ? keptEvents.Contains(node.Id)
                : keptVirtual.Contains(node.Id);
            if (!keep) continue;

            keptIds.Add(node.Id);
            // A portal stands for an event in the other scope: it carries that event's type, so a
            // battle panel can tell the victory listener from the loss listener among its exits.
            var portalEvent = node.PortalTarget is { } target ? eventOf.GetValueOrDefault(target) : null;
            keptNodes.Add(new StoryGraphNodeDto(
                node.Id, node.Kind.ToString(), node.Label, node.ThreadUri,
                node.Event?.NameRange.StartLine,
                node.Event?.EventType ?? portalEvent?.EventType, node.Event?.RewardType, node.Event?.Branch,
                node.Kind == StoryNodeKind.Event
                    ? evaluator.GetLifecycle(node.Id, state).ToString()
                    : null,
                node.Kind != StoryNodeKind.Event || reachable.Contains(node.Id),
                node.Event?.EventParams.Select(p => new StoryParamValueDto(p.Position, p.RawValue)).ToList(),
                node.Event?.RewardParams.Select(p => new StoryParamValueDto(p.Position, p.RawValue)).ToList(),
                node.Event?.Perpetual ?? false,
                node.Event?.StoryDialog,
                node.Event?.StoryChapter,
                node.PortalTarget,
                readOnlyOwner?.Invoke(node.ThreadUri),
                node.Kind == StoryNodeKind.TacticalPlot ? battleOrderOf.GetValueOrDefault(node.Id) : null));
        }

        var edges = scoped.Edges
            .Where(e => keptIds.Contains(e.FromId) && keptIds.Contains(e.ToId))
            .Select(e => new StoryGraphEdgeDto(e.FromId, e.ToId, e.Kind.ToString(), e.Label))
            .ToList();

        // Facets describe the SCOPE, not the filtered result: what you could switch to is
        // worthless once the filter has already removed everything you might switch to, but a
        // battle's thread picker must not offer the galaxy's files either.
        return new GetStoryGraphResult(keptNodes, edges, null, Facet(scoped, n => n.Event?.Branch),
            Facet(scoped, n => n.ThreadUri));
    }

    private static List<string> Facet(StoryGraph graph, Func<StoryNode, string?> of)
    {
        // Events only: a script state's "thread" is its .lua uri and a portal has none, and the
        // thread facet backs the picker for placing a NEW event, which no script file can host.
        return graph.Nodes
            .Where(n => n.Kind == StoryNodeKind.Event)
            .Select(of)
            .Where(v => !string.IsNullOrEmpty(v))
            .Select(v => v!)
            .Distinct(StringComparer.Ordinal)
            .Order(StringComparer.Ordinal)
            .ToList();
    }

    /// <summary>
    ///     Everything the reachable-from filter keeps, in the direction asked for.
    /// </summary>
    /// <remarks>
    ///     Downstream - "what does this lead to" - is the original filter and the default, so a client
    ///     that sends no direction, or one this build does not know, gets exactly what it used to.
    ///     Upstream is the inverse an author asked for - "what leads here" - and Both is the union,
    ///     which is the whole path through the event.
    /// </remarks>
    private static HashSet<string> Closure(StoryGraph graph, string fromId, string? direction)
    {
        var upstream = string.Equals(direction, Upstream, StringComparison.OrdinalIgnoreCase);
        var both = string.Equals(direction, Both, StringComparison.OrdinalIgnoreCase);

        if (!upstream && !both) return Walk(graph, fromId, false);
        if (upstream) return Walk(graph, fromId, true);

        var closure = Walk(graph, fromId, false);
        closure.UnionWith(Walk(graph, fromId, true));
        return closure;
    }

    /// <summary>Transitive closure from <paramref name="fromId" />, following edges backwards when asked.</summary>
    private static HashSet<string> Walk(StoryGraph graph, string fromId, bool backwards)
    {
        var next = backwards
            ? graph.Edges.ToLookup(e => e.ToId, e => e.FromId, StringComparer.Ordinal)
            : graph.Edges.ToLookup(e => e.FromId, e => e.ToId, StringComparer.Ordinal);

        var closure = new HashSet<string>(StringComparer.Ordinal) { fromId };
        var queue = new Queue<string>([fromId]);
        while (queue.Count > 0)
            foreach (var id in next[queue.Dequeue()])
                if (closure.Add(id))
                    queue.Enqueue(id);
        return closure;
    }
}