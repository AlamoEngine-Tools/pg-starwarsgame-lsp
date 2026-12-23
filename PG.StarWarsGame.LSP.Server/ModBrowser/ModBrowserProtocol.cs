// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using JetBrains.Annotations;
using MediatR;
using Newtonsoft.Json;
using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>The Mod Browser's outlines (#270): the sidebar picks one, the panel lists its pages.</summary>
public static class SymbolOutlines
{
    public const string GameData = "gameData";
    public const string Assets = "assets";
    public const string Scripts = "scripts";
    public const string Schema = "schema";

    /// <summary>The localisation texts and the credits, each a list of their languages (#386).</summary>
    public const string Localisation = "localisation";

    /// <summary>The campaigns, each a page of its factions (#383).</summary>
    public const string Story = "story";

    /// <summary>
    ///     The outlines in the order a sidebar lists them. One that is not named here stands after these.
    /// </summary>
    public static readonly IReadOnlyList<string> InOrder = [GameData, Story, Scripts, Assets, Localisation, Schema];
}

/// <summary>An outline's pages with their counts, and the project's layers.</summary>
[Method("aet/getSymbolOutline", Direction.ClientToServer)]
public sealed record GetSymbolOutlineParams(string Outline) : IRequest<GetSymbolOutlineResult>;

/// <param name="Pages">The outline's pages, in the order the panel lists them.</param>
/// <param name="Layers">The project's layers, lowest first; an origin <c>layer:N</c> names one by rank.</param>
[PublicAPI]
public sealed record GetSymbolOutlineResult(IReadOnlyList<SymbolPageSummary> Pages, IReadOnlyList<SymbolLayer> Layers)
{
    /// <summary>
    ///     Every outline the server serves, by key, in the order a sidebar lists them (#383): a client
    ///     reads the list here and keeps none of its own.
    /// </summary>
    public IReadOnlyList<string> Outlines { get; init; } = [];
}

/// <param name="Page">The page's key: <c>xml:&lt;type&gt;</c>, <c>models</c>, <c>enums</c> and the rest.</param>
/// <param name="Count">How many entries the page lists.</param>
public sealed record SymbolPageSummary(string Page, int Count);

[PublicAPI]
public sealed record SymbolLayer(int Rank, string Name);

/// <summary>One page of entries, filtered and paged on the server: a large mod's set is too big to ship.</summary>
[Method("aet/getSymbolPage", Direction.ClientToServer)]
[PublicAPI]
public sealed record GetSymbolPageParams(string Page) : IRequest<GetSymbolPageResult>
{
    /// <summary>A name to match, case-insensitively; in plain text, names starting with it come first.</summary>
    public string? Query { get; init; }

    /// <summary>How <see cref="Query" /> is read: <c>text</c>, <c>wildcard</c> or <c>regex</c>; none is text.</summary>
    public string? QueryMode { get; init; }

    /// <summary>Kinds an entry must be one of; none filters nothing.</summary>
    public IReadOnlyList<string>? Kinds { get; init; }

    /// <summary>
    ///     Factions a game object must be affiliated with, one of them at least, compared without case
    ///     (#286); none filters nothing.
    /// </summary>
    public IReadOnlyList<string>? Factions { get; init; }

    /// <summary>Origins an entry must come from (<c>game</c>, <c>project</c>, <c>layer:N</c>); none filters nothing.</summary>
    public IReadOnlyList<string>? Origins { get; init; }

    /// <summary>
    ///     The column the entries are sorted by - <c>name</c>, <c>type</c>, <c>kinds</c>, <c>factions</c>
    ///     or <c>origin</c> - before the page is cut; none keeps the list's own order.
    /// </summary>
    public string? Sort { get; init; }

    public bool Descending { get; init; }

    public int Offset { get; init; }

    /// <summary>The most rows sent, at least one; none sends the whole list (#378).</summary>
    public int? Limit { get; init; }

    /// <summary>When set, the page lists one relation of this entry rather than the page's own entries.</summary>
    public SymbolParent? Parent { get; init; }

    /// <summary>
    ///     The entries above <see cref="Parent" /> in its dossier, root first (#497); none when it is
    ///     the root. What a page of the dossier lists depends on them.
    /// </summary>
    public IReadOnlyList<SymbolStep>? Path { get; init; }
}

/// <param name="Page">The page the entry is listed on.</param>
/// <param name="Id">The entry's id.</param>
/// <param name="Relation">The relation to list: <c>models</c>, <c>referencedBy</c>, <c>overrides</c> and the rest.</param>
public sealed record SymbolParent(string Page, string Id, string Relation);

/// <summary>
///     One entry of a path (#497): an entry picked on the way from a dossier's root down to another.
///     A row of an outline's list, or of a reference, is a root, and its path starts there.
/// </summary>
/// <param name="Page">The page the entry is listed on.</param>
/// <param name="Id">The entry's id.</param>
public sealed record SymbolStep(string Page, string Id);

/// <summary>One entry, opened: its row and what it relates to, each relation counted.</summary>
[Method("aet/getSymbolNode", Direction.ClientToServer)]
public sealed record GetSymbolNodeParams(string Page, string Id) : IRequest<GetSymbolNodeResult>
{
    /// <summary>
    ///     The entries above this one in its dossier, root first (#497); none when it is the root.
    ///     Which pages the entry has depends on them.
    /// </summary>
    public IReadOnlyList<SymbolStep>? Path { get; init; }
}

/// <param name="Entry">The entry's row; null when the page lists no such entry.</param>
/// <param name="Relations">Its relations, in the order the panel shows them.</param>
public sealed record GetSymbolNodeResult(SymbolRow? Entry, IReadOnlyList<SymbolRelation> Relations)
{
    /// <summary>Where the definition the game uses is; null for one no text file of the project defines.</summary>
    public SymbolLocation? Location { get; init; }

    /// <summary>
    ///     The object this one is a variant of, from <c>Variant_Of_Existing_Type</c>. Read by the preview's
    ///     header, which sends it.
    /// </summary>
    [JsonIgnore]
    public string? VariantOf { get; init; }

    /// <summary>What can be done with the entry - the code lens set - each with why when it cannot.</summary>
    public IReadOnlyList<SymbolAction> Actions { get; init; } = [];

    /// <summary>
    ///     Opening the entry into its preview: no reason where its type has a preview, <c>noPreview</c>
    ///     where its preview would be its header alone, <c>severalFiles</c> for a language that several
    ///     files hold.
    /// </summary>
    public SymbolAction Open { get; init; } = new("open", null);

    /// <summary>The entry's file on disk, for an asset or a script that has one; null otherwise.</summary>
    public string? File { get; init; }

    /// <summary>
    ///     The story the entry opens as its page (#385): a campaign faction's, or one battle of it.
    ///     Null for every entry that is not a story.
    /// </summary>
    public SymbolStoryTarget? Story { get; init; }

    /// <summary>The localisation file the entry opens as the grid (#386); null for every other entry.</summary>
    public SymbolGrid? Grid { get; init; }

    /// <summary>
    ///     The entry that opens in this one's place (#386): a language's only file. It is one of the
    ///     entries the language holds. Null for an entry that opens itself, or not at all.
    /// </summary>
    public SymbolStep? Opens { get; init; }

    /// <summary>
    ///     Where an entry of no list of its own is found (#386): a localisation file's language, the first
    ///     of several. Null for an entry a list holds.
    /// </summary>
    public SymbolStep? ListedUnder { get; init; }
}

/// <summary>A localisation file as the grid opens it: the file, or its language siblings as one table.</summary>
/// <param name="Page">The grid's key, one per file.</param>
/// <param name="Files">The files, in the order their languages take as columns.</param>
/// <param name="Label">What the file is called.</param>
public sealed record SymbolGrid(string Page, IReadOnlyList<string> Files, string Label);

/// <summary>A story, as <c>aet/getStoryGraph</c> is asked for it.</summary>
/// <param name="Campaign">The campaign.</param>
/// <param name="Faction">The faction whose story it is; a campaign's factions are never merged.</param>
[PublicAPI]
public sealed record SymbolStoryTarget(string Campaign, string Faction)
{
    /// <summary>The battle the story is cut down to, by its scope key; null for the whole story.</summary>
    public string? Scope { get; init; }

    /// <summary>What that battle is listed as.</summary>
    public string? ScopeLabel { get; init; }
}

/// <param name="Uri">The defining document.</param>
/// <param name="Line">The zero-based line the definition starts on.</param>
public sealed record SymbolLocation(string Uri, int Line)
{
    /// <summary>The zero-based column a problem starts at; 0 for a definition, which its line names.</summary>
    public int Column { get; init; }
}

/// <summary>A value in a document, zero-based: where a rename of it is asked.</summary>
public sealed record SymbolSpot(string Uri, int Line, int Column);

/// <param name="Action">
///     <c>definition</c>, <c>previewUnit</c>, <c>encyclopedia</c>, <c>effectiveObject</c>,
///     <c>previewModel</c>, <c>previewClip</c>, <c>viewTexture</c> or <c>reveal</c>, and for a
///     localisation file <c>openAsText</c>, <c>exportDat</c> and <c>convertFormat</c>.
/// </param>
/// <param name="Reason">Why it is unavailable; null when it is available.</param>
public sealed record SymbolAction(string Action, string? Reason)
{
    /// <summary>
    ///     The entry's default action: the first on its page and in its context menu, ahead of opening it
    ///     and of going to its definition. At most one an entry; none for most.
    /// </summary>
    public bool Default { get; init; }
}

/// <summary>Asks for an entry's preview: the tiles its type's adapter shows (#270).</summary>
[Method("aet/getSymbolPreview", Direction.ClientToServer)]
public sealed record GetSymbolPreviewParams(string Page, string Id) : IRequest<GetSymbolPreviewResult>;

/// <summary>
///     Asks for one tile of an entry's page, filled: one the page answered
///     <see cref="PreviewTileStates.Pending" />, which costs more than the page around it.
/// </summary>
/// <param name="Page">The entry's page, as <see cref="GetSymbolPreviewParams.Page" />.</param>
/// <param name="Id">The entry, as <see cref="GetSymbolPreviewParams.Id" />.</param>
/// <param name="Tile">The tile's id in the page's layout: <c>problems</c>.</param>
[Method("aet/getSymbolPreviewTile", Direction.ClientToServer)]
public sealed record GetSymbolPreviewTileParams(string Page, string Id, string Tile)
    : IRequest<GetSymbolPreviewTileResult>;

/// <param name="Tile">The tile, filled and unplaced; null for an entry with no preview.</param>
public sealed record GetSymbolPreviewTileResult(PreviewTile? Tile);

/// <param name="Adapter">
///     Which adapter answered - <c>gameObject</c>, <c>xmlObject</c>; null when the entry's type has
///     none, and a click on it only selects.
/// </param>
/// <param name="Tiles">The tiles, each placed on the grid by its adapter.</param>
public sealed record GetSymbolPreviewResult(string? Adapter, IReadOnlyList<PreviewTile> Tiles)
{
    /// <summary>The grid's columns; the webview stretches them across the width.</summary>
    public int Columns { get; init; }

    /// <summary>The grid's rows; the webview stretches them down the height.</summary>
    public int Rows { get; init; }

    /// <summary>
    ///     The page definition that answered (#347): <c>planet</c>, <c>unit</c>, <c>upgrade</c>,
    ///     <c>team</c> or <c>gameObject</c> for a game object, the entry's page for every other entry.
    ///     A layout is kept per page definition.
    /// </summary>
    public string? Page { get; init; }

    /// <summary>
    ///     The layout the tiles are placed by (#347): every tile of the page's catalogue, those not
    ///     shown included, and its spacers - the person's saved layout exactly as it was saved, else the
    ///     page's default. <see cref="Tiles" /> are its shown tiles, filled.
    /// </summary>
    public TileLayout? Layout { get; init; }

    /// <summary>
    ///     The tiles of the page's catalogue a saved layout does not hold (#347): reported in the page
    ///     header and offered as New, never placed. Empty on the default layout.
    /// </summary>
    public IReadOnlyList<string> NewTiles { get; init; } = [];

    /// <summary>Whether <see cref="Layout" /> is the person's saved copy rather than the page's default (#347).</summary>
    public bool Saved { get; init; }

    /// <summary>
    ///     The page's default layout (#347): what Reset to default brings back, and the sizes and the
    ///     column count the arrange mode marks as the default.
    /// </summary>
    public TileLayout? DefaultLayout { get; init; }
}

/// <summary>One tile of a preview, placed and sized in grid cells; which members it fills depends on its kind.</summary>
/// <param name="Kind">
///     <c>identity</c>, <c>problems</c>, <c>encyclopedia</c>, <c>definition</c> or <c>entries</c>.
/// </param>
/// <param name="X">Its first column, from 0.</param>
/// <param name="Y">Its first row, from 0.</param>
/// <param name="Width">Columns it spans.</param>
/// <param name="Height">Rows it spans.</param>
public sealed record PreviewTile(string Kind, int X, int Y, int Width, int Height)
{
    /// <summary>The tile's id in its page's layout (#347): <c>identity</c>, <c>hardpoints</c> and the rest.</summary>
    public string? Id { get; init; }

    /// <summary>
    ///     What the tile shows for this entry (#347): <c>content</c>, <c>empty</c> - the tile applies and
    ///     has nothing - <c>outOfScope</c>, where it does not apply, or <c>removed</c>, a tile of a saved
    ///     layout whose kind the page no longer has.
    /// </summary>
    public string State { get; init; } = PreviewTileStates.Content;

    /// <summary>Why the tile is empty or out of scope, by a key the client words; null for content.</summary>
    public string? Reason { get; init; }

    /// <summary>The relations tile's relations, each with its entries, in the order the entry lists them.</summary>
    public IReadOnlyList<PreviewRelationGroup>? Groups { get; init; }

    /// <summary>An entries tile's relation key, which also names the tile.</summary>
    public string? Relation { get; init; }

    /// <summary>How many entries the relation has; the tile may list fewer.</summary>
    public int? Count { get; init; }

    /// <summary>The identity tile's entry.</summary>
    public SymbolRow? Entry { get; init; }

    /// <summary>The identity tile's definition the game uses; null for one no text file of the project holds.</summary>
    public SymbolLocation? Location { get; init; }

    /// <summary>The identity tile's variant base.</summary>
    public string? VariantOf { get; init; }

    /// <summary>A problems or entries tile's lines.</summary>
    public IReadOnlyList<PreviewEntry> Entries { get; init; } = [];

    /// <summary>The encyclopedia tile's object.</summary>
    public string? ObjectId { get; init; }

    /// <summary>The identity tile's counts, in the order shown - a model's bones, textures and the rest.</summary>
    public IReadOnlyList<PreviewFact>? Facts { get; init; }

    /// <summary>The identity tile's file on disk, for an asset or a script that has one.</summary>
    public PreviewFile? File { get; init; }

    /// <summary>
    ///     A documentation tile's properties, in the order shown: a schema element's value type, what
    ///     it references and the rest, each by a key the panel names.
    /// </summary>
    public IReadOnlyList<PreviewProperty>? Properties { get; init; }

    /// <summary>A documentation tile's description, in the language the server documents in.</summary>
    public string? Text { get; init; }

    /// <summary>A documentation tile's notes, in the order the hovers rank them.</summary>
    public IReadOnlyList<PreviewNote>? Notes { get; init; }
}

/// <summary>The states a preview tile is in (#347).</summary>
public static class PreviewTileStates
{
    public const string Content = "content";
    public const string Empty = "empty";
    public const string OutOfScope = "outOfScope";

    /// <summary>
    ///     A tile the page is answered without, because it costs more than the page around it: the client
    ///     asks for it once the page is drawn (<see cref="GetSymbolPreviewTileParams" />).
    /// </summary>
    public const string Pending = "pending";

    /// <summary>A saved layout's tile whose kind the page no longer has: its cells, with a placeholder naming it.</summary>
    public const string Removed = "removed";
}

/// <summary>
///     Keeps a person's layout of a preview page (#347), or takes it away when no layout is given, so
///     the page's default applies again. The layout is checked against the page and refused whole.
/// </summary>
/// <param name="Page">The page definition, as <see cref="GetSymbolPreviewResult.Page" /> names it.</param>
/// <param name="Layout">The layout to keep; null resets the page.</param>
[Method("aet/setTileLayout", Direction.ClientToServer)]
public sealed record SetTileLayoutParams(string Page, TileLayout? Layout) : IRequest<SetTileLayoutResult>;

/// <summary>The page's layout as it is drawn from now on, and how it stands to the page's catalogue.</summary>
/// <param name="Layout">The layout the page is drawn with: the one kept, or the default after a reset.</param>
/// <param name="NewTiles">The catalogue's tiles the layout does not hold.</param>
public sealed record SetTileLayoutResult(TileLayout Layout, IReadOnlyList<string> NewTiles);

/// <summary>One relation of the relations tile.</summary>
/// <param name="Relation">The relation's key.</param>
/// <param name="Count">How many entries it lists.</param>
/// <param name="Entries">Its entries.</param>
[PublicAPI]
public sealed record PreviewRelationGroup(string Relation, int Count, IReadOnlyList<PreviewEntry> Entries);

/// <param name="Key">What the property is: <c>valueType</c>, <c>references</c>, <c>enum</c> and the rest.</param>
/// <param name="Value">Its value, as the schema names it; empty for a property that is only there or not.</param>
[PublicAPI]
public sealed record PreviewProperty(string Key, string Value);

/// <param name="Kind">The note's kind, as the schema names it: <c>Deprecated</c>, <c>Since</c> and the rest.</param>
/// <param name="Text">What it says, in the language the server documents in.</param>
/// <param name="Value">What a kind carries besides prose - a version for <c>Since</c>.</param>
[PublicAPI]
public sealed record PreviewNote(string Kind, string? Text, string? Value);

/// <summary>A file on disk, as its header describes it.</summary>
/// <param name="Size">Its size in bytes.</param>
/// <param name="Created">When it was created, in UTC.</param>
/// <param name="Modified">When it was last changed, in UTC.</param>
[PublicAPI]
public sealed record PreviewFile(long Size, DateTime Created, DateTime Modified)
{
    /// <summary>A script's line count; null for any other file.</summary>
    public int? Lines { get; init; }
}

/// <param name="Key">What is counted: <c>bones</c>, <c>textures</c>, <c>particleSystems</c>, <c>animations</c>.</param>
/// <param name="Value">How many.</param>
[PublicAPI]
public sealed record PreviewFact(string Key, int Value);

/// <param name="Name">What the line says: an entry's name, or a problem's message.</param>
/// <param name="Detail">A second, quieter line.</param>
public sealed record PreviewEntry(string Name, string? Detail)
{
    /// <summary>An enum value's value where it is not its name: what the engine uses for it.</summary>
    public string? Value { get; init; }

    /// <summary>The entry the line opens; null for a problem.</summary>
    public SymbolRow? Row { get; init; }

    /// <summary>Where a problem is.</summary>
    public SymbolLocation? Location { get; init; }

    /// <summary>A problem's severity, <c>error</c> or <c>warning</c>, as the preview's problems carry it.</summary>
    public string? Severity { get; init; }

    /// <summary>
    ///     A problem the server found rather than a diagnostic: <c>missingTexture</c> or
    ///     <c>missingParticleSystem</c>, with <see cref="PreviewEntry.Name" /> the name no file holds.
    ///     The client words it.
    /// </summary>
    public string? Reason { get; init; }
}

/// <param name="Relation">The relation's key.</param>
/// <param name="Count">How many entries it lists; null until counted, for one that needs every object's tags.</param>
/// <param name="Reason">Why it lists none: <c>none</c>, or <c>notInModFiles</c> when the entry's tags are not known.</param>
public sealed record SymbolRelation(string Relation, int? Count, string? Reason)
{
    /// <summary>
    ///     How the relation belongs to its entry (#497): a <c>page</c> of the entry's dossier, which
    ///     depends on the path the entry was reached on, or a <c>reference</c>, which never does and
    ///     whose rows are each the root of a dossier of their own.
    /// </summary>
    public string Role { get; init; } = SymbolRoles.Reference;

    /// <summary>
    ///     The list the relation's rows are rows of (#497): the page that lists their kind at the top,
    ///     or the key of the list of a kind no list holds at the top - <c>events</c>, <c>flags</c>.
    ///     Null for rows of several kinds. The relation shows the columns that list shows.
    /// </summary>
    public string? Lists { get; init; }

    /// <summary>
    ///     Whether the relation is a part of its entry (#497): it lists one entry, shown in the
    ///     relation's place rather than as a list of one - a campaign's story for a faction.
    /// </summary>
    public bool Part { get; init; }

    /// <summary>
    ///     Whether the relation's rows are listed in its place (#497): directly beneath its entry,
    ///     with no node of the relation between - a campaign's stories, a story's plot files. A
    ///     relation that lists nothing keeps its node, which says why.
    /// </summary>
    public bool Inline { get; init; }
}

/// <summary>How a relation belongs to its entry (#497).</summary>
public static class SymbolRoles
{
    public const string Page = "page";
    public const string Reference = "reference";
}

/// <param name="Rows">The requested slice, sorted by name, prefix matches of the query first.</param>
/// <param name="Total">How many entries match before paging.</param>
public sealed record GetSymbolPageResult(IReadOnlyList<SymbolRow> Rows, int Total)
{
    /// <summary>
    ///     Every kind a game object can be, with how many entries of it match the name and origin
    ///     filters - the kind filter left out, so picking one kind does not hide the others. None for a
    ///     list without game objects.
    /// </summary>
    public IReadOnlyList<SymbolKindCount> Kinds { get; init; } = [];

    /// <summary>
    ///     Every faction a game object of the list names, by name, with how many entries of it match
    ///     every filter but the faction filter (#286). None for a list without game objects.
    /// </summary>
    public IReadOnlyList<SymbolFactionCount> Factions { get; init; } = [];
}

/// <param name="Kind">The kind's name.</param>
/// <param name="Count">How many entries of the list are of it.</param>
[PublicAPI]
public sealed record SymbolKindCount(string Kind, int Count);

/// <param name="Faction">The faction's name, as the first object of the list to name it writes it.</param>
/// <param name="Count">How many entries of the list are affiliated with it.</param>
[PublicAPI]
public sealed record SymbolFactionCount(string Faction, int Count);

/// <summary>One entry, as the definition the game uses.</summary>
/// <param name="Id">What the entry is looked up by: an object's name, an asset's path, a script's URI.</param>
/// <param name="Name">What the entry is listed as.</param>
/// <param name="Type">The XML type, the file extension, or nothing.</param>
/// <param name="Kinds">The kinds a game object is, from its behaviours and flags.</param>
/// <param name="Origin">Where the definition comes from: <c>game</c>, <c>project</c>, or <c>layer:N</c>.</param>
/// <param name="OriginName">The layer's name, for a <c>layer:N</c> origin.</param>
/// <param name="Overrides">The origins of the definitions it replaces, highest first.</param>
/// <param name="Page">The page the entry opens on; none for a missing name, a tag or a definition's place.</param>
public sealed record SymbolRow(
    string Id,
    string Name,
    string? Type,
    IReadOnlyList<string> Kinds,
    string Origin,
    string? OriginName,
    IReadOnlyList<string> Overrides,
    string? Page = null)
{
    /// <summary>An enum value's value - what the engine uses for it - beside its name, the key XML writes.</summary>
    public string? Value { get; init; }

    /// <summary>
    ///     The factions a game object is affiliated with (#286), each once, in the order its
    ///     <c>Affiliation</c> writes them - its base's for a variant with none of its own. None for
    ///     any other entry.
    /// </summary>
    public IReadOnlyList<string> Factions { get; init; } = [];

    /// <summary>Where an overridden definition is, for a go-to; null for one no editor can open.</summary>
    public SymbolLocation? Location { get; init; }

    /// <summary>Whether the row is a definition inside packed data - the game's own or a MEG's - with no file to open.</summary>
    public bool Packed { get; init; }

    /// <summary>
    ///     What the row is listed under, in a list whose rows come in groups (#497): a campaign's
    ///     <c>Campaign_Set</c>. Null for a row listed outside every group.
    /// </summary>
    public string? Group { get; init; }

    /// <summary>
    ///     Where a campaign writes its <see cref="Group" />, the place a rename of the set is asked at
    ///     (#386). Null for a campaign in no set, and for one the project may not rewrite: the game's, or a
    ///     dependency's.
    /// </summary>
    public SymbolSpot? SetAt { get; init; }

    /// <summary>
    ///     The file on disk a localisation file's row is for (#386): of a set of language files the one in
    ///     the language it is listed under. Null for every other row.
    /// </summary>
    public string? File { get; init; }

    /// <summary>
    ///     What a list names the row by, where that is not the entry's own name (#497): a campaign's
    ///     story by the faction it is the story of. Null wherever the entry's name is what is listed.
    /// </summary>
    public string? ListedAs { get; init; }

    /// <summary>
    ///     What a row says besides its name and its columns, for a hint on it (#497): a story's plot
    ///     manifest, as its campaign writes it. Null for a row with nothing more to say.
    /// </summary>
    public string? Detail { get; init; }
}