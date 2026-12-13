// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Server.ModBrowser.Pages;
using PG.StarWarsGame.LSP.Server.Persistence;
using PG.StarWarsGame.LSP.Server.Story;
using PG.StarWarsGame.LSP.Story.Discovery;
using PG.StarWarsGame.LSP.Story.Graph;
using PG.StarWarsGame.LSP.Core.Assets;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     The stories of the Mod Browser (#383, #497). A story is what a campaign declares for one
///     faction: a campaign lists its stories in its own place, each as its faction - the shape the
///     campaign view had - and a campaign reached through a faction lists that faction's story
///     alone. A story opens as its graph and lists its plot files, its battles in the order it
///     reaches them and its script in its own place. The way in is the Campaign list of Game Data,
///     which is all the Story outline lists.
/// </summary>
/// <remarks>
///     A projection of what the story model service already answers; nothing is indexed for it.
///     Which campaign declares which faction's story comes from the chain alone, so a campaign's
///     factions, a faction's campaigns and a story itself build no story model. Only a story whose
///     battles are listed, and a battle, ask for their faction's model, and the service keeps that
///     one.
/// </remarks>
public sealed partial class StoryOutlineSource(
    IStoryModelService models,
    IGameIndexService index,
    ISchemaProvider schema,
    IGameAssetResolver assets)
    : ISymbolOutlineSource, IScriptLoaders, IRowFacts
{
    /// <summary>What the page a story and its battles are entries of starts with; the campaign's name follows.</summary>
    public const string PagePrefix = "story:";

    /// <summary>A campaign's page of its stories, one per faction it declares a story for.</summary>
    public const string FactionsPage = "factions";

    /// <summary>A faction's page of the campaigns that declare a story for it.</summary>
    public const string CampaignsPage = "campaigns";

    /// <summary>A story's page of its battles.</summary>
    public const string BattlesRelation = "battles";

    /// <summary>The list a campaign's stories are rows of: a story is listed nowhere at the top.</summary>
    public const string StoriesList = "stories";

    /// <summary>The scripts a story's or a battle's plots attach: a reference to entries of the Scripts outline.</summary>
    public const string ScriptReference = "luaScript";

    /// <summary>The action that opens a story's or a battle's graph: the graph proper, in a panel of its own.</summary>
    public const string GraphAction = "storyGraph";

    private const string CampaignKind = "Campaign";
    private const string FactionKind = "Faction";
    private const string StoryKind = "Story";
    private const string BattleKind = "Battle";
    private const string CampaignList = "xml:" + CampaignKind;
    private const string ScriptList = "luaScripts";

    private static readonly string[] s_outlines = [SymbolOutlines.Story];

    public IReadOnlyList<string> Outlines => s_outlines;

    public IReadOnlyList<DossierPage> DossierPages => field ??=
    [
        new CampaignStories(this), new FactionCampaigns(this),
        // A story's pages in the order the tree shows them.
        new PlotFiles(this, StoryKind), new StoryBattles(this),
        .. s_nameKinds.Select(kind => new StoryNamesPage(this, kind.Kind)),
        new PlotFiles(this, BattleKind), new PlotFileEvents(this)
    ];

    /// <summary>The Story outline has no lists of its own: it is the way in to the campaigns.</summary>
    public IReadOnlyList<SymbolPageSummary> Pages(string outline)
    {
        return outline == SymbolOutlines.Story
            ? [.. Catalog().Outline(SymbolOutlines.GameData).Where(p => p.Page == CampaignList)]
            : [];
    }

    public bool Owns(string page)
    {
        return page.StartsWith(PagePrefix, StringComparison.Ordinal);
    }

    /// <summary>The story chain knows which faction a campaign is played as: what a set picks its member by.</summary>
    public bool Describes(string page)
    {
        return page == CampaignList;
    }

    public SymbolRow Describe(SymbolRow row)
    {
        var current = index.Current;
        var definition = current.ResolveOfType(row.Id, CampaignKind)?.Origin as FileOrigin;
        return row with
        {
            Value = Chain(row.Id)?.PlayerFaction ?? row.Value,
            SetAt = CampaignSets.WrittenAt(current, definition, row.Group) is { } written
                ? new SymbolSpot(definition!.Uri, written.TagLine, written.TagColumn)
                : null
        };
    }

    /// <summary>
    ///     The stories whose own plots attach a script, then every battle whose plots do, under each
    ///     story it is a battle of. A script the story chain never reaches is answered from the chain
    ///     alone; for one it reaches, every story's model is asked for its battles.
    /// </summary>
    public IReadOnlyList<SymbolRow> LoadersOf(string scriptFile)
    {
        if (!models.GetChainResult().LuaScripts.Any(Attached)) return [];

        var stories = Stories();
        return
        [
            .. stories.Where(s => ScriptsOf(s).Any(Attached)).Select(StoryRow),
            .. stories.SelectMany(s => BattlesOf(s).Where(b => b.LuaScripts.Any(Attached))
                .Select(b => BattleRow(s, b)))
        ];

        // A plot names a script without its extension, a script entry is its file.
        bool Attached(string written)
        {
            return Same(ScriptFile(written), scriptFile);
        }
    }

    public IReadOnlyList<DossierBinding> Binds(string page, string id)
    {
        if (Story(page, id) is { } story) return Bindings(story, id);
        if (Battle(page, id) is var (faction, _)) return [new DossierBinding(BattleKind, id), .. StandsFor(faction)];
        return HeldBy(page, id) is { } held
            ? [new DossierBinding(held.Kind, id), .. StandsFor(held.Story)]
            : [];
    }

    // What an entry of a story stands for besides what it is: the story, its campaign and its faction.
    private static IEnumerable<DossierBinding> StandsFor(StoryModelKey story)
    {
        return Bindings(story, EntryId(story)).Select(b => b with { Self = false });
    }

    // A story stands for its campaign and its faction: every page beneath it is filtered to them.
    private static List<DossierBinding> Bindings(StoryModelKey story, string id)
    {
        return
        [
            new DossierBinding(StoryKind, id), new DossierBinding(CampaignKind, story.Campaign, false),
            new DossierBinding(FactionKind, story.Faction, false)
        ];
    }

    /// <summary>
    ///     The rows of a reference of an entry. An entry's pages are answered for a path, by the
    ///     classes that are the pages; a story's page has no list of its own to show.
    /// </summary>
    public GetSymbolPageResult Page(GetSymbolPageParams request)
    {
        var rows = request.Parent is { } parent && Entry(parent.Page, parent.Id) is { } entry
            ? ReferencesOf(parent.Page, parent.Id).FirstOrDefault(r => r.Key == parent.Relation)?.Rows(entry) ?? []
            : [];
        return SymbolPageFilter.Apply(rows, request, []);
    }

    public GetSymbolNodeResult Node(string page, string id)
    {
        if (Entry(page, id) is not { } entry) return new GetSymbolNodeResult(null, []);

        var relations = ReferencesOf(page, id).Select(reference =>
        {
            var count = reference.Rows(entry).Count;
            return new SymbolRelation(reference.Key, count, count == 0 ? "none" : null)
                { Role = reference.Role, Lists = reference.Lists, Inline = reference.IsInline };
        }).ToList();
        if (HeldBy(page, id) is { } held)
            // What a story holds opens into nothing of its own yet: it goes to where it is written.
            return new GetSymbolNodeResult(entry, relations)
            {
                Location = held.Location,
                Actions = held.Location is null ? [] : [new SymbolAction("definition", null)],
                Open = new SymbolAction("open", "noPreview")
            };

        // A story opens as a preview page, as every entry does, and offers its graph - whole, or
        // cut down to a battle - as an action (#385). Where it is written is its plot manifest, a
        // battle's its own.
        var written = Story(page, id) is { } told
            ? ManifestLocation(ManifestOf(told))
            : Battle(page, id) is var (_, fought)
                ? ManifestLocation(fought.Key)
                : null;
        return new GetSymbolNodeResult(entry, relations)
        {
            Location = written,
            Actions =
            [
                new SymbolAction("definition", written is null ? "notFound" : null),
                new SymbolAction(GraphAction, null)
            ],
            Story = Story(page, id) is { } story
                ? new SymbolStoryTarget(story.Campaign, story.Faction)
                : Battle(page, id) is var (faction, battle)
                    ? new SymbolStoryTarget(faction.Campaign, faction.Faction)
                        { Scope = battle.Key, ScopeLabel = battle.Label }
                    : null
        };
    }

    /// <summary>
    ///     A story's and a battle's preview page: who it is, and what it holds, each in a tile -
    ///     its plot files, and for a story its battles in play order. Nothing for what a story
    ///     holds besides: a plot file, an event and a name only select.
    /// </summary>
    public GetSymbolPreviewResult? Preview(string page, string id, Func<string, TileLayout?> saved)
    {
        var story = Story(page, id);
        if (story is null && Battle(page, id) is null) return null;

        var node = Node(page, id);
        if (node.Entry is not { } entry) return null;

        // Asked as at the root of its own dossier: the entry is all its path holds.
        var bound = Binds(page, id).ToDictionary(b => b.Kind, b => b.Id, StringComparer.OrdinalIgnoreCase);
        var kind = story is null ? BattleKind : StoryKind;
        var definition = story is null ? PreviewPages.Battle : PreviewPages.Story;
        return TileLayouts.Compose(definition, saved(definition.Id), tile => tile switch
        {
            PlotFilesPage => Listed(new PlotFiles(this, kind), bound),
            BattlesRelation => Listed(new StoryBattles(this), bound),
            _ => new PreviewTile(PreviewTiles.Identity, 0, 0, 0, 0) { Entry = entry, Location = node.Location }
        });
    }

    // One page of a dossier as a tile, unplaced: its rows as lines, each opening the entry it is.
    private static PreviewTile Listed(DossierPage listed, IReadOnlyDictionary<string, string> bound)
    {
        var rows = listed.Rows(bound);
        return new PreviewTile("entries", 0, 0, 0, 0)
        {
            Relation = listed.Key,
            Count = rows.Count,
            // The row carries what its list says of it - a plot file's state, a battle's place -
            // as a key; the line names the entry and opens it.
            Entries = [.. rows.Select(row => new PreviewEntry(row.Name, null) { Row = row })],
            State = rows.Count == 0 ? PreviewTileStates.Empty : PreviewTileStates.Content,
            Reason = rows.Count == 0 ? "none" : null
        };
    }

    // The row of a story, of a battle or of something a story holds; null when the page and the id name none.
    private SymbolRow? Entry(string page, string id)
    {
        if (Story(page, id) is { } story) return StoryRow(story);
        if (Battle(page, id) is var (faction, battle)) return BattleRow(faction, battle);
        return HeldBy(page, id)?.Row;
    }

    // A story is listed by its faction and its campaign: one faction has a story in every campaign
    // that declares one, and each opens a graph of its own. It says which plot manifest it is
    // written in, as its campaign writes the name.
    private SymbolRow StoryRow(StoryModelKey key)
    {
        var origin = Origin(key.Campaign);
        return new SymbolRow(EntryId(key), key.Faction + " - " + key.Campaign, null, [], origin.Key, origin.Name, [],
            PagePrefix + key.Campaign) { Detail = ManifestOf(key) };
    }

    // The plot manifest a campaign declares for a faction, as it writes it; null where it declares none.
    private string? ManifestOf(StoryModelKey key)
    {
        return models.GetChainResult().Campaigns.FirstOrDefault(c => Same(c.Name, key.Campaign))?.FactionManifests
            .FirstOrDefault(f => Same(f.Faction, key.Faction))?.ManifestFile;
    }

    // Where a plot manifest is: the highest project's copy of the file, whatever case the campaign
    // writes its name in. Null for one no project holds.
    private SymbolLocation? ManifestLocation(string? manifest)
    {
        if (string.IsNullOrEmpty(manifest)) return null;

        var file = "/" + StoryReferenceTypes.NormalizeRelativePath(manifest);
        return index.Current.Documents.Values
            .Where(d => d.DocumentUri.EndsWith(file, StringComparison.OrdinalIgnoreCase))
            .MaxBy(d => d.LayerRank) is { } document
            ? new SymbolLocation(document.DocumentUri, 0)
            : null;
    }

    // A campaign's factions are separate stories, so a story is looked up by both.
    private static string EntryId(StoryModelKey key)
    {
        return key.Campaign + "/" + key.Faction;
    }

    // Looked up by campaign, faction and its own key: two factions of one campaign may fight the
    // same battle, and each has its own story of it.
    private SymbolRow BattleRow(StoryModelKey key, StoryBattle battle)
    {
        var origin = Origin(key.Campaign);
        return new SymbolRow(EntryId(key) + "/" + battle.Key, battle.Label, null, [], origin.Key, origin.Name, [],
            PagePrefix + key.Campaign);
    }

    // The story a page and an id name; null when the campaign declares no such story.
    private StoryModelKey? Story(string page, string id)
    {
        if (!Owns(page)) return null;

        var campaign = page[PagePrefix.Length..];
        return Stories().FirstOrDefault(k => Same(k.Campaign, campaign) && Same(EntryId(k), id));
    }

    // Every story there is: each campaign's factions, in the order the campaign declares them.
    private IReadOnlyList<StoryModelKey> Stories()
    {
        return models.GetModelKeys();
    }

    // A campaign as the story chain read it; null for one the chain does not reach.
    private StoryCampaignChain? Chain(string campaign)
    {
        return models.GetChainResult().Campaigns.FirstOrDefault(c => Same(c.Name, campaign));
    }

    // A faction's role in a campaign: the player's faction -
    // with the AI type its player keeps, when it has one - else a human's or an AI's by its
    // control pair; nothing where the campaign says nothing about the faction. A control type of
    // Human is no AI, and every other type is one.
    private static string? Role(StoryCampaignChain? chain, string faction)
    {
        if (chain is null) return null;

        var control = chain.AiControl.GetValueOrDefault(faction)?.Trim();
        var ai = !string.IsNullOrEmpty(control) && !Same(control, "Human");
        if (Same(chain.PlayerFaction, faction)) return ai ? "player:" + control : "player";
        return string.IsNullOrEmpty(control) ? null : ai ? "ai:" + control : "human";
    }

    // The battle a page and an id name, with the story it is a battle of; null when no story of
    // the campaign has such a battle. Only the story the id names is asked for its model.
    private (StoryModelKey Faction, StoryBattle Battle)? Battle(string page, string id)
    {
        if (!Owns(page)) return null;

        var campaign = page[PagePrefix.Length..];
        foreach (var key in Stories().Where(k => Same(k.Campaign, campaign)))
        {
            var prefix = EntryId(key) + "/";
            // What a story holds besides its battles is marked as what it is, and is no battle.
            if (!id.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) || Marked(id[prefix.Length..])) continue;

            var battle = BattlesOf(key).FirstOrDefault(b => Same(b.Key, id[prefix.Length..]));
            if (battle is not null) return (key, battle);
        }

        return null;
    }

    // A story's battles in play order - the model's rank.
    private IEnumerable<StoryBattle> BattlesOf(StoryModelKey key)
    {
        return (models.GetCampaignModel(key.Campaign, key.Faction)?.Battles ?? []).OrderBy(b => b.Rank);
    }

    // The scripts a story's own plots attach, as its faction's manifest writes them. The chain
    // holds them, so no model is built for them.
    private IReadOnlyList<string> ScriptsOf(StoryModelKey key)
    {
        var manifest = ManifestOf(key);
        return models.GetChainResult().Manifests.FirstOrDefault(m => Same(m.ManifestFile, manifest))?.LuaScripts ??
               [];
    }

    // Where the campaign's definition comes from: the layer of the file that holds the one the
    // game uses, else the game's own. A story and a battle are listed with their campaign's.
    private (string Key, string? Name) Origin(string campaign)
    {
        var current = index.Current;
        return current.ResolveOfType(campaign, CampaignKind) is { Origin: FileOrigin file } symbol
            ? ("layer:" + current.LayerRankOf(symbol), current.Documents.GetValueOrDefault(file.Uri)?.LayerName)
            : ("game", null);
    }

    private SymbolCatalog Catalog()
    {
        return SymbolCatalog.For(index.Current, assets.Names, schema);
    }

    // An object a story names, as the entry Game Data lists; named as missing where none is.
    private SymbolRow Object(string name, string type)
    {
        return Catalog().FindObject(name, type) ?? new SymbolRow(name, name, type, [], "missing", null, []);
    }

    private static bool Same(string? a, string? b)
    {
        return string.Equals(a, b, StringComparison.OrdinalIgnoreCase);
    }

    // The file a script name written in a plot means.
    private static string ScriptFile(string written)
    {
        return Path.HasExtension(written) ? written : written + ".lua";
    }

    /// <summary>
    ///     A campaign's stories, in the campaign's own place: one per faction it declares a story
    ///     for, the player's first and the rest in the order it declares them, each listed as its
    ///     faction with who plays it in the campaign - the shape the campaign view had. The faction
    ///     on the path is a filter: reached through a faction, the campaign lists that one's story.
    /// </summary>
    private sealed class CampaignStories(StoryOutlineSource on) : DossierPage
    {
        public override string Kind => CampaignKind;
        public override string Key => FactionsPage;
        public override string Lists => StoriesList;
        public override bool IsInline => true;

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            var chain = on.Chain(bound[CampaignKind]);
            var faction = bound.GetValueOrDefault(FactionKind);
            return
            [
                .. on.Stories().Where(k => Same(k.Campaign, bound[CampaignKind]) &&
                                           (faction is null || Same(k.Faction, faction)))
                    .OrderBy(k => Same(chain?.PlayerFaction, k.Faction) ? 0 : 1)
                    .Select(k => on.StoryRow(k) with { ListedAs = k.Faction, Value = Role(chain, k.Faction) })
            ];
        }
    }

    /// <summary>
    ///     A faction's campaigns: those that declare a story for it, in document order. The campaign on
    ///     the path is a filter: reached through a campaign, the faction lists that one.
    /// </summary>
    private sealed class FactionCampaigns(StoryOutlineSource on) : DossierPage
    {
        public override string Kind => FactionKind;
        public override string Key => CampaignsPage;
        public override string Lists => CampaignList;

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            var campaign = bound.GetValueOrDefault(CampaignKind);
            return
            [
                .. on.Stories().Where(k => Same(k.Faction, bound[FactionKind]) &&
                                           (campaign is null || Same(k.Campaign, campaign)))
                    .Select(k => on.Describe(on.Object(k.Campaign, CampaignKind)))
            ];
        }
    }

    /// <summary>A story's battles, in the order it reaches them.</summary>
    private sealed class StoryBattles(StoryOutlineSource on) : DossierPage
    {
        public override string Kind => StoryKind;
        public override string Key => BattlesRelation;
        public override string Lists => BattlesRelation;
        public override bool IsInline => true;

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            var id = bound[StoryKind];
            var story = on.Stories().FirstOrDefault(k => Same(EntryId(k), id));
            if (story is null) return [];

            // Numbered in the order the story reaches them, of how many there are.
            var battles = on.BattlesOf(story).ToList();
            return
            [
                .. battles.Select((battle, at) =>
                    on.BattleRow(story, battle) with { Value = $"{at + 1}/{battles.Count}" })
            ];
        }
    }

    /// <summary>
    ///     The scripts a story's own plots attach, or a battle's: entries of the Scripts outline, each
    ///     the root of a dossier of its own. One no file of the project is, is named as missing.
    /// </summary>
    private sealed class AttachedScripts(StoryOutlineSource on) : DossierReference
    {
        public override string Key => ScriptReference;
        public override string Lists => ScriptList;
        public override bool IsInline => true;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            var page = entry.Page ?? "";
            var names = on.Story(page, entry.Id) is { } story
                ? on.ScriptsOf(story)
                : on.Battle(page, entry.Id) is var (_, battle)
                    ? battle.LuaScripts
                    : [];
            var catalog = on.Catalog();
            // Listed by the name the manifest writes, which the file on disk seldom spells the same.
            return
            [
                .. names.Select(name => (catalog.Find(ScriptList, ScriptFile(name)) ??
                                         new SymbolRow(name, name, ".lua", [], "missing", null, [])) with
                {
                    ListedAs = name
                })
            ];
        }
    }
}
