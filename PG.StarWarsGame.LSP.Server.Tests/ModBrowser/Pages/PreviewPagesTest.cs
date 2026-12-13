// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.ModBrowser.Pages;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser.Pages;

/// <summary>
///     The default layout of every preview page (#347): each tile sized to what it holds in the
///     shipped Empire at War and Forces of Corruption data, measured through the server's own
///     previews. A grid row is 80 px, so a tile of h rows shows 96h - 47 px of content, measured in
///     the panel: a row with a second line takes 38 px, a bare name 22 px.
/// </summary>
public sealed class PreviewPagesTest
{
    private static readonly string[] s_pages =
    [
        "gameObject", "planet", "upgrade", "team", "unit", "xml:SFXEvent", "models", "particleSystems", "animations",
        "textures", "audio", "luaScripts", "schemaTypes", "schemaTags", "enums", "behaviours", "story", "battle"
    ];

    // The tiles a page's default shows, as (id, x, y, width, height), in the order the page holds them.
    private static List<(string Id, int X, int Y, int Width, int Height)> Shown(string page)
    {
        return PreviewPages.ById(page)?.DefaultLayout.Tiles.Where(t => t.Shown)
            .Select(t => (t.Id, t.X, t.Y, t.Width, t.Height)).ToList() ?? [];
    }

    private static int Columns(string page)
    {
        return PreviewPages.ById(page)?.DefaultLayout.Columns ?? 0;
    }

    // A default the layout manager itself would refuse could never be saved again once it is arranged.
    [Fact]
    public void EveryDefault_IsALayoutItsPageKeeps()
    {
        Assert.All(s_pages, id =>
        {
            var page = Assert.IsType<PreviewPage>(PreviewPages.ById(id));
            TileLayouts.Validate(page, null, page.DefaultLayout);
        });
    }

    // The page holds its tiles in the order they are read - top to bottom, then left to right - which
    // is the order the keyboard walks them and a narrow tab stacks them in.
    [Fact]
    public void EveryDefault_HoldsItsShownTilesInReadingOrder()
    {
        Assert.All(s_pages, id => Assert.Equal(Shown(id).OrderBy(t => t.Y).ThenBy(t => t.X), Shown(id)));
    }

    // Every game object page offers the same ten tiles. One its default leaves out is in the layout
    // all the same, hidden, one cell wide and two tall until it is placed, in the order Add tile lists
    // them.
    [Fact]
    public void EveryGameObjectPage_OffersTheSameTenTiles_ThoseItsDefaultLeavesOutHidden()
    {
        string[] catalogue =
        [
            "identity", "problems", "encyclopedia", "references", "relations", "hardpoints", "models", "sfxEvents",
            "activeAbilities", "passiveAbilities"
        ];

        Assert.All(new[] { "gameObject", "planet", "upgrade", "team", "unit" }, id =>
        {
            var tiles = PreviewPages.ById(id)?.DefaultLayout.Tiles ?? [];
            var hidden = tiles.Where(t => !t.Shown).ToList();

            Assert.Equal(catalogue.Order(), tiles.Select(t => t.Id).Order());
            Assert.Equal(catalogue.Where(c => hidden.Any(t => t.Id == c)), hidden.Select(t => t.Id));
            Assert.All(hidden, t => Assert.Equal((0, 0, 1, 2), (t.X, t.Y, t.Width, t.Height)));
        });
    }

    // A problem's message is prose of 90 characters at the median and 199 at the 90th percentile; at
    // a third of the width a tile of two rows shows one problem of a unit's typical three.
    [Fact]
    public void OnEveryGameObjectPage_ProblemsIsTwoThirdsOfTheWidth_BesideTheHeader()
    {
        Assert.All(new[] { "gameObject", "planet", "upgrade", "team", "unit" }, id =>
        {
            Assert.Equal(3, Columns(id));
            Assert.Equal([("identity", 0, 0, 1, 2), ("problems", 1, 0, 2, 2)], Shown(id).Take(2));
        });
    }

    // The card keeps the same cells on every page that draws one, whether or not the entry has a card.
    [Fact]
    public void TheEncyclopedia_IsUnderTheHeader_FourRowsTall_OnEveryPageThatDrawsACard()
    {
        Assert.All(new[] { "gameObject", "upgrade", "team", "unit" },
            id => Assert.Contains(("encyclopedia", 0, 2, 1, 4), Shown(id)));
    }

    // A unit's relations hold 17 rows at the median, its SFX events 9, its hardpoints 8 to 10 where it
    // has any, its references 3 to 11: the lists are four and five rows tall, the tiles of one to three
    // rows - its models and its abilities - one and two.
    [Fact]
    public void AUnitsLists_AreFourAndFiveRowsTall_ItsAbilitiesTwo()
    {
        Assert.Equal(
            [
                ("identity", 0, 0, 1, 2), ("problems", 1, 0, 2, 2), ("encyclopedia", 0, 2, 1, 4),
                ("relations", 1, 2, 1, 5), ("references", 2, 2, 1, 5), ("models", 0, 6, 1, 1),
                ("activeAbilities", 0, 7, 1, 2), ("hardpoints", 1, 7, 1, 4), ("sfxEvents", 2, 7, 1, 4),
                ("passiveAbilities", 0, 9, 1, 2)
            ],
            Shown("unit"));
    }

    // A team's relations - its members first of all - hold 8 to 12 rows; it has one ability button for
    // most and three at most, and 2 to 6 references.
    [Fact]
    public void ATeamsRelations_AreFourRowsTall_BesideItsCard()
    {
        Assert.Equal(
            [
                ("identity", 0, 0, 1, 2), ("problems", 1, 0, 2, 2), ("encyclopedia", 0, 2, 1, 4),
                ("relations", 1, 2, 1, 4), ("activeAbilities", 2, 2, 1, 1), ("references", 2, 3, 1, 3)
            ],
            Shown("team"));
    }

    // A planet's references hold 29 to 38 rows, the longest list of any game object page, and its
    // relations 6 to 12. Its encyclopedia card is not drawn yet (#523): the tile is out of scope for
    // every planet, so the default leaves it out until it has something to show.
    [Fact]
    public void APlanetsLists_AreFiveRowsTall_AndItsEncyclopediaIsLeftOut()
    {
        Assert.Equal(
            [
                ("identity", 0, 0, 1, 2), ("problems", 1, 0, 2, 2), ("models", 0, 2, 1, 2),
                ("relations", 1, 2, 1, 5), ("references", 2, 2, 1, 5), ("passiveAbilities", 0, 4, 1, 1)
            ],
            Shown("planet"));
        Assert.Contains(PreviewPages.ById("planet")?.DefaultLayout.Tiles ?? [],
            t => t is { Id: PreviewTiles.Encyclopedia, Shown: false });
    }

    // An upgrade always names 6 to 7 things in three relations, and grants one ability, three at most.
    [Fact]
    public void AnUpgradesRelations_AreFourRowsTall_ItsAbilityOneCell()
    {
        Assert.Equal(
            [
                ("identity", 0, 0, 1, 2), ("problems", 1, 0, 2, 2), ("encyclopedia", 0, 2, 1, 4),
                ("relations", 1, 2, 1, 4), ("passiveAbilities", 2, 2, 1, 1), ("references", 2, 3, 1, 3)
            ],
            Shown("upgrade"));
    }

    // Relations is the one tile every generic game object fills, with 3 to 9 rows.
    [Fact]
    public void AGenericGameObjectsLists_AreFourRowsTall_BesideItsCard()
    {
        Assert.Equal(
            [
                ("identity", 0, 0, 1, 2), ("problems", 1, 0, 2, 2), ("encyclopedia", 0, 2, 1, 4),
                ("relations", 1, 2, 1, 4), ("references", 2, 2, 1, 4)
            ],
            Shown("gameObject"));
    }

    // Where another XML type has problems they are the longest messages of all, 185 to 250
    // characters; its two lists share the page under them.
    [Fact]
    public void AnotherXmlTypesProblems_AreThreeQuartersOfTheWidth_ItsListsHalfThePageEach()
    {
        Assert.Equal(4, Columns("xml:SFXEvent"));
        Assert.Equal(
            [("identity", 0, 0, 1, 2), ("problems", 1, 0, 3, 2), ("relations", 0, 2, 2, 4), ("references", 2, 2, 2, 4)],
            Shown("xml:SFXEvent"));
    }

    // A model's header has seven fact rows under its name, which two rows cut off. 2 of 100 models
    // have a problem, one short line.
    [Fact]
    public void AModelsHeader_IsThreeRowsTall_ItsProblemsOneRowUnderIt()
    {
        Assert.Equal(4, Columns("models"));
        Assert.Equal(
            [
                ("identity", 0, 0, 1, 3), ("textures", 1, 0, 1, 2), ("hierarchy", 2, 0, 2, 6),
                ("particleSystems", 1, 2, 1, 2), ("problems", 0, 3, 1, 1), ("usedBy", 0, 4, 1, 2),
                ("animations", 1, 4, 1, 2)
            ],
            Shown("models"));
    }

    // A particle system names 2 textures, 5 at most, and has 1 to 2 references.
    [Fact]
    public void AParticleSystemsTextures_AreAThirdOfTheWidth_ItsProblemsOneRow()
    {
        Assert.Equal(6, Columns("particleSystems"));
        Assert.Equal(
            [("identity", 0, 0, 2, 2), ("textures", 2, 0, 2, 2), ("usedBy", 4, 0, 2, 3), ("problems", 0, 2, 4, 1)],
            Shown("particleSystems"));
    }

    // An animation is of one model, and 1 in 10 has a problem of one short line.
    [Fact]
    public void AnAnimationsModelAndProblems_AreOneRowEach_BesideItsHeader()
    {
        Assert.Equal(6, Columns("animations"));
        Assert.Equal(
            [
                ("identity", 0, 0, 2, 2), ("model", 2, 0, 4, 1), ("problems", 2, 1, 4, 1), ("playedBy", 0, 2, 3, 4),
                ("playedThroughOverride", 3, 2, 3, 4)
            ],
            Shown("animations"));
    }

    // A sound's header has three fact rows, which one row hid; the waveform reads at two rows too.
    [Fact]
    public void ASoundsHeader_IsTwoRowsTall_ItsWaveformBesideIt()
    {
        Assert.Equal(6, Columns("audio"));
        Assert.Equal(
            [("identity", 0, 0, 2, 2), ("waveform", 2, 0, 4, 2), ("sound", 0, 2, 3, 2), ("usedBy", 3, 2, 3, 2)],
            Shown("audio"));
    }

    // A script's header has five fact rows; it requires one or two scripts, and 1 in 5 is loaded by
    // one or two entries.
    [Fact]
    public void ALuaScriptsHeader_IsThreeRowsTall_HalfThePage()
    {
        Assert.Equal(4, Columns("luaScripts"));
        Assert.Equal([("identity", 0, 0, 2, 3), ("requires", 2, 0, 2, 1), ("loadedBy", 2, 1, 2, 2)],
            Shown("luaScripts"));
    }

    // A type has 6 to 12 tags, GameObjectType 894; a behaviour 40 to 84 game objects. Two rows across
    // the page showed four of them.
    [Fact]
    public void ASchemaTypesTags_AndABehavioursObjects_AreFourRowsDownTheRightHalf()
    {
        Assert.Equal(
            [("identity", 0, 0, 3, 2), ("tags", 3, 0, 3, 4), ("documentation", 0, 2, 3, 2)], Shown("schemaTypes"));
        Assert.Equal(
            [("identity", 0, 0, 3, 2), ("objects", 3, 0, 3, 4), ("documentation", 0, 2, 3, 2)], Shown("behaviours"));
    }

    // Every tile of these pages holds its typical content at the size it had.
    [Fact]
    public void ATexture_ASchemaTag_AndAnEnum_KeepTheirLayout()
    {
        Assert.Equal(
            [("identity", 0, 0, 3, 2), ("picture", 3, 0, 3, 6), ("texture", 0, 2, 3, 2), ("usedBy", 0, 4, 3, 2)],
            Shown("textures"));
        Assert.Equal(
            [("identity", 0, 0, 2, 2), ("documentation", 2, 0, 2, 2), ("values", 4, 0, 2, 2)], Shown("schemaTags"));
        Assert.Equal(
            [
                ("identity", 0, 0, 2, 2), ("documentation", 2, 0, 2, 2), ("values", 4, 0, 2, 4), ("usedBy", 0, 2, 4, 2)
            ],
            Shown("enums"));
    }
}