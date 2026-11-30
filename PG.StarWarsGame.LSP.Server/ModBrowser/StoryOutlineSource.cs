// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     The Story outline (#383): a page per campaign, an entry per faction the campaign declares a
///     story for, and under an entry its battles in the order the story reaches them.
/// </summary>
/// <remarks>
///     A projection of what the story model service already answers; nothing is indexed for it. The
///     outline and its pages come from the chain alone - which campaign names which faction's plots -
///     so listing them builds no story model. Only an entry that is opened, or whose battles are
///     listed, asks for its faction's model, and the service keeps that one.
/// </remarks>
public sealed class StoryOutlineSource(IStoryModelService models, IGameIndexService index) : ISymbolOutlineSource
{
    /// <summary>What a story page's key starts with; the campaign's name follows.</summary>
    public const string PagePrefix = "story:";

    /// <summary>The relation of a campaign faction that lists its battles.</summary>
    public const string BattlesRelation = "battles";

    private const string CampaignType = "Campaign";

    private static readonly string[] s_outlines = [SymbolOutlines.Story];

    public IReadOnlyList<string> Outlines => s_outlines;

    public IReadOnlyList<SymbolPageSummary> Pages(string outline)
    {
        if (outline != SymbolOutlines.Story) return [];

        // In document order, a campaign where its first faction is declared.
        return
        [
            .. models.GetModelKeys()
                .GroupBy(k => k.Campaign, StringComparer.OrdinalIgnoreCase)
                .Select(g => new SymbolPageSummary(PagePrefix + g.First().Campaign, g.Count()))
        ];
    }

    public bool Owns(string page)
    {
        return page.StartsWith(PagePrefix, StringComparison.Ordinal);
    }

    public GetSymbolPageResult Page(GetSymbolPageParams request)
    {
        var rows = request.Parent is { } parent
            ? parent.Relation == BattlesRelation && Key(parent.Page, parent.Id) is { } key ? Battles(key) : []
            : Owns(request.Page)
                ? Entries(request.Page[PagePrefix.Length..])
                : [];
        return SymbolPageFilter.Apply(rows, request, []);
    }

    public GetSymbolNodeResult Node(string page, string id)
    {
        if (Key(page, id) is not { } key) return new GetSymbolNodeResult(null, []);

        var battles = Battles(key).Count;
        // A faction's story has no preview tiles: what it opens into is its graph, the client's page.
        return new GetSymbolNodeResult(Entry(key, Origin(key.Campaign)),
                [new SymbolRelation(BattlesRelation, battles, battles == 0 ? "none" : null)])
            { Open = new SymbolAction("open", "noPreview") };
    }

    // A campaign's factions, in the order the campaign declares their stories.
    private List<SymbolRow> Entries(string campaign)
    {
        var origin = Origin(campaign);
        return
        [
            .. models.GetModelKeys()
                .Where(k => string.Equals(k.Campaign, campaign, StringComparison.OrdinalIgnoreCase))
                .Select(k => Entry(k, origin))
        ];
    }

    private static SymbolRow Entry(StoryModelKey key, (string Key, string? Name) origin)
    {
        return new SymbolRow(EntryId(key), key.Faction, null, [], origin.Key, origin.Name, [],
            PagePrefix + key.Campaign);
    }

    // A campaign's factions are separate stories, so an entry is looked up by both.
    private static string EntryId(StoryModelKey key)
    {
        return key.Campaign + "/" + key.Faction;
    }

    // The campaign faction a page and an entry id name; null when the campaign declares no such story.
    private StoryModelKey? Key(string page, string id)
    {
        if (!Owns(page)) return null;

        var campaign = page[PagePrefix.Length..];
        return models.GetModelKeys().FirstOrDefault(k =>
            string.Equals(k.Campaign, campaign, StringComparison.OrdinalIgnoreCase) &&
            string.Equals(EntryId(k), id, StringComparison.OrdinalIgnoreCase));
    }

    // The faction's battles in play order - the model's rank - each by its scope key, which is
    // what opens it as a graph of its own. A battle has no page: it is listed under its faction.
    private List<SymbolRow> Battles(StoryModelKey key)
    {
        var origin = Origin(key.Campaign);
        return
        [
            .. (models.GetCampaignModel(key.Campaign, key.Faction)?.Battles ?? [])
            .OrderBy(b => b.Rank)
            .Select(b => new SymbolRow(b.Key, b.Label, null, [], origin.Key, origin.Name, []))
        ];
    }

    // Where the campaign's definition comes from: the layer of the file that holds the one the
    // game uses, else the game's own. A battle is listed with its campaign's.
    private (string Key, string? Name) Origin(string campaign)
    {
        var current = index.Current;
        return current.ResolveOfType(campaign, CampaignType) is { Origin: FileOrigin file } symbol
            ? ("layer:" + current.LayerRankOf(symbol), current.Documents.GetValueOrDefault(file.Uri)?.LayerName)
            : ("game", null);
    }
}