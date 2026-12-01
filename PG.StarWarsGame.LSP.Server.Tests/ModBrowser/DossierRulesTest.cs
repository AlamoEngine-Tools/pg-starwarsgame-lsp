// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     What a node of the Mod Browser's tree shows depends on the path it was reached on (#497): a
///     page is there while the path holds everything it is about, unless the dossier's filter leaves
///     it out for a reason it states. The tree is recursive: no page is cut because the kind its rows
///     are of is on the path already.
/// </summary>
public sealed class DossierRulesTest
{
    /// <summary>A page that only declares where it shows; the rules never ask one for its rows.</summary>
    private sealed class Page(string kind, string key, string[] about) : DossierPage
    {
        public override string Kind => kind;
        public override string Key => key;
        public override string? Lists => null;
        public override IReadOnlyList<string> About => about;

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            return [];
        }
    }

    private static readonly DossierPage[] s_pages =
    [
        new Page("Campaign", "factions", []),
        // A page every campaign has, whatever its path: it is what tells a campaign from an entry
        // that only binds one.
        new Page("Campaign", "map", []),
        new Page("Faction", "campaigns", []),
        new Page("Planet", "tradeRoutes", []),
        // The one sort of page that exists only in a context.
        new Page("Planet", "startingForces", ["Campaign"]),
        new Page("SpaceUnit", "hardpoints", [])
    ];

    /// <summary>An entry that is of each of the kinds, and binds nothing else.</summary>
    private static DossierStep Entry(string id, params string[] kinds)
    {
        return new DossierStep(id, [.. kinds.Select(k => new DossierBinding(k, id))]);
    }

    private static string[] Shown(params DossierStep[] path)
    {
        return ShownWith(DossierFilter.None, path);
    }

    private static string[] ShownWith(DossierFilter filter, params DossierStep[] path)
    {
        return [.. DossierRules.Shown(s_pages, path, filter).Select(p => p.Kind + "/" + p.Key)];
    }

    /// <summary>A relation is a page or a reference by the class it derives from: none can be neither.</summary>
    [Fact]
    public void APage_SaysItIsAPage()
    {
        Assert.Equal(SymbolRoles.Page, s_pages[0].Role);
    }

    [Fact]
    public void ACampaignAtTheRoot_ListsItsFactionsAndItsMap()
    {
        Assert.Equal(["Campaign/factions", "Campaign/map"], Shown(Entry("GC", "Campaign")));
    }

    [Fact]
    public void AFactionAtTheRoot_ListsItsCampaigns()
    {
        Assert.Equal(["Faction/campaigns"], Shown(Entry("Empire", "Faction")));
    }

    /// <summary>A campaign is on the path: the faction still lists its campaigns, which the campaign filters.</summary>
    [Fact]
    public void AFactionBeneathACampaign_StillListsItsCampaigns()
    {
        Assert.Equal(["Faction/campaigns"], Shown(Entry("GC", "Campaign"), Entry("Empire", "Faction")));
    }

    /// <summary>The tree is recursive: a campaign beneath a faction beneath a campaign has every page of a campaign.</summary>
    [Fact]
    public void NoPage_IsCutBecauseItsKindIsOnThePath()
    {
        Assert.Equal(["Campaign/factions", "Campaign/map"], Shown(Entry("Empire", "Faction"), Entry("GC", "Campaign")));
        Assert.Equal(["Campaign/factions", "Campaign/map"],
            Shown(Entry("GC", "Campaign"), Entry("Empire", "Faction"), Entry("GC", "Campaign")));
    }

    /// <summary>A kind is what an entry behaves as: two game objects of different kinds differ.</summary>
    [Fact]
    public void APageOfOneKind_IsAbsentFromAnEntryThatIsNotOfIt()
    {
        var campaign = Entry("GC", "Campaign");

        Assert.Equal(["Planet/tradeRoutes", "Planet/startingForces"],
            Shown(campaign, Entry("Hoth", "GameObjectType", "Planet")));
        Assert.Equal(["SpaceUnit/hardpoints"], Shown(campaign, Entry("X_Wing", "GameObjectType", "SpaceUnit")));
    }

    /// <summary>A page about a kind is there only with that kind on the path.</summary>
    [Fact]
    public void APageAboutAKind_IsThereOnlyWithThatKindOnThePath()
    {
        Assert.Equal(["Planet/tradeRoutes"], Shown(Entry("Hoth", "GameObjectType", "Planet")));
    }

    [Fact]
    public void AnEntryOfSeveralKinds_HasThePagesOfEach()
    {
        Assert.Equal(["Planet/tradeRoutes", "Planet/startingForces", "SpaceUnit/hardpoints"],
            Shown(Entry("GC", "Campaign"), Entry("Death_Star", "Planet", "SpaceUnit")));
    }

    /// <summary>
    ///     A story binds its campaign and its faction with it, without being either: it has no page
    ///     of theirs, and a faction beneath it has its own pages.
    /// </summary>
    [Fact]
    public void AStory_BindsItsCampaignAndItsFaction_WithoutBeingEither()
    {
        var story = new DossierStep("GC/Empire",
        [
            new DossierBinding("Story", "GC/Empire"), new DossierBinding("Campaign", "GC", false),
            new DossierBinding("Faction", "Empire", false)
        ]);

        Assert.Empty(Shown(story));
        Assert.Equal(["Faction/campaigns"], Shown(story, Entry("Empire", "Faction")));
    }

    /// <summary>
    ///     What an entry stands for is said, not read off its name: a campaign's map is asked for by
    ///     the campaign's own name, and is still no campaign - it has no page of a campaign's.
    /// </summary>
    [Fact]
    public void AnEntryThatStandsForAnother_IsNotOfItsKind_EvenByTheSameName()
    {
        var map = new DossierStep("GC",
            [new DossierBinding("CampaignMap", "GC"), new DossierBinding("Campaign", "GC", false)]);

        Assert.Empty(Shown(Entry("GC", "Campaign"), map));
        Assert.Equal(["CampaignMap"], map.Kinds);
    }

    [Fact]
    public void Bound_HoldsEachKindOfThePath_ToTheNearestEntryThatBindsIt()
    {
        var bound = DossierRules.Bound([Entry("GC", "Campaign"), Entry("Hoth", "Planet"), Entry("Yavin", "Planet")]);

        Assert.Equal("GC", bound["campaign"]);
        Assert.Equal("Yavin", bound["Planet"]);
        Assert.False(bound.ContainsKey("Faction"));
    }

    /// <summary>
    ///     A dossier's filter leaves a page out by the kind of its root and the kind of the node the
    ///     page would sit beneath, for the reason it states; the same page in another dossier stays.
    /// </summary>
    [Fact]
    public void AFilter_LeavesAPageOut_InTheDossierItNames_AndNowhereElse()
    {
        var filter = new DossierFilter([new DossierExclusion("Faction", "Campaign", "map", "Reason of the test")]);

        Assert.Equal(["Campaign/factions"], ShownWith(filter, Entry("Empire", "Faction"), Entry("GC", "Campaign")));
        Assert.Equal(["Campaign/factions", "Campaign/map"], ShownWith(filter, Entry("GC", "Campaign")));
    }

    /// <summary>A page is left out only for a documented reason: an exclusion without one is refused.</summary>
    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void AnExclusion_WithoutAReason_IsRefused(string reason)
    {
        var refused =
            Assert.Throws<ArgumentException>(() => new DossierExclusion("Faction", "Campaign", "map", reason));
        Assert.Contains("reason", refused.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void AnEmptyPath_ShowsNothing()
    {
        Assert.Empty(Shown());
    }
}
