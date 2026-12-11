// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Project;
using PG.StarWarsGame.LSP.Server.Symbols;
using PG.StarWarsGame.LSP.Story.Discovery;
using PG.StarWarsGame.LSP.Story.Graph;
using PG.StarWarsGame.LSP.Xml.Completion;

namespace PG.StarWarsGame.LSP.Server.Story;

public sealed class GetStoryPlotsHandler(
    IStoryModelService modelService,
    IGameIndexService indexService)
    : IJsonRpcRequestHandler<GetStoryPlotsParams, GetStoryPlotsResult>
{
    public Task<GetStoryPlotsResult> Handle(GetStoryPlotsParams request, CancellationToken ct)
    {
        // Off the request thread: on a large mod this walks every campaign and faction, and run
        // inline it held every other request - the localisation and Mod Browser feeds among them -
        // until it returned.
        return Task.Run(() => Build(ct), ct);
    }

    private GetStoryPlotsResult Build(CancellationToken ct)
    {
        var chain = modelService.GetChainResult();
        var manifestsByFile = new Dictionary<string, StoryManifestContents>(StringComparer.OrdinalIgnoreCase);
        foreach (var manifest in chain.Manifests)
            manifestsByFile.TryAdd(manifest.ManifestFile, manifest);

        var index = indexService.Current;
        var setByCampaignOrigin = CampaignSets.ByDefinition(index);

        // Every indexed .lua document by its file name. Built once here rather than scanned per
        // script: this runs inside campaign x faction x script, and the scan it replaces was over
        // every document in the workspace - on a large mod that is four nested loops deep.
        var luaUrisByFileName = BuildLuaUriIndex(index);

        var campaigns = new List<StoryCampaignDto>();
        foreach (var campaign in chain.Campaigns)
        {
            ct.ThrowIfCancellationRequested();
            var factions = new List<StoryFactionDto>();
            foreach (var faction in campaign.FactionManifests)
            {
                // Per FACTION, because that is what a model is. Asking for the campaign gave one
                // merged model, and a thread's suspension then read from a chain the player of this
                // faction never runs.
                var model = modelService.GetCampaignModel(campaign.Name, faction.Faction);

                manifestsByFile.TryGetValue(faction.ManifestFile, out var contents);
                List<StoryPlotThreadDto> threads =
                [
                    .. (contents?.ActiveThreads ?? []).Select(thread => Thread(thread, false)),
                    .. (contents?.SuspendedThreads ?? []).Select(thread => Thread(thread, true))
                ];

                List<StoryLuaScriptDto> luaScripts =
                [
                    .. (contents?.LuaScripts ?? []).Select(script =>
                        new StoryLuaScriptDto(script, ResolveLuaUri(script, luaUrisByFileName)))
                ];
                // A battle's plot files and script live in its tactical manifest, which the
                // faction manifest never lists, so they travel with the battle - name and
                // document alike.
                var battles = (model?.Battles ?? [])
                    .Select(b => new StoryBattleDto(b.Key, b.Label, b.EntryEventIds, b.Rank,
                        [
                            .. b.ThreadFiles.Select(file => Thread(file, ResolveUri(file) is { } uri
                                                                         && model!.SuspendedThreadUris.Contains(uri)))
                        ],
                        [
                            .. b.LuaScripts.Select(script =>
                                new StoryLuaScriptDto(script, ResolveLuaUri(script, luaUrisByFileName)))
                        ]))
                    .ToList();
                factions.Add(new StoryFactionDto(faction.Faction, faction.ManifestFile,
                    threads, luaScripts, battles, campaign.AiControl.GetValueOrDefault(faction.Faction)));
                continue;

                // The model resolved every manifest entry to its document when it was assembled,
                // case-insensitively as the engine reads files. That is the one resolution: a
                // thread it holds no entry for was not readable at model time, and stays null.
                string? ResolveUri(string thread)
                {
                    return model?.ThreadUriByFile.GetValueOrDefault(thread);
                }

                StoryPlotThreadDto Thread(string file, bool listedSuspended)
                {
                    var uri = ResolveUri(file);
                    var suspended = listedSuspended && (uri is null || model!.SuspendedThreadUris.Contains(uri));
                    return new StoryPlotThreadDto(file, suspended, uri);
                }
            }

            // A baseline definition carries a game-relative path the editor cannot open.
            var origin = index.Resolve(campaign.Name, "Campaign")?.Origin as FileOrigin;
            var navigable = origin is { IsNavigable: true } ? origin : null;
            var set = SetForCampaign(origin);
            var setTag = SetTagOf(index, navigable, set);
            campaigns.Add(new StoryCampaignDto(campaign.Name, factions, set,
                campaign.PlayerFaction, navigable?.Uri, navigable?.Line, setTag?.TagLine, setTag?.TagColumn));
        }

        return new GetStoryPlotsResult(campaigns);

        // The Campaign_Set a campaign belongs to: resolve the campaign object, then look up the set
        // that records a member at its definition origin (the group index keys set -> members).
        string? SetForCampaign(FileOrigin? origin)
        {
            return origin is not null && setByCampaignOrigin.TryGetValue((origin.Uri, origin.Line), out var set)
                ? set
                : null;
        }
    }

    /// <summary>
    ///     Where a campaign's <c>Campaign_Set</c> value is written, when the project may rewrite it:
    ///     the campaign's own membership of <paramref name="set" /> in a document of the project's
    ///     own layer. A dependency's document is read-only here, so it yields nothing and the
    ///     navigator offers no rename from it.
    /// </summary>
    private static DocumentGroupMembership? SetTagOf(GameIndex index, FileOrigin? definition, string? set)
    {
        if (definition is null || set is null) return null;
        if (!index.Documents.TryGetValue(definition.Uri, out var document)) return null;
        if (document.GroupMemberships.IsDefaultOrEmpty || document.LayerRank < index.LeafLayerRank) return null;

        return document.GroupMemberships.FirstOrDefault(m =>
            string.Equals(m.Membership.GroupKey, set, StringComparison.OrdinalIgnoreCase)
            && string.Equals(m.Membership.MemberTypeName, "Campaign", StringComparison.OrdinalIgnoreCase)
            && m.Membership.MemberOrigin is FileOrigin member
            && member.Uri == definition.Uri && member.Line == definition.Line);
    }

    /// <summary>
    ///     Every indexed <c>.lua</c> document, by its file name.
    ///     <para>
    ///         First wins on a repeated name, which is what the scan this replaces did: it took the
    ///         first URI ending in the name. A duplicate file name across layers is therefore
    ///         resolved the same way it always was.
    ///     </para>
    /// </summary>
    private static Dictionary<string, string> BuildLuaUriIndex(GameIndex index)
    {
        // Keyed by a document name, so compared through the identity fold like every such map.
        var map = new Dictionary<string, string>(DocumentUris.Comparer);
        foreach (var uri in index.Documents.Keys)
        {
            if (!uri.EndsWith(".lua", StringComparison.OrdinalIgnoreCase)) continue;
            var slash = uri.LastIndexOf('/');
            map.TryAdd(slash < 0 ? uri : uri[(slash + 1)..], uri);
        }

        return map;
    }

    // Manifest Lua_Script entries are extensionless engine-cased names; indexed lua documents
    // are keyed by lowercase canonical URI.
    private static string? ResolveLuaUri(string script, Dictionary<string, string> byFileName)
    {
        // The map folds case; the name goes in as the manifest wrote it.
        var fileName = script.EndsWith(".lua", StringComparison.OrdinalIgnoreCase) ? script : script + ".lua";
        return byFileName.GetValueOrDefault(fileName);
    }
}

public sealed class GetStoryGraphHandler(
    IStoryModelService modelService,
    IMessageCatalog messages,
    // The layers decide which nodes are read-only: a dependency's are, the project's own are not.
    IModProjectReloadService reloadService)
    : IJsonRpcRequestHandler<GetStoryGraphParams, GetStoryGraphResult>
{
    public Task<GetStoryGraphResult> Handle(GetStoryGraphParams request, CancellationToken ct)
    {
        var model = modelService.GetCampaignModel(request.Campaign, request.Faction);
        if (model is null)
            return Task.FromResult(new GetStoryGraphResult([], [],
                messages.Format("StoryHandlers_CampaignWasNotFound", request.Campaign)));

        return Task.FromResult(StoryGraphProjection.Project(
            model, request.NameFilter, request.Branch, request.Lifecycle, request.ReachableFrom,
            request.PlotState, request.ReachableDirection, request.Scope,
            uri => DependencyOwnership.ReadOnlyOwner(reloadService.LastWorkspaceConfig, uri),
            request.NameFilterMode));
    }
}

public sealed class GetStoryLayoutHandler(
    IStoryLayoutStore store,
    IStoryModelService models)
    : IJsonRpcRequestHandler<GetStoryLayoutParams, GetStoryLayoutResult>
{
    public Task<GetStoryLayoutResult> Handle(GetStoryLayoutParams request, CancellationToken ct)
    {
        // The sidecar names an event by its thread and event hashed together and anything else by
        // its node id, so the graph's own nodes - the scope's, since a battle's portals exist only
        // there - are what turn those keys back into nodes. A node the campaign no longer has
        // simply gets no entry back.
        var key = new StoryModelKey(request.Campaign, request.Faction);
        var graph = StoryLayoutGraph.Of(models, key, request.Scope);

        var entries = store.Get(key, [.. graph.Nodes.Values])
            .Select(e => new StoryLayoutEntryDto(e.ThreadUri, e.EventName, e.X, e.Y, e.NodeId))
            .ToList();
        // The edges likewise: the graph's own, and of those only the ones with corners come back.
        var edges = store.GetWaypoints(key, [.. graph.Edges.Keys])
            .Select(w => new StoryLayoutEdgeDto(
                graph.Edges[w.Edge].FromId, graph.Edges[w.Edge].ToId, w.Edge.Kind,
                [.. w.Points.Select(p => new StoryLayoutPointDto(p.X, p.Y))]))
            .ToList();
        return Task.FromResult(new GetStoryLayoutResult(entries, Edges: edges));
    }
}

public sealed class SetStoryLayoutHandler(IStoryLayoutStore store, IStoryModelService models)
    : IJsonRpcRequestHandler<SetStoryLayoutParams, SetStoryLayoutResult>
{
    public Task<SetStoryLayoutResult> Handle(SetStoryLayoutParams request, CancellationToken ct)
    {
        var key = new StoryModelKey(request.Campaign, request.Faction);
        if (request.Entries.Count > 0)
            store.Set(key,
            [
                .. request.Entries
                    .Select(e => new StoryLayoutEntry(e.ThreadUri, e.EventName, e.X, e.Y, e.NodeId))
            ]);

        if (request.Edges is not { Count: > 0 } edges) return Task.FromResult(new SetStoryLayoutResult(true));

        // An edge arrives by its node ids; the graph turns them into the ends the sidecar keys. An
        // edge the graph does not hold is dropped rather than guessed.
        var graph = StoryLayoutGraph.Of(models, key, request.Scope);
        store.SetWaypoints(key,
        [
            .. edges
                .Select(e => graph.EdgeOf(e.FromId, e.ToId, e.Kind) is { } edge
                    ? new StoryLayoutWaypoints(edge, [.. e.Waypoints.Select(p => new StoryLayoutPoint(p.X, p.Y))])
                    : null)
                .OfType<StoryLayoutWaypoints>()
        ]);

        return Task.FromResult(new SetStoryLayoutResult(true));
    }
}

/// <summary>
///     A scoped graph's nodes and edges as the layout sidecar names them: an event by thread and
///     event, anything else by its id.
/// </summary>
internal sealed record StoryLayoutGraph(
    IReadOnlyDictionary<string, StoryLayoutNode> Nodes,
    IReadOnlyDictionary<StoryLayoutEdge, StoryEdge> Edges)
{
    public static StoryLayoutGraph Of(IStoryModelService models, StoryModelKey key, string? scope)
    {
        var model = models.GetCampaignModel(key.Campaign, key.Faction);
        if (model is null)
            return new StoryLayoutGraph(new Dictionary<string, StoryLayoutNode>(),
                new Dictionary<StoryLayoutEdge, StoryEdge>());

        var graph = StoryGraphScoper.Scope(model, scope);
        var nodes = new Dictionary<string, StoryLayoutNode>(StringComparer.Ordinal);
        foreach (var n in graph.Nodes)
        {
            if (n.Kind != StoryNodeKind.Event)
                nodes[n.Id] = new StoryLayoutNode("", "", n.Id);
            else if (n.ThreadUri is not null)
                nodes[n.Id] = new StoryLayoutNode(n.ThreadUri, n.Label);
        }

        var edges = new Dictionary<StoryLayoutEdge, StoryEdge>();
        foreach (var e in graph.Edges)
            if (nodes.TryGetValue(e.FromId, out var from) && nodes.TryGetValue(e.ToId, out var to))
                edges.TryAdd(new StoryLayoutEdge(from, to, e.Kind.ToString()), e);

        return new StoryLayoutGraph(nodes, edges);
    }

    /// <summary>The edge with these node ids and kind, or null when the graph holds none.</summary>
    public StoryLayoutEdge? EdgeOf(string fromId, string toId, string kind)
    {
        if (!Nodes.TryGetValue(fromId, out var from) || !Nodes.TryGetValue(toId, out var to)) return null;

        var edge = new StoryLayoutEdge(from, to, kind);
        return Edges.ContainsKey(edge) ? edge : null;
    }
}

public sealed class GetStorySchemaHandler(ISchemaProvider schema)
    : IJsonRpcRequestHandler<GetStorySchemaParams, GetStorySchemaResult>
{
    public Task<GetStorySchemaResult> Handle(GetStorySchemaParams request, CancellationToken ct)
    {
        return Task.FromResult(new GetStorySchemaResult(
            Project(schema.GetEnum("StoryEventType")),
            Project(schema.GetEnum("StoryRewardType"))));
    }

    private static List<StoryTypeSchemaDto> Project(EnumDefinition? definition)
    {
        return
        [
            .. (definition?.Values ?? []).Select(value => new StoryTypeSchemaDto(
                value.Name,
                value.Description.GetValueOrDefault("en"),
                // Ranked, so a client that shows only one note shows the worst. Text resolved to
                // English here exactly as the description above it is.
                [
                    .. SchemaNote.Ranked(value.Notes)
                        .Select(n => new StoryNoteDto(
                            n.Kind.ToString(), n.Text.GetValueOrDefault("en"), n.Value))
                ],
                [
                    .. (value.Params ?? (IReadOnlyList<ParamDefinition>)[])
                    .Select(p => new StoryParamSchemaDto(
                        p.Position,
                        p.ValueType.ToString(),
                        p.ReferenceTypeName ?? p.ObjectType?.TypeName,
                        p.Enum?.Name,
                        p.Optional,
                        p.Description.GetValueOrDefault("en"),
                        p.Enum?.Values.Select(v => v.Name).ToList(),
                        p.Label.GetValueOrDefault("en")))
                ],
                // English, as the description and every other text here: the schema carries no
                // other language yet. Null where the schema has not named the type.
                value.Label.GetValueOrDefault("en")))
        ];
    }
}

public sealed class GetStoryParamOptionsHandler(
    IStoryModelService modelService,
    IGameIndexService indexService,
    ISchemaProvider schema,
    StoryParamValueProposalProvider proposals)
    : IJsonRpcRequestHandler<GetStoryParamOptionsParams, GetStoryParamOptionsResult>
{
    // Measured on eaw with the foc baseline: every slot but the object types (8870) holds at most
    // 937 candidates (SpeechEvent). 2000 leaves a mod room without shipping the whole object list.
    private const int DefaultLimit = 2000;

    public Task<GetStoryParamOptionsResult> Handle(GetStoryParamOptionsParams request, CancellationToken ct)
    {
        var enumName = string.Equals(request.Side, "reward", StringComparison.OrdinalIgnoreCase)
            ? "StoryRewardType"
            : "StoryEventType";
        var paramDef = schema.GetEnum(enumName)?.Values
            .FirstOrDefault(v => string.Equals(v.Name, request.TypeName, StringComparison.OrdinalIgnoreCase))
            ?.Params?.FirstOrDefault(p => p.Position == request.Position);
        if (paramDef is null)
            return Task.FromResult(new GetStoryParamOptionsResult([]));

        var query = request.Query?.Trim() ?? string.Empty;
        var limit = request.Limit is { } l and > 0 ? l : DefaultLimit;

        // Story-scoped names resolve campaign-wide - the campaign model gives a far tighter
        // candidate set than the index (which mixes every campaign's names together).
        var candidates =
            CampaignScopedOptions(paramDef.ReferenceTypeName, request.Campaign, request.Faction)
            // Unfiltered, so the query can match anywhere; the provider only narrows by prefix.
            ?? proposals.GetProposals(paramDef, string.Empty, indexService.Current)
                .Select(p => new StoryParamOptionDto(p.Label, p.Detail));

        return Task.FromResult(new GetStoryParamOptionsResult([.. Matching(candidates, query).Take(limit)]));
    }

    /// <summary>
    ///     The options containing the query, those starting with it first, each group in its own order.
    /// </summary>
    private static IEnumerable<StoryParamOptionDto> Matching(IEnumerable<StoryParamOptionDto> options, string query)
    {
        if (query.Length == 0)
            return options;

        var containing = options
            .Where(o => o.Value.Contains(query, StringComparison.OrdinalIgnoreCase))
            .ToList();
        return containing
            .Where(o => o.Value.StartsWith(query, StringComparison.OrdinalIgnoreCase))
            .Concat(containing.Where(o => !o.Value.StartsWith(query, StringComparison.OrdinalIgnoreCase)));
    }

    /// <summary>
    ///     Candidates for the campaign-scoped story referenceTypes, from the campaign model:
    ///     event names, branches, thread files. Null when the referenceType is not one of them
    ///     (flags/notifications included - their index symbols already give better coverage,
    ///     e.g. Lua-side Story_Event ids, and the generic provider handles them).
    /// </summary>
    private IEnumerable<StoryParamOptionDto>? CampaignScopedOptions(
        string? referenceType, string campaign, string faction)
    {
        if (referenceType is not (StoryReferenceTypes.EventName or StoryReferenceTypes.Branch
            or StoryReferenceTypes.PlotFile))
            return null;

        var model = modelService.GetCampaignModel(campaign, faction);
        if (model is null) return [];

        var events = model.Threads.SelectMany(t => t.Events);
        var names = referenceType switch
        {
            StoryReferenceTypes.EventName => events.Select(e => e.Name),
            StoryReferenceTypes.Branch => events
                .Select(e => e.Branch)
                .Where(b => !string.IsNullOrEmpty(b))
                .Select(b => b!),
            _ => model.Threads.Select(t => FileNameOf(t.DocumentUri))
        };

        return names
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(n => n, StringComparer.OrdinalIgnoreCase)
            .Select(n => new StoryParamOptionDto(n));
    }

    private static string FileNameOf(string uri)
    {
        var idx = uri.LastIndexOf('/');
        return idx < 0 ? uri : uri[(idx + 1)..];
    }
}

/// <summary>
///     The story editor's go-to for a reference-typed param value.
/// </summary>
/// <remarks>
///     Nothing but the feature gate is left here. The lookup itself moved to
///     <see cref="IDefinitionLocator" /> once the preview's ability rows needed the same answer, and
///     it was never story-specific to begin with.
/// </remarks>
public sealed class ResolveStoryReferenceHandler(
    IDefinitionLocator locator)
    : IJsonRpcRequestHandler<ResolveStoryReferenceParams, ResolveStoryReferenceResult>
{
    public Task<ResolveStoryReferenceResult> Handle(ResolveStoryReferenceParams request, CancellationToken ct)
    {
        var located = locator.Locate(request.Value, request.ReferenceType);
        return Task.FromResult(new ResolveStoryReferenceResult(
            located.Uri, located.Line, located.Column, located.Error));
    }
}