// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using JetBrains.Annotations;
using MediatR;
using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Messages;

namespace PG.StarWarsGame.LSP.Server.Story;

/// <summary>
///     Gating for the authoring endpoints behind Edit mode - the staged-batch preview and the writes
///     themselves. The result carries the message naming the setting to turn on.
///     <para>
///         Note that validating a story batch (<c>aet/validateEditBatch</c>) is deliberately NOT
///         here: validating writes nothing and the Validate button is available in every mode, so
///         it belongs to the read surface.
///     </para>
/// </summary>
public static class StoryEditingFeature
{
    public const string DisabledKey = "StoryEditingFeature_Disabled";

    public static string? Rejection(ILspConfigurationProvider config, IMessageCatalog messages)
    {
        if (!config.Current.Features.StoryEditing)
            return messages.Format(DisabledKey);
        return null;
    }
}

// ── aet/getStoryPlots - campaign navigator feed ──────────────────────────────

[Method("aet/getStoryPlots", Direction.ClientToServer)]
public sealed record GetStoryPlotsParams : IRequest<GetStoryPlotsResult>;

public sealed record GetStoryPlotsResult(IReadOnlyList<StoryCampaignDto> Campaigns, string? Error = null);

// Set is the Campaign_Set grouping value (a referenceGroup key) this campaign belongs to, sourced
// from the workspace group index; null when the campaign declares no Campaign_Set. The navigator
// groups campaigns by it (set-less campaigns fall under an "Ungrouped" node).
/// <param name="PlayerFaction">
///     <c>Starting_Active_Player</c> - the faction the human plays, and what a <c>Campaign_Set</c>
///     picks its member by. Null when the campaign names none.
/// </param>
/// <param name="DefinitionUri">The document declaring the campaign, or null when it is not indexed.</param>
/// <param name="DefinitionLine">0-based line of the <c>&lt;Campaign&gt;</c> element in that document.</param>
/// <param name="SetLine">
///     0-based line of the <c>Campaign_Set</c> value in <paramref name="DefinitionUri" />: where a
///     rename of the set is asked. Null when the campaign declares no set, and when its definition
///     is not the project's to write - the game's, or a dependency's.
/// </param>
/// <param name="SetColumn">0-based column of that value; null whenever <paramref name="SetLine" /> is.</param>
public sealed record StoryCampaignDto(
    string Name,
    IReadOnlyList<StoryFactionDto> Factions,
    string? Set = null,
    string? PlayerFaction = null,
    string? DefinitionUri = null,
    int? DefinitionLine = null,
    int? SetLine = null,
    int? SetColumn = null);

/// <param name="Control">
///     The faction's <c>AI_Player_Control</c> player type as written (<c>BasicEmpire</c>, <c>None</c>,
///     <c>Human</c>, ...), or null when the campaign has no pair for it.
/// </param>
[PublicAPI]
public sealed record StoryFactionDto(
    string Faction,
    string ManifestFile,
    IReadOnlyList<StoryPlotThreadDto> Threads,
    IReadOnlyList<StoryLuaScriptDto> LuaScripts,
    // The faction's tactical battles in the order the galactic story reaches them; each opens as
    // its own graph through getStoryGraph's Scope.
    IReadOnlyList<StoryBattleDto>? Battles = null,
    string? Control = null);

/// <param name="Key">The scope key for getStoryGraph.</param>
/// <param name="Label">The plot manifest's file name without extension.</param>
/// <param name="EntryEventIds">The galactic event node ids whose reward links the battle in.</param>
/// <param name="Rank">0-based order in which the galactic story reaches the battle.</param>
/// <param name="Threads">The battle's thread document URIs.</param>
/// <param name="Threads">
///     The battle's plot files as its tactical manifest lists them, each with the document it
///     resolved to. The faction's own thread list never carries these.
/// </param>
/// <param name="LuaScripts">
///     The scripts the battle's tactical manifest attaches, resolved like the faction's own; the
///     faction's script list never carries these either.
/// </param>
[PublicAPI]
public sealed record StoryBattleDto(
    string Key,
    string Label,
    IReadOnlyList<string> EntryEventIds,
    int Rank,
    IReadOnlyList<StoryPlotThreadDto> Threads,
    IReadOnlyList<StoryLuaScriptDto>? LuaScripts = null);

/// <param name="Name">Extensionless script name exactly as written in the plot manifest.</param>
/// <param name="Uri">
///     Canonical URI of the indexed <c>.lua</c> document, or null when no indexed script matches.
///     Same casing rationale as <see cref="StoryPlotThreadDto.Uri" />.
/// </param>
public sealed record StoryLuaScriptDto(string Name, string? Uri = null);

/// <param name="File">Display name exactly as written in the plot manifest (engine casing).</param>
/// <param name="Uri">
///     Resolved canonical document URI, or null when the chain is broken. Manifest entries and
///     on-disk names differ in casing throughout vanilla data (the engine resolves files
///     case-insensitively) - clients must open this URI instead of searching for
///     <paramref name="File" />.
/// </param>
public sealed record StoryPlotThreadDto(string File, bool Suspended, string? Uri = null);

// ── aet/getStoryGraph - filtered campaign graph ──────────────────────────────

[Method("aet/getStoryGraph", Direction.ClientToServer)]
public sealed record GetStoryGraphParams(
    string Campaign,
    string Faction,
    string? NameFilter = null,
    string? Branch = null,
    string? Lifecycle = null,
    string? ReachableFrom = null,
    // Whether the faction manifest registers a plot as Active_Plot or Suspended_Plot.
    // Null or empty keeps both, which is the whole chain.
    string? PlotState = null,
    // Which way <paramref name="ReachableFrom" /> reaches: "Downstream" (what the event leads to),
    // "Upstream" (what leads to it) or "Both". Null or unrecognised is Downstream, which is what the
    // filter did before the other two directions existed - so an older client keeps its behaviour.
    string? ReachableDirection = null,
    // Which scope to show: null or empty is the galactic story with each battle as one portal;
    // a battle key (from getStoryPlots' battles) is that battle's own graph with the galaxy as
    // portals. An older client sends none and gets the galactic story.
    string? Scope = null,
    // How NameFilter is read: "text", "wildcard" or "regex" (see NamePattern). Null is text,
    // which is what the filter did before it had modes.
    string? NameFilterMode = null) : IRequest<GetStoryGraphResult>;

/// <param name="Branches">
///     Every branch name in the campaign, INDEPENDENT of the filters that produced
///     <paramref name="Nodes" />. A facet list has to describe what the user could switch to, so it
///     cannot be derived from the filtered result: reading it off the returned nodes leaves the
///     branch dropdown holding only the branch already selected, which is the one option that is
///     of no use. The server resolves the filter, so the server is what knows the full set.
/// </param>
/// <param name="Threads">
///     Every thread URI in the campaign, likewise unfiltered - it backs the thread picker for
///     placing a NEW event, which must be able to target a thread the current filter hides.
/// </param>
public sealed record GetStoryGraphResult(
    IReadOnlyList<StoryGraphNodeDto> Nodes,
    IReadOnlyList<StoryGraphEdgeDto> Edges,
    string? Error = null,
    IReadOnlyList<string>? Branches = null,
    IReadOnlyList<string>? Threads = null);

[PublicAPI]
public sealed record StoryGraphNodeDto(
    string Id,
    string Kind,
    string Label,
    string? ThreadUri,
    int? Line,
    string? EventType,
    string? RewardType,
    string? Branch,
    string? Lifecycle,
    bool Reachable,
    IReadOnlyList<StoryParamValueDto>? EventParams = null,
    IReadOnlyList<StoryParamValueDto>? RewardParams = null,
    bool Perpetual = false,
    string? StoryDialog = null,
    int? StoryChapter = null,
    // For a GalacticPortal: the galactic event it stands for, so the client can jump to it.
    string? PortalTarget = null,
    // Names the REFERENCED project that owns the node's thread, which makes it read-only here: the
    // client shows the node and disables its editing affordances rather than offering an edit that
    // would be refused at the boundary. It carries the NAME rather than a flag because a disabled
    // control has to say why, and with several layers in play "which project owns this" is the
    // author's question. Per node rather than per graph, because a leaf commonly extends a graph it
    // does not wholly own and the two kinds sit side by side in one view. Null - the default - is
    // editable, so an unlayered workspace and every existing caller are unaffected.
    string? ReadOnlyOwner = null,
    // For a battle's stand-in on the galactic graph: where the battle comes in the order of play.
    // On the node, not beside the graph, because the node is all a node view is handed; and from
    // the model the graph was projected from, so a staged edit that reorders the battles reorders
    // these with it. Null on every other node, and on a stub whose manifest names no battle.
    StoryBattleOrderDto? BattleOrder = null);

/// <summary>A battle's place among its faction's battles.</summary>
/// <param name="Rank">0-based order in which the galactic story reaches the battle.</param>
/// <param name="Count">How many battles the faction has.</param>
[PublicAPI]
public sealed record StoryBattleOrderDto(int Rank, int Count);

[PublicAPI]
public sealed record StoryGraphEdgeDto(string FromId, string ToId, string Kind, string? Label);

[PublicAPI]
public sealed record StoryParamValueDto(int Position, string Value);

// ── aet/getStorySchema - the client hardcodes nothing ────────────────────────

[Method("aet/getStorySchema", Direction.ClientToServer)]
public sealed record GetStorySchemaParams : IRequest<GetStorySchemaResult>;

public sealed record GetStorySchemaResult(
    IReadOnlyList<StoryTypeSchemaDto> EventTypes,
    IReadOnlyList<StoryTypeSchemaDto> RewardTypes,
    string? Error = null);

[PublicAPI]
public sealed record StoryTypeSchemaDto(
    string Name,
    string? Description,
    // Everything the schema says about this type, ranked worst first. This replaced a lone
    // `untested` boolean in schema 2.0.0: the editor has to tell a type nobody has verified from
    // one the engine ignores outright, and a boolean could only ever say the first.
    IReadOnlyList<StoryNoteDto> Notes,
    IReadOnlyList<StoryParamSchemaDto> Params,
    // The type's display name, in one to four words: what a palette tile shows where the reader
    // has asked for names and not identifiers. Null for a type the schema has not named, which the
    // client shows by its technical name.
    string? Label = null);

/// <param name="Kind">A <c>SchemaNoteKind</c> name. Unknown to an older client, which ignores it.</param>
/// <param name="Text">The note in the session's locale, already resolved, or null when it has none.</param>
/// <param name="Value">What the kind carries instead of prose - a version for <c>Since</c>.</param>
public sealed record StoryNoteDto(string Kind, string? Text, string? Value);

[PublicAPI]
public sealed record StoryParamSchemaDto(
    int Position,
    string ValueType,
    string? ReferenceType,
    string? EnumName,
    bool Optional,
    string? Description,
    // The enum's value names, shipped inline so enum params render as dropdowns without a
    // round trip. Null for non-enum params.
    IReadOnlyList<string>? EnumValues = null,
    // What the slot holds, in one to three words: the field label. Null for a slot nobody has
    // named yet, which the client labels by its position.
    string? Label = null);

// ── aet/getStoryParamOptions - completion candidates for one param slot ──────

/// <param name="Side"><c>event</c> or <c>reward</c>.</param>
/// <param name="TypeName">The event/reward type whose param schema applies.</param>
/// <param name="Position">0-based param slot.</param>
/// <param name="Query">
///     Text the name must contain, case-insensitively; names that START with it come first. A
///     substring rather than a prefix because the field filters what it holds the same way.
/// </param>
/// <param name="Limit">At most this many options; 2000 when absent.</param>
[Method("aet/getStoryParamOptions", Direction.ClientToServer)]
public sealed record GetStoryParamOptionsParams(
    string Campaign,
    string Faction,
    string Side,
    string TypeName,
    int Position,
    string? Query = null,
    int? Limit = null) : IRequest<GetStoryParamOptionsResult>;

public sealed record GetStoryParamOptionsResult(
    IReadOnlyList<StoryParamOptionDto> Options,
    string? Error = null);

[PublicAPI]
public sealed record StoryParamOptionDto(string Value, string? Detail = null);

// ── aet/resolveStoryReference - go-to for a reference-typed param value ──────

[Method("aet/resolveStoryReference", Direction.ClientToServer)]
public sealed record ResolveStoryReferenceParams(string Value, string? ReferenceType = null)
    : IRequest<ResolveStoryReferenceResult>;

public sealed record ResolveStoryReferenceResult(
    string? Uri = null,
    int Line = 0,
    int Column = 0,
    string? Error = null);

// ── aet/getStoryLayout / aet/setStoryLayout - node position sidecar ──────────

/// <param name="Scope">
///     The battle whose panel asks, or null for the galactic level: a battle graph's portals exist
///     only in that scope, and the answer names the nodes the panel holds.
/// </param>
[Method("aet/getStoryLayout", Direction.ClientToServer)]
public sealed record GetStoryLayoutParams(string Campaign, string Faction, string? Scope = null)
    : IRequest<GetStoryLayoutResult>;

/// <param name="Edges">The corners set on the graph's edges, for the edges that have any.</param>
[PublicAPI]
public sealed record GetStoryLayoutResult(
    IReadOnlyList<StoryLayoutEntryDto> Entries,
    string? Error = null,
    IReadOnlyList<StoryLayoutEdgeDto>? Edges = null);

/// <param name="Scope">The battle whose panel saves, or null for the galactic level, as for the get.</param>
/// <param name="Edges">
///     Edges whose corners changed; an edge with no waypoints loses its saved ones. Absent leaves every
///     edge's corners as they are.
/// </param>
[Method("aet/setStoryLayout", Direction.ClientToServer)]
public sealed record SetStoryLayoutParams(
    string Campaign,
    string Faction,
    IReadOnlyList<StoryLayoutEntryDto> Entries,
    string? Scope = null,
    IReadOnlyList<StoryLayoutEdgeDto>? Edges = null)
    : IRequest<SetStoryLayoutResult>;

[PublicAPI]
public sealed record SetStoryLayoutResult(bool Success, string? Error = null);

/// <param name="NodeId">
///     Set for a virtual node - a junction, a portal, a tactical stub, a script state - which the
///     sidecar names by id; the thread and event are then empty. Absent for an event.
/// </param>
public sealed record StoryLayoutEntryDto(string ThreadUri, string EventName, double X, double Y, string? NodeId = null);

/// <summary>
///     An edge's corners, in the order the edge passes them. The edge is named as the graph names it:
///     its two node ids and its kind.
/// </summary>
public sealed record StoryLayoutEdgeDto(
    string FromId,
    string ToId,
    string Kind,
    IReadOnlyList<StoryLayoutPointDto> Waypoints);

/// <summary>A point on the canvas, in the coordinates node positions use.</summary>
public sealed record StoryLayoutPointDto(double X, double Y);

// ── aet/storyGraphChanged - server push after model invalidation ─────────────

[Method("aet/storyGraphChanged", Direction.ServerToClient)]
public sealed record StoryGraphChangedParams(IReadOnlyList<string> Campaigns) : IRequest;