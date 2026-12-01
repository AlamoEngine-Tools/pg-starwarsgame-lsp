// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Runtime.CompilerServices;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Story.Discovery;
using PG.StarWarsGame.LSP.Story.Graph;
using PG.StarWarsGame.LSP.Story.Model;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     What a story holds besides its battles (#497): its plot files, the events of each, and the
///     flags, notifications and AI triggers its events name. Each is an entry of its story - the
///     same name in another story is another entry - so its id starts with the story's.
/// </summary>
public sealed partial class StoryOutlineSource
{
    /// <summary>A story's page of its own plot files, and a battle's of its.</summary>
    public const string PlotFilesPage = "plotFiles";

    /// <summary>A plot file's page of its events.</summary>
    public const string EventsPage = "events";

    /// <summary>A story's page of its flags, and an event's reference to those it names.</summary>
    public const string FlagsPage = "flags";

    /// <summary>A story's page of the notifications its events listen for, and an event's reference to its own.</summary>
    public const string NotificationsPage = "notifications";

    /// <summary>A story's page of the AI triggers its events set, and an event's reference to its own.</summary>
    public const string AiTriggersPage = "aiTriggers";

    /// <summary>The events an event's prerequisites name.</summary>
    public const string WaitsForReference = "waitsFor";

    /// <summary>The events whose prerequisites name an event.</summary>
    public const string WaitedByReference = "waitedBy";

    /// <summary>The game objects an event's parameters name: what an object's own tags name is the same key.</summary>
    public const string ObjectsReference = "otherReferences";

    /// <summary>The events that set a flag or an AI trigger.</summary>
    public const string SetByReference = "setBy";

    /// <summary>The events that read a flag.</summary>
    public const string ReadByReference = "readBy";

    /// <summary>The scripts of a story that emit a notification.</summary>
    public const string RaisedByReference = "raisedBy";

    /// <summary>The events that listen for a notification.</summary>
    public const string ListenedByReference = "listenedBy";

    private const string PlotKind = "PlotFile";
    private const string EventKind = "StoryEvent";
    private const string PlotMark = "plot:";
    private const string EventMark = "event:";

    // What an id says a name is, the kind it is on a path, and the key it is listed under.
    private static readonly (StoryNameKind Kind, string Mark, string DossierKind, string Key)[] s_nameKinds =
    [
        (StoryNameKind.Flag, "flag:", "StoryFlag", FlagsPage),
        (StoryNameKind.Notification, "notification:", "StoryNotification", NotificationsPage),
        (StoryNameKind.AiTrigger, "aiTrigger:", "StoryAiTrigger", AiTriggersPage)
    ];

    // One projection per model, kept as long as the story model service keeps the model.
    private readonly ConditionalWeakTable<StoryCampaignModel, StoryNames> _names = [];

    private sealed record PlotFile(string Written, bool Active);

    /// <summary>Something a story holds that is neither the story nor a battle of it.</summary>
    /// <param name="Story">The story that holds it.</param>
    /// <param name="Kind">What it is on a path.</param>
    /// <param name="Row">Its row.</param>
    /// <param name="Location">Where it is written; null where nothing says.</param>
    private sealed record Held(StoryModelKey Story, string Kind, SymbolRow Row, SymbolLocation? Location)
    {
        public StoryNode? Event { get; init; }
        public StoryName? Name { get; init; }
    }

    // The story an id sits under, and what follows the story's own id; null for an id under none.
    private (StoryModelKey Story, string Tail)? Under(string id)
    {
        foreach (var key in Stories())
        {
            var prefix = EntryId(key) + "/";
            if (id.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) return (key, id[prefix.Length..]);
        }

        return null;
    }

    private static string? After(string rest, string mark)
    {
        return rest.StartsWith(mark, StringComparison.Ordinal) ? rest[mark.Length..] : null;
    }

    // Whether what follows a story's id names something the story holds rather than a battle: a
    // battle's key is a file's name, which holds no colon.
    private static bool Marked(string rest)
    {
        return After(rest, PlotMark) is not null || After(rest, EventMark) is not null ||
               s_nameKinds.Any(kind => After(rest, kind.Mark) is not null);
    }

    // What a page and an id name of a story's plot files, events and names; null for anything else,
    // and for a plot file no project holds - that one is named in its list and is no entry.
    private Held? HeldBy(string page, string id)
    {
        if (!Owns(page) || Under(id) is not var (story, rest) || !Same(PagePrefix + story.Campaign, page)) return null;

        if (After(rest, PlotMark) is { } file)
        {
            var plot = PlotsOf(story).Concat(BattlesOf(story).SelectMany(PlotsOf))
                .FirstOrDefault(p => GamePaths.Same(p.Written, file));
            return plot is not null && ThreadOf(story, plot.Written) is { } uri
                ? new Held(story, PlotKind, PlotRow(story, plot), new SymbolLocation(uri, 0))
                : null;
        }

        if (NamesOf(story) is not { } names) return null;

        if (After(rest, EventMark) is { } nodeId)
            return names.Event(nodeId) is { } node
                ? new Held(story, EventKind, EventRow(story, node), LocationOf(node)) { Event = node }
                : null;

        foreach (var kind in s_nameKinds)
            if (After(rest, kind.Mark) is { } name)
                return names.Find(kind.Kind, name) is { } found
                    ? new Held(story, kind.DossierKind, NameRow(story, found),
                        // Where the story gives it its meaning, else where it first names it.
                        LocationOf((found.Uses.FirstOrDefault(u => u.Writes) ?? found.Uses[0]).Event)) { Name = found }
                    : null;

        return null;
    }

    // What a story's events name; null for a story whose model cannot be built.
    private StoryNames? NamesOf(StoryModelKey key)
    {
        return models.GetCampaignModel(key.Campaign, key.Faction) is { } model
            ? _names.GetValue(model, m => StoryNames.Of(m.Graph, m.LuaMachines, schema))
            : null;
    }

    // A story's own plot files, as its faction's manifests list them. The chain holds them, so no
    // model is built to list them.
    private List<PlotFile> PlotsOf(StoryModelKey key)
    {
        var chain = models.GetChainResult();
        return
        [
            .. StoryCampaignAssembler.FactionManifestsOf(chain, key.Campaign, key.Faction)
                .SelectMany(manifest => Listed(chain, manifest) ?? [])
                .DistinctBy(plot => GamePaths.Key(plot.Written))
        ];
    }

    // A battle's plot files, as its own manifest lists them.
    private List<PlotFile> PlotsOf(StoryBattle battle)
    {
        return Listed(models.GetChainResult(), battle.Key) ??
               [.. battle.ThreadFiles.Select(file => new PlotFile(file, true))];
    }

    // What one manifest lists: the active plot files, then the suspended; null for a manifest the
    // chain did not read.
    private static List<PlotFile>? Listed(StoryChainScanResult chain, string manifest)
    {
        return chain.Manifests.FirstOrDefault(m => GamePaths.Same(m.ManifestFile, manifest)) is { } contents
            ?
            [
                .. contents.ActiveThreads.Select(file => new PlotFile(file, true)),
                .. contents.SuspendedThreads.Select(file => new PlotFile(file, false))
            ]
            : null;
    }

    // The document a story's plot file is, by the name its manifest writes; null for one no project holds.
    private string? ThreadOf(StoryModelKey key, string written)
    {
        return models.GetCampaignModel(key.Campaign, key.Faction)?.ThreadUriByFile.GetValueOrDefault(written);
    }

    // A plot file with whether its manifest lists it as active. One a project holds is an entry,
    // from that project; one only the game holds is named as packed, one nothing holds as missing.
    private SymbolRow PlotRow(StoryModelKey key, PlotFile plot)
    {
        var state = plot.Active ? "active" : "suspended";
        if (ThreadOf(key, plot.Written) is { } uri)
        {
            var (origin, layer) = OriginOf(uri);
            return new SymbolRow(EntryId(key) + "/" + PlotMark + plot.Written, plot.Written, null, [], origin, layer,
                [], PagePrefix + key.Campaign) { Value = state };
        }

        var shipped = ShippedByTheGame(plot.Written);
        return new SymbolRow(plot.Written, plot.Written, null, [], shipped ? "game" : "missing", null, [])
            { Value = state, Packed = shipped };
    }

    // Whether the game's own files hold a story file the project does not, as the chain scan asks it.
    private bool ShippedByTheGame(string written)
    {
        var file = GamePaths.Key(written);
        var known = index.Current.Baseline.FileTypeMap;
        return known.ContainsKey(file) || known.ContainsKey("data/xml/" + file);
    }

    // An event by what it listens for and what it does, from the project that holds its plot file.
    private SymbolRow EventRow(StoryModelKey key, StoryNode node)
    {
        var (origin, layer) = OriginOf(node.ThreadUri ?? "");
        return new SymbolRow(EntryId(key) + "/" + EventMark + node.Id, node.Label, node.Event?.EventType, [], origin,
            layer, [], PagePrefix + key.Campaign) { Value = node.Event?.RewardType };
    }

    // A flag, a notification or an AI trigger: a name of its story, so listed with the story's origin.
    private SymbolRow NameRow(StoryModelKey key, StoryName name)
    {
        var origin = Origin(key.Campaign);
        var mark = s_nameKinds.First(kind => kind.Kind == name.Kind).Mark;
        return new SymbolRow(EntryId(key) + "/" + mark + name.Name, name.Name, null, [], origin.Key, origin.Name, [],
            PagePrefix + key.Campaign);
    }

    private static SymbolRow Missing(string name, string? type = null)
    {
        return new SymbolRow(name, name, type, [], "missing", null, []);
    }

    // An object an event names, as the entry Game Data lists. Typed where the schema knows the
    // type; a name of no type of its own - a unit, a structure - is whatever object has it.
    private SymbolRow NamedObject(StoryObjectName named)
    {
        return Catalog().FindObject(named.Name,
                   schema.GetObjectType(named.ReferenceType) is null ? null : named.ReferenceType) ??
               Missing(named.Name, named.ReferenceType);
    }

    private static SymbolLocation? LocationOf(StoryNode node)
    {
        return node is { ThreadUri: { } uri, Event: { } written }
            ? new SymbolLocation(uri, written.NameRange.StartLine)
            : null;
    }

    // The project a document is of; the workspace's for one no project lists.
    private (string Key, string? Name) OriginOf(string uri)
    {
        return index.Current.Documents.GetValueOrDefault(uri) is { } document
            ? ("layer:" + document.LayerRank, document.LayerName)
            : ("project", null);
    }

    // What an entry lists besides the pages of its dossier: every one a reference.
    private IReadOnlyList<DossierReference> ReferencesOf(string page, string id)
    {
        if (Story(page, id) is not null || Battle(page, id) is not null) return [new AttachedScripts(this)];

        return HeldBy(page, id) switch
        {
            { Event: not null } =>
            [
                new WaitsFor(this), new WaitedBy(this),
                .. s_nameKinds.Select(kind => new EventNames(this, kind.Kind, kind.Key)), new NamedObjects(this)
            ],
            { Name.Kind: StoryNameKind.Flag } =>
                [new NameUses(this, SetByReference, true), new NameUses(this, ReadByReference, false)],
            { Name.Kind: StoryNameKind.Notification } =>
                [new RaisedBy(this), new NameUses(this, ListenedByReference, false)],
            { Name.Kind: StoryNameKind.AiTrigger } => [new NameUses(this, SetByReference, true)],
            _ => []
        };
    }

    /// <summary>A story's own plot files, or a battle's: the active ones, then the suspended.</summary>
    private sealed class PlotFiles(StoryOutlineSource on, string kind) : DossierPage
    {
        public override string Kind => kind;
        public override string Key => PlotFilesPage;
        public override string Lists => PlotFilesPage;
        public override bool IsInline => true;

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            var id = bound[kind];
            if (kind == StoryKind)
                return on.Stories().FirstOrDefault(k => Same(EntryId(k), id)) is { } story
                    ? [.. on.PlotsOf(story).Select(plot => on.PlotRow(story, plot))]
                    : [];

            return on.Under(id) is var (of, key) && on.BattlesOf(of).FirstOrDefault(b => Same(b.Key, key)) is { } battle
                ? [.. on.PlotsOf(battle).Select(plot => on.PlotRow(of, plot))]
                : [];
        }
    }

    /// <summary>A plot file's events, in the order it writes them.</summary>
    private sealed class PlotFileEvents(StoryOutlineSource on) : DossierPage
    {
        public override string Kind => PlotKind;
        public override string Key => EventsPage;
        public override string Lists => EventsPage;

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            return on.Under(bound[PlotKind]) is var (story, rest) && After(rest, PlotMark) is { } file &&
                   on.ThreadOf(story, file) is { } uri && on.NamesOf(story) is { } names
                ? [.. names.EventsOf(uri).Select(node => on.EventRow(story, node))]
                : [];
        }
    }

    /// <summary>A story's flags, its notifications or its AI triggers, each once.</summary>
    private sealed class StoryNamesPage(StoryOutlineSource on, StoryNameKind kind) : DossierPage
    {
        public override string Kind => StoryKind;
        public override string Key => s_nameKinds.First(k => k.Kind == kind).Key;
        public override string Lists => Key;

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            return on.Stories().FirstOrDefault(k => Same(EntryId(k), bound[StoryKind])) is { } story &&
                   on.NamesOf(story) is { } names
                ? [.. names.All(kind).Select(name => on.NameRow(story, name))]
                : [];
        }
    }

    /// <summary>
    ///     The events an event's prerequisites name, in its own plot file - where the game looks. A
    ///     name no event of the file has is listed as missing.
    /// </summary>
    private sealed class WaitsFor(StoryOutlineSource on) : DossierReference
    {
        public override string Key => WaitsForReference;
        public override string Lists => EventsPage;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return on.HeldBy(entry.Page ?? "", entry.Id) is { Event: { } node } held
                ?
                [
                    .. on.NamesOf(held.Story)!.WaitsFor(node).SelectMany(waited => waited.Events.Count == 0
                        ? [Missing(waited.Name)]
                        : waited.Events.Select(e => on.EventRow(held.Story, e)))
                ]
                : [];
        }
    }

    /// <summary>The events of an event's plot file whose prerequisites name it.</summary>
    private sealed class WaitedBy(StoryOutlineSource on) : DossierReference
    {
        public override string Key => WaitedByReference;
        public override string Lists => EventsPage;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return on.HeldBy(entry.Page ?? "", entry.Id) is { Event: { } node } held
                ? [.. on.NamesOf(held.Story)!.WaitedBy(node).Select(e => on.EventRow(held.Story, e))]
                : [];
        }
    }

    /// <summary>
    ///     The flags, the notifications or the AI triggers an event names: entries of its story, a
    ///     flag and a trigger with whether the event sets it or reads it.
    /// </summary>
    private sealed class EventNames(StoryOutlineSource on, StoryNameKind kind, string key) : DossierReference
    {
        public override string Key => key;

        /// <summary>A story's own list of that kind: its flags, its notifications, its AI triggers.</summary>
        public override string Lists => key;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return on.HeldBy(entry.Page ?? "", entry.Id) is { Event: { } node } held
                ?
                [
                    .. on.NamesOf(held.Story)!.NamedBy(node, kind).Select(use => on.NameRow(held.Story, use.Name) with
                    {
                        // A notification is listened for, and that is all an event does with one.
                        Value = kind == StoryNameKind.Notification ? null : use.Writes ? "sets" : "reads"
                    })
                ]
                : [];
        }
    }

    /// <summary>
    ///     The game objects an event's parameters name: the entries Game Data lists, each the root of
    ///     a dossier of its own. A name nothing defines is listed as missing.
    /// </summary>
    private sealed class NamedObjects(StoryOutlineSource on) : DossierReference
    {
        public override string Key => ObjectsReference;

        /// <summary>Of several kinds: whatever XML type a parameter names.</summary>
        public override string? Lists => null;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return on.HeldBy(entry.Page ?? "", entry.Id) is { Event: { } node } held
                ? [.. on.NamesOf(held.Story)!.Objects(node).Select(on.NamedObject)]
                : [];
        }
    }

    /// <summary>The events that use a flag, a notification or an AI trigger one way: set it, or read it.</summary>
    private sealed class NameUses(StoryOutlineSource on, string key, bool writes) : DossierReference
    {
        public override string Key => key;
        public override string Lists => EventsPage;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return on.HeldBy(entry.Page ?? "", entry.Id) is { Name: { } name } held
                ?
                [
                    .. name.Uses.Where(use => use.Writes == writes).Select(use => on.EventRow(held.Story, use.Event))
                        .DistinctBy(row => row.Id)
                ]
                : [];
        }
    }

    /// <summary>
    ///     The scripts of a notification's story one of whose states emits it: entries of the Scripts
    ///     outline. A notification an AI script raises has none here - the story does not attach those.
    /// </summary>
    private sealed class RaisedBy(StoryOutlineSource on) : DossierReference
    {
        public override string Key => RaisedByReference;
        public override string Lists => ScriptList;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            if (on.HeldBy(entry.Page ?? "", entry.Id) is not { Name: { } name }) return [];

            var catalog = on.Catalog();
            return [.. name.EmittedBy.Select(uri => catalog.Find(ScriptList, uri) ?? Missing(uri, ".lua"))];
        }
    }
}
