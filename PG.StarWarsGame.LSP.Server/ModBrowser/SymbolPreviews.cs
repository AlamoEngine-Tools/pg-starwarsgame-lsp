// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Core.Xml;
using PG.StarWarsGame.LSP.Xml;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Server.ModBrowser.Pages;
using PG.StarWarsGame.LSP.Server.Persistence;
using PG.StarWarsGame.LSP.Xml.Abilities;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     An entry's preview (#270, #347): the shown tiles of its page definition's layout, each filled
///     by its id and placed in its own cells. The pages live here rather than in the webview, so each
///     is tested against the index; the webview renders tile kinds and draws the layout it is sent.
/// </summary>
/// <remarks>
///     <para>
///         A preview shows what the entry's file does not: its problems, its encyclopedia card, what
///         it names and what names it. Its definition is not one of them - the file, with its
///         highlighting, is one click away (maintainer, 2026-10-22).
///     </para>
///     <para>
///         A tile is never left out for an entry (#347): one with nothing to show keeps its place,
///         <see cref="PreviewTileStates.Empty" /> where it applies and has nothing,
///         <see cref="PreviewTileStates.OutOfScope" /> where it does not apply, each with its reason. So
///         the same tile is always in the same place.
///     </para>
/// </remarks>
/// <param name="tags">The project's object tags, for what an object's own blocks hold.</param>
/// <param name="schema">The schema the Schema outline's entries document, and the kinds pages are chosen by.</param>
/// <param name="savedLayouts">The layout the person saved for a page definition, by its id; null for none.</param>
/// <param name="locale">The language the server documents in, as the hovers do.</param>
public sealed class SymbolPreviews(
    GameIndex index,
    SymbolRelations relations,
    IVariantTagSource tags,
    IDocumentTextSource texts,
    IXmlDiagnosticsCollector diagnostics,
    IFileSystem files,
    Func<string, int?> bonesOf,
    ISchemaProvider schema,
    Func<string, TileLayout?>? savedLayouts = null,
    string locale = "en")
{
    private const string GameObjects = "xml:GameObjectType";
    private const string ReferencedBy = "referencedBy";
    private const string Abilities = "Abilities";
    private const string GuiActivatedAbilityName = "GUI_Activated_Ability_Name";
    private const string None = "none";

    // What a definition only the game holds names: the baseline carries no game object's tags.
    private const string NotInModFiles = "notInModFiles";

    /// <summary>The pages whose entries have a preview.</summary>
    private static readonly HashSet<string> s_assetPages = new(StringComparer.Ordinal)
    {
        "models", "particleSystems", "animations", "textures", "audio", "luaScripts", "schemaTypes", "schemaTags",
        "behaviours", "enums"
    };

    private static readonly GetSymbolPreviewResult s_none = new(null, []);

    /// <summary>Whether an entry of the page has a preview; the others only select.</summary>
    public static bool HasPreview(string page)
    {
        return page.StartsWith("xml:", StringComparison.Ordinal) || s_assetPages.Contains(page);
    }

    public GetSymbolPreviewResult Preview(string page, string id)
    {
        if (Open(page, id) is not ({ } definition, { } entry)) return s_none;

        var saved = savedLayouts?.Invoke(definition.Id);
        var merged = TileLayouts.Merge(definition, saved);
        var layout = merged.Layout;
        List<PreviewTile> tiles =
        [
            .. layout.Tiles.Where(t => t.Shown && !t.IsSpacer())
                .Select(t => merged.RemovedTiles.Contains(t.Id, StringComparer.Ordinal)
                    // A tile whose kind went keeps its cells, as a placeholder naming it.
                    ? new PreviewTile(PreviewTileStates.Removed, t.X, t.Y, t.Width, t.Height)
                        { Id = t.Id, State = PreviewTileStates.Removed }
                    : Fill(definition, entry, t.Id) with
                    {
                        Id = t.Id, X = t.X, Y = t.Y, Width = t.Width, Height = t.Height
                    })
        ];
        return new GetSymbolPreviewResult(definition.Adapter, tiles)
        {
            Columns = layout.Columns, Rows = layout.RowsTaken(), Page = definition.Id, Layout = layout,
            NewTiles = merged.NewTiles, Saved = saved is not null, DefaultLayout = definition.DefaultLayout
        };
    }

    /// <summary>One tile of an entry's page, filled and unplaced, whether its layout shows it or not.</summary>
    public PreviewTile? Tile(string page, string id, string tileId)
    {
        return Open(page, id) is ({ } definition, { } entry)
            ? Fill(definition, entry, tileId) with { Id = tileId }
            : null;
    }

    // The entry and the page definition it gets; null for one with no preview.
    private (PreviewPage Page, Entry Entry)? Open(string page, string id)
    {
        if (!HasPreview(page)) return null;
        var node = relations.Node(page, id);
        if (node.Entry is not { } row) return null;

        if (page != GameObjects)
        {
            var definition = page.StartsWith("xml:", StringComparison.Ordinal)
                ? PreviewPages.XmlType(page)
                : PreviewPages.Of(page);
            return definition is null ? null : (definition, new Entry(page, row, node, null));
        }

        var subject = index.ResolveOfType(row.Id, GameTypeNames.GameObjectType) is { } symbol
            ? new PageSubject(index, symbol, schema, KindMembership.Of(index, schema))
            : null;
        return (subject is null ? PreviewPages.GenericGameObject : PreviewPages.GameObjects.Pick(subject),
            new Entry(page, row, node, subject));
    }

    // A tile by its id; a dedicated tile whose condition does not hold for the entry is out of scope.
    private PreviewTile Fill(PreviewPage definition, Entry entry, string tileId)
    {
        var tile = definition.Adapter switch
        {
            "schemaType" => SchemaTypeTile(entry, tileId),
            "schemaTag" => SchemaTagTile(entry, tileId),
            "enum" => EnumTile(entry, tileId),
            "behaviour" => BehaviourTile(entry, tileId),
            _ => null
        } ?? CommonTile(entry, tileId);

        return entry.Subject is { } subject &&
               PreviewPages.TileConditions.TryGetValue(tileId, out var scope) &&
               !scope.Condition.Evaluate(subject)
            ? tile with
            {
                State = PreviewTileStates.OutOfScope, Reason = scope.Reason, Count = null, Entries = [], Groups = null
            }
            : tile;
    }

    private PreviewTile CommonTile(Entry entry, string tileId)
    {
        return tileId switch
        {
            PreviewTiles.Identity => entry.Page == "models"
                ? Header(entry) with { Facts = ModelFacts(entry) }
                : Header(entry),
            PreviewTiles.Problems => entry.Page.StartsWith("xml:", StringComparison.Ordinal)
                ? XmlProblems(entry.Node.Location)
                : AssetProblems(entry.Page, entry.Row.Id),
            PreviewTiles.Encyclopedia => Encyclopedia(entry),
            PreviewTiles.References => Entries(entry, ReferencedBy),
            PreviewTiles.Relations => RelationGroups(entry),
            PreviewTiles.ActiveAbilities => ActiveAbilities(entry),
            PreviewTiles.PassiveAbilities => PassiveAbilities(entry),
            // Read by the webview from the file by name, as the model preview reads its tree and
            // textures: the facts are the decoder's, not a second reading here (#498).
            "hierarchy" or "texture" or "picture" => Tile(tileId) with { ObjectId = entry.Row.Name },
            // A sound is listed where it lies, so its path - its id - is what finds it (#499).
            "waveform" or "sound" => Tile(tileId) with { ObjectId = entry.Row.Id },
            // Every other tile is the relation of its id.
            _ => Entries(entry, tileId)
        };
    }

    /// <summary>A schema type: its documentation; its tags are a relation.</summary>
    private PreviewTile? SchemaTypeTile(Entry entry, string tileId)
    {
        if (tileId != PreviewTiles.Documentation) return null;
        var type = schema.AllObjectTypes.FirstOrDefault(t => t.TypeName == entry.Row.Id);
        return Documentation(
            type?.NameTag is { } nameTag ? [new PreviewProperty("nameTag", nameTag)] : [],
            type?.Description, type?.Notes);
    }

    /// <summary>
    ///     A tag: its documentation - what it takes, what it references, whether it repeats, its
    ///     description and notes - and, for one that takes an enum, the enum's values.
    /// </summary>
    private PreviewTile? SchemaTagTile(Entry entry, string tileId)
    {
        if (tileId is not (PreviewTiles.Documentation or PreviewTiles.Values)) return null;
        var slash = entry.Row.Id.IndexOf('/');
        var typeName = entry.Row.Id[..slash];
        var tag = schema.GetTagsForType(typeName).FirstOrDefault(t => t.Tag == entry.Row.Name);

        if (tileId == PreviewTiles.Values)
            return tag?.Enum is { } enumeration
                ? Values(EnumValueList.Of(index, enumeration))
                : Tile(PreviewTiles.Values) with { State = PreviewTileStates.OutOfScope, Reason = "noEnum" };

        List<PreviewProperty> properties = [];
        if (tag is not null)
        {
            properties.Add(new PreviewProperty("valueType", tag.ValueType.ToString()));
            properties.Add(new PreviewProperty("type", typeName));
            // A tag that takes an enum references it; the enum's own row says so.
            if (tag.ReferenceKind != ReferenceKind.None && tag.Enum is null)
                properties.Add(new PreviewProperty("references",
                    tag.ReferenceTypeName ?? tag.ObjectType?.TypeName ?? tag.ReferenceKind.ToString()));
            if (tag.Enum is { } takes) properties.Add(new PreviewProperty("enum", takes.Name));
            if (tag.MultipleAllowed) properties.Add(new PreviewProperty("repeats", ""));
        }

        return Documentation(properties, tag?.Description, tag?.Notes);
    }

    /// <summary>
    ///     An enum: whether it is built in or read from the game's files, its documentation and every
    ///     value; the tags typed with it are a relation.
    /// </summary>
    private PreviewTile? EnumTile(Entry entry, string tileId)
    {
        if (tileId is not (PreviewTiles.Documentation or PreviewTiles.Values)) return null;
        var definition = schema.AllEnums.FirstOrDefault(e => e.Name == entry.Row.Id);
        if (tileId == PreviewTiles.Values)
            return Values(definition is null ? [] : EnumValueList.Of(index, definition));

        List<PreviewProperty> properties = [];
        if (definition is not null)
        {
            properties.Add(new PreviewProperty("kind", EnumValueList.KindKey(definition.Kind)));
            if (definition.IsBitfield) properties.Add(new PreviewProperty("bitfield", ""));
        }

        return Documentation(properties, definition?.Description, definition?.Notes);
    }

    /// <summary>A behaviour: what decides it; the game objects that have it are a relation.</summary>
    private PreviewTile? BehaviourTile(Entry entry, string tileId)
    {
        if (tileId != PreviewTiles.Documentation) return null;
        var kind = schema.AllKinds.FirstOrDefault(k =>
            string.Equals(k.Kind, entry.Row.Id, StringComparison.OrdinalIgnoreCase));
        List<PreviewProperty> properties = [];
        if (kind is not null)
        {
            if (kind.Behaviors.Count > 0)
                properties.Add(new PreviewProperty("behaviours", string.Join(", ", kind.Behaviors)));
            if (kind.Flags.Count > 0) properties.Add(new PreviewProperty("flags", string.Join(", ", kind.Flags)));
            if (kind.MemberOf.Count > 0)
                properties.Add(new PreviewProperty("memberOf", string.Join(", ", kind.MemberOf)));
        }

        return Documentation(properties, kind?.Description, kind?.Notes);
    }

    // An enum's values, each its key, its value where that is not the key, and its description.
    private PreviewTile Values(IReadOnlyList<EnumValueList.Value> values)
    {
        var tile = Tile(PreviewTiles.Values) with { Count = values.Count, Entries = [.. values.Select(ValueEntry)] };
        return values.Count == 0 ? tile with { State = PreviewTileStates.Empty, Reason = None } : tile;
    }

    // An enum value's line: its key, its value beside it where that is not the key, its description.
    private PreviewEntry ValueEntry(EnumValueList.Value value)
    {
        return new PreviewEntry(value.Name, Describe(value.Description))
        {
            Value = value.EngineValue.Equals(value.Name, StringComparison.Ordinal) ? null : value.EngineValue
        };
    }

    // A schema element's documentation: its properties, its description and its notes, ranked as
    // the hovers rank them.
    private PreviewTile Documentation(IReadOnlyList<PreviewProperty> properties,
        IReadOnlyDictionary<string, string>? description, IReadOnlyList<SchemaNote>? notes)
    {
        return Tile(PreviewTiles.Documentation) with
        {
            Properties = properties,
            Text = Describe(description),
            Notes =
            [
                .. SchemaNote.Ranked(notes ?? [])
                    .Select(n => new PreviewNote(n.Kind.ToString(), Describe(n.Text), n.Value))
            ]
        };
    }

    // A description in the language the server documents in, else English; none for an empty one.
    private string? Describe(IReadOnlyDictionary<string, string>? text)
    {
        return text?.GetValueOrDefault(locale) ?? text?.GetValueOrDefault("en");
    }

    private PreviewTile Header(Entry entry)
    {
        return Tile(PreviewTiles.Identity) with
        {
            Entry = entry.Row, Location = entry.Node.Location, VariantOf = entry.Node.VariantOf,
            File = FileOf(entry.Node)
        };
    }

    // The entry's file on disk as its header describes it: size and dates, a script's lines besides.
    // Nothing for one with no file, or one that has gone since it was indexed.
    private PreviewFile? FileOf(GetSymbolNodeResult node)
    {
        if (node.File is not { } path || !files.File.Exists(path)) return null;
        var info = files.FileInfo.New(path);
        var lines = node.Entry is { } entry && path.EndsWith(".lua", StringComparison.OrdinalIgnoreCase)
            ? texts.GetText(entry.Id)?.Text.Split('\n').Length
            : null;
        return new PreviewFile(info.Length, info.CreationTimeUtc, info.LastWriteTimeUtc) { Lines = lines };
    }

    // A model's counts, for its header: its bones from the model file's own skeleton, and how many of
    // each relation it has. Not the model catalog's names, which a mesh named apart from any bone
    // adds to (measured on FoC: the Star Destroyer's 71 bones against 74 names); a model that cannot
    // be read has no bone count to give.
    private List<PreviewFact> ModelFacts(Entry entry)
    {
        int Counted(string relation)
        {
            return entry.Node.Relations.FirstOrDefault(r => r.Relation == relation)?.Count ?? 0;
        }

        List<PreviewFact> facts = bonesOf(entry.Row.Id) is { } bones ? [new PreviewFact("bones", bones)] : [];
        facts.AddRange(
        [
            new PreviewFact("textures", Counted("textures")),
            new PreviewFact("particleSystems", Counted("particleSystems")),
            new PreviewFact("animations", Counted("animations"))
        ]);
        return facts;
    }

    // What an asset names that no file holds: a texture, or a particle system a proxy names. And for an
    // animation, that the game never opens it: its name is one the game builds for no model (#293).
    private PreviewTile AssetProblems(string page, string id)
    {
        IEnumerable<PreviewEntry> Missing(string relation, string reason)
        {
            // A relation the page does not have - a particle system's particle systems - is no rows.
            return (relations.Rows(page, id, relation) ?? [])
                .Where(r => r.Origin == "missing")
                .Select(r => new PreviewEntry(r.Name, null) { Severity = "warning", Reason = reason });
        }

        var found = Missing("textures", "missingTexture").Concat(Missing("particleSystems", "missingParticleSystem"))
            .ToList();
        if (page == "animations" && relations.NeverOpened(id) is { } never)
            found.Add(new PreviewEntry(never.Name, null) { Severity = "warning", Reason = never.Reason });
        return Problems(found);
    }

    /// <summary>
    ///     The errors and warnings inside the definition the game uses; a hint is not a problem. Out of
    ///     scope for an object no text file of the project holds.
    /// </summary>
    private PreviewTile XmlProblems(SymbolLocation? location)
    {
        var notInProject = Tile(PreviewTiles.Problems) with
        {
            State = PreviewTileStates.OutOfScope, Reason = "notInProject"
        };
        if (location is null || texts.GetText(location.Uri) is not { } document) return notInProject;
        var parsed = ParsedXmlDocument.Parse(document.Text);
        var span =
            parsed.Spans.Elements.FirstOrDefault(e => parsed.LineIndex.GetPosition(e.Start).Line == location.Line);
        if (span is null) return notInProject;
        var last = parsed.LineIndex.GetPosition(span.End - 1).Line;

        var found = diagnostics.Collect(location.Uri, document.Text, index)
            .Where(d => d.Severity is DiagnosticSeverity.Error or DiagnosticSeverity.Warning)
            .Where(d => d.Range.Start.Line >= location.Line && d.Range.Start.Line <= last)
            .Select(d => new PreviewEntry(d.Message.Text(), d.Code?.String)
            {
                Location = new SymbolLocation(location.Uri, d.Range.Start.Line),
                Severity = d.Severity == DiagnosticSeverity.Error ? "error" : "warning"
            })
            .ToList();
        return Problems(found);
    }

    private static PreviewTile Problems(List<PreviewEntry> found)
    {
        return found.Count == 0
            ? Tile(PreviewTiles.Problems) with { Count = 0, State = PreviewTileStates.Empty, Reason = "noProblems" }
            : Tile(PreviewTiles.Problems) with { Count = found.Count, Entries = found };
    }

    // The card the encyclopedia action shows, by the action's reason: a planet's is not drawn yet
    // (#523), and an object without body text has none.
    private static PreviewTile Encyclopedia(Entry entry)
    {
        var action = entry.Node.Actions.FirstOrDefault(a => a.Action == "encyclopedia");
        return action switch
        {
            { Reason: null } => Tile(PreviewTiles.Encyclopedia) with { ObjectId = entry.Row.Id },
            { Reason: "planet" } => Tile(PreviewTiles.Encyclopedia) with
            {
                State = PreviewTileStates.OutOfScope, Reason = "planet"
            },
            _ => Tile(PreviewTiles.Encyclopedia) with
            {
                State = PreviewTileStates.Empty, Reason = action?.Reason ?? "noEncyclopedia"
            }
        };
    }

    // Every relation the entry names, each with its entries; what names it is a tile of its own.
    private PreviewTile RelationGroups(Entry entry)
    {
        List<PreviewRelationGroup> groups =
        [
            .. entry.Node.Relations
                .Where(r => r.Relation is not (ReferencedBy or "overrides") && r.Count > 0)
                .Select(r => EntriesOf(entry, r.Relation))
                .Where(e => e.Entries.Count > 0)
                .Select(e => new PreviewRelationGroup(e.Relation, e.Entries.Count, e.Entries))
        ];
        if (groups.Count > 0)
            return Tile(PreviewTiles.Relations) with { Count = groups.Sum(g => g.Count), Groups = groups };
        var reason = entry.Node.Relations.Any(r => r.Reason == NotInModFiles) ? NotInModFiles : None;
        return Tile(PreviewTiles.Relations) with { Count = 0, State = PreviewTileStates.Empty, Reason = reason };
    }

    // The unit's buttons, each with the ability it activates, from its effective Unit_Abilities_Data.
    private PreviewTile ActiveAbilities(Entry entry)
    {
        var effective = EffectiveOf(entry);
        var buttons = UnitAbilityReader.Read(effective?.FragmentOf(EncyclopediaTags.UnitAbilitiesData));
        return Listed(PreviewTiles.ActiveAbilities,
            [.. buttons.Select(b => new PreviewEntry(b.Type, b.Tag(GuiActivatedAbilityName)))],
            TagsHeld(entry, effective) ? None : NotInModFiles);
    }

    // The abilities of the type's Abilities list that no button activates, each by its name and its
    // ability class. Every ability a button names is a User_Input one, and no other is ever named
    // (measured on FoC: 81 of 81, EaW: 19 of 19).
    private PreviewTile PassiveAbilities(Entry entry)
    {
        var effective = EffectiveOf(entry);
        var activated = UnitAbilityReader.Read(effective?.FragmentOf(EncyclopediaTags.UnitAbilitiesData))
            .Select(b => b.Tag(GuiActivatedAbilityName))
            .OfType<string>()
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        return Listed(PreviewTiles.PassiveAbilities,
        [
            .. UnitAbilityReader.ReadEveryBlock(effective?.FragmentOf(Abilities))
                .Where(a => !activated.Contains(a.Type))
                .Select(a => new PreviewEntry(a.Type, a.Element))
        ], TagsHeld(entry, effective) ? None : NotInModFiles);
    }

    // Whether the entry's tags are known: a definition only the game holds has none the baseline carries.
    private static bool TagsHeld(Entry entry, EffectiveObject? effective)
    {
        return entry.Row.Origin != "game" || effective is { Tags.Length: > 0 };
    }

    // A game object as the game merges it with its bases; none for any other entry.
    private EffectiveObject? EffectiveOf(Entry entry)
    {
        return entry.Subject is null
            ? null
            : new EffectiveObjectResolver(index, schema, tags).Resolve(entry.Row.Id, GameTypeNames.GameObjectType);
    }

    // A list of the relation's entries; an empty one says why, by the relation's own reason.
    private static PreviewTile Listed(string relation, List<PreviewEntry> rows, string? emptyReason)
    {
        var tile = Tile("entries") with { Relation = relation, Count = rows.Count, Entries = rows };
        return rows.Count == 0 ? tile with { State = PreviewTileStates.Empty, Reason = emptyReason ?? None } : tile;
    }

    // Every entry of the relation: the tile scrolls, so nothing is held back.
    private PreviewTile Entries(Entry entry, string relation)
    {
        var (_, rows) = EntriesOf(entry, relation);
        return Listed(relation, rows, entry.Node.Relations.FirstOrDefault(r => r.Relation == relation)?.Reason);
    }

    private (string Relation, List<PreviewEntry> Entries) EntriesOf(Entry entry, string relation)
    {
        var rows = relations.Rows(entry.Page, entry.Row.Id, relation) ?? [];
        return (relation, rows
            .Select(r => new PreviewEntry(r.Name,
                // An object that borrows a clip is said with the model of its own that the clip moves.
                relation == "playedThroughOverride"
                    ? r.Value
                    // A tag is said with its type: one tag name is a tag on several.
                    : r.Page == "schemaTags"
                        ? r.Id[..r.Id.IndexOf('/')]
                        // An asset's type is its extension, which its name already ends with.
                        : r.Type is { } type && r.Name.EndsWith(type, StringComparison.OrdinalIgnoreCase)
                            ? null
                            : r.Type)
            {
                Row = r
            })
            .ToList());
    }

    // A tile of a kind, placed by its layout.
    private static PreviewTile Tile(string kind)
    {
        return new PreviewTile(kind, 0, 0, 0, 0);
    }

    /// <summary>The entry a preview is for, and what its page is chosen by.</summary>
    /// <param name="Subject">A game object's, for its page and its dedicated tiles' conditions; null otherwise.</param>
    private sealed record Entry(string Page, SymbolRow Row, GetSymbolNodeResult Node, PageSubject? Subject);
}