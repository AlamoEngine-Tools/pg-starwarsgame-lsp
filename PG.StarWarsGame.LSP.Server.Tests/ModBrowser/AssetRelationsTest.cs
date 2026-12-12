// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     What an asset, a script or an enum opens into (#270). Which objects use an asset needs every
///     object's tags, so it is counted only once asked for and then kept for the index.
/// </summary>
public sealed class AssetRelationsTest
{
    private const string Units = "file:///c:/work/mod/data/xml/units.xml";
    private const string TieScript = "file:///c:/work/mod/data/scripts/gameobject/tiescript.lua";
    private const string PgBase = "file:///c:/work/mod/data/scripts/library/pgbase.lua";

    private static readonly EnumDefinition s_animationType = new() { Name = "AnimationType", Values = [] };

    private static readonly Dictionary<string, XmlTagDefinition> s_tags = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Space_Model_Name"] = Tag("Space_Model_Name", ReferenceKind.ModelFile),
        ["Icon_Name"] = Tag("Icon_Name", ReferenceKind.TextureFile),
        ["Lua_Script"] = Tag("Lua_Script", ReferenceKind.WorkspaceFile),
        ["Samples"] = Tag("Samples", ReferenceKind.AudioFile),
        ["Idle_Animation"] = Tag("Idle_Animation", ReferenceKind.Enum) with { Enum = s_animationType }
    };

    private static FakeSchemaProvider Schema()
    {
        var builder = new SchemaProviderBuilder();
        foreach (var tag in s_tags.Values)
            builder.WithTag(tag);
        return builder.Build();
    }

    private static XmlTagDefinition Tag(string name, ReferenceKind kind)
    {
        return new XmlTagDefinition { Tag = name, ValueType = XmlValueType.NameReference, ReferenceKind = kind };
    }

    private sealed class Tags : IVariantTagSource
    {
        public int Asked { get; private set; }

        public IReadOnlyList<VariantTag>? TryGetTags(string objectId)
        {
            Asked++;
            return objectId switch
            {
                "Tie_Fighter" =>
                [
                    new VariantTag("Space_Model_Name", "EV_TIE.alo", "", 0),
                    new VariantTag("Icon_Name", "I_Tie.tga", "", 1),
                    new VariantTag("Lua_Script", "TieScript", "", 2)
                ],
                // Samples are game-relative paths, one per line, as a mod's SFXEvents write them.
                "Unit_Speed_Tie" =>
                [
                    new VariantTag("Samples",
                        "Data\\Audio\\Units\\Tie_Speed1_ENG.wav\n            Data\\Audio\\Units\\Tie_Speed2_ENG.wav",
                        "", 0)
                ],
                _ => null
            };
        }
    }

    private readonly Tags _tags = new();

    private static GameIndex Index()
    {
        var tie = new GameSymbol("Tie_Fighter", GameSymbolKind.XmlObject, "GameObjectType", new FileOrigin(Units, 2, 4),
            null);
        var speed = new GameSymbol("Unit_Speed_Tie", GameSymbolKind.XmlObject, "SFXEvent", new FileOrigin(Units, 30, 4),
            null);
        var loads = new GameReference(WorkspaceFileKey.Create(WorkspaceFileKey.LuaScriptType, "TieScript"),
            GameSymbolKind.WorkspaceFile, WorkspaceFileKey.LuaScriptType, Units, 5, 8, 9);
        var index = GameIndex.Empty with
        {
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(Units, new DocumentIndex(Units, 1, [tie, speed], [loads], LayerRank: 0, LayerName: "Mod"))
                .Add(TieScript, new DocumentIndex(TieScript, 1, [], [], ["PGBase"], LayerRank: 0, LayerName: "Mod"))
                .Add(PgBase, new DocumentIndex(PgBase, 1, [], [], LayerRank: 0, LayerName: "Mod")),
            WorkspaceDefinitions =
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("Tie_Fighter", [tie])
                .Add("Unit_Speed_Tie", [speed]),
            WorkspaceReferences = ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty
                .Add(loads.TargetId, [loads]),
            AssetFiles = MergedAssetFileIndex.Merge(
            [
                "data/art/models/ev_tie.alo", "data/art/models/ev_tie_idle.ala", "data/art/models/ev_tie_die.ala",
                "data/art/models/p_smoke.alo", "data/art/textures/tie.tga", "data/art/textures/smoke.tga",
                "data/art/textures/i_tie.tga", "data/art/textures/glow.dds", "data/art/models/stray_walk.ala",
                "data/audio/units/tie_speed1_eng.wav",
                // #420: an effect naming a PNG, a .dds of which only the .tga ships, and a two-dot name.
                "data/art/models/p_fire.alo", "data/art/textures/fire.png", "data/art/textures/ember.tga",
                "data/art/textures/spark.dds",
                // An icon only the game's mega texture packs: a bare name, no file of its own.
                MegaTextureIcon
            ], ["data/art/models/ev_tie.alo", "data/art/models/ev_tie_idle.ala"]),
            ParticleSystems = ImmutableHashSet.Create(StringComparer.OrdinalIgnoreCase, "p_smoke.alo", "p_fire.alo"),
            ModelTextures = ImmutableDictionary<string, ImmutableArray<string>>.Empty
                .WithComparers(StringComparer.OrdinalIgnoreCase)
                // The effect names its glow as a .tga that only ships as a .dds.
                .Add("ev_tie.alo", ["Tie.tga"]).Add("p_smoke.alo", ["Smoke.tga", "Glow.tga"])
                .Add("p_fire.alo", ["Fire.png", "Ember.dds", "Spark.hd.tga"]),
            ModelProxies = ImmutableDictionary<string, ImmutableArray<string>>.Empty
                .WithComparers(StringComparer.OrdinalIgnoreCase)
                .Add("ev_tie.alo", ["P_Smoke_ALT2", "P_Missing_LOD0"])
        };
        return index;
    }

    private SymbolRelations Relations()
    {
        var index = Index();
        // The model carries two effects; one names a particle system no layer ships.
        // The mod's model and its script are files on disk; its idle clip is listed but not found, and
        // everything else ships packed with the game.
        return new SymbolRelations(index, Schema(), _tags,
            SymbolCatalog.Build(index, new ListedAssets(index).Names, [], [s_animationType],
                new SchemaProviderBuilder().Build()),
            new ListedAssets(index).Names,
            path => path.EndsWith("ev_tie.alo", StringComparison.OrdinalIgnoreCase)
                ? ["P_Smoke_ALT2", "P_Missing_LOD0"]
                : [],
            fileOf: id => id switch
            {
                "data/art/models/ev_tie.alo" => TieModelFile,
                TieScript => TieScriptFile,
                _ => null
            },
            inMegaTexture: id => id == MegaTextureIcon);
    }

    private const string MegaTextureIcon = "i_button_tie.tga";
    private const string TieModelFile = @"C:\work\mod\Data\Art\Models\EV_Tie.alo";
    private const string TieScriptFile = @"C:\work\mod\Data\Scripts\GameObject\TieScript.lua";

    /// <summary>The same index behind the outlines, where an entry is asked for with its path (#497).</summary>
    private ModBrowserOutlines Outlines()
    {
        return new ModBrowserOutlines(
        [
            new IndexOutlineSource(new FakeGameIndexService(Index()), Schema(), _tags,
                new FakeAssets { Listing = Index().AssetFiles },
                new FileHelper(new MockFileSystem()), [], [])
        ], DossierFilter.None);
    }

    /// <summary>
    ///     What an asset or a script owns is a page of its dossier (#497): a model's clips, and the
    ///     model a clip is of. What leads to other entries is a reference - what a model names, what
    ///     uses it, what loads a script and what a script requires.
    /// </summary>
    [Fact]
    public void AnEntrysOwnLists_ArePages_AndWhatLeadsElsewhereAReference()
    {
        var relations = Relations();

        Assert.Equal(
        [
            ("animations", SymbolRoles.Page), ("particleSystems", SymbolRoles.Reference),
            ("textures", SymbolRoles.Reference), ("usedBy", SymbolRoles.Reference)
        ], relations.Node("models", "ev_tie.alo").Relations.Select(r => (r.Relation, r.Role)));
        Assert.Equal(
            [
                ("model", SymbolRoles.Page), ("playedBy", SymbolRoles.Reference),
                ("playedThroughOverride", SymbolRoles.Reference)
            ],
            relations.Node("animations", "ev_tie_die.ala").Relations.Select(r => (r.Relation, r.Role)));
        Assert.Equal([("loadedBy", SymbolRoles.Reference), ("requires", SymbolRoles.Reference)],
            relations.Node("luaScripts", "tiescript.lua").Relations.Select(r => (r.Relation, r.Role)));
    }

    /// <summary>
    ///     The tree is recursive: an animation reached from its model lists that model, as it does at
    ///     the root of a dossier of its own. No page is left out because its kind is on the path.
    /// </summary>
    [Fact]
    public void AnAnimationBeneathItsModel_ListsItsModel()
    {
        var outlines = Outlines();
        SymbolStep[] beneathItsModel = [new("models", "ev_tie.alo")];

        var atTheRoot = outlines.Node("animations", "ev_tie_die.ala");
        var beneath = outlines.Node("animations", "ev_tie_die.ala", beneathItsModel);
        var model = outlines.Page(new GetSymbolPageParams("animations")
            { Parent = new SymbolParent("animations", "ev_tie_die.ala", "model"), Path = beneathItsModel });

        Assert.Equal(["model", "playedBy", "playedThroughOverride"], atTheRoot.Relations.Select(r => r.Relation));
        Assert.Equal(["model", "playedBy", "playedThroughOverride"], beneath.Relations.Select(r => r.Relation));
        Assert.Equal(["ev_tie.alo"], model.Rows.Select(r => r.Name));
    }

    /// <summary>The other way round: a model reached from one of its animations lists its animations again.</summary>
    [Fact]
    public void AModelBeneathOneOfItsAnimations_ListsItsAnimations_AndItsReferences()
    {
        var outlines = Outlines();
        SymbolStep[] beneathAnAnimation = [new("animations", "ev_tie_die.ala")];

        var node = outlines.Node("models", "ev_tie.alo", beneathAnAnimation);
        var animations = outlines.Page(new GetSymbolPageParams("models")
            { Parent = new SymbolParent("models", "ev_tie.alo", "animations"), Path = beneathAnAnimation });

        Assert.Equal(["animations", "particleSystems", "textures", "usedBy"], node.Relations.Select(r => r.Relation));
        Assert.Contains(animations.Rows, r => r.Name == "ev_tie_die.ala");
    }

    /// <summary>A page asked for at the root of its dossier lists what the relation always did.</summary>
    [Fact]
    public void AModelsClips_AreListedAsItsPage()
    {
        var clips = Outlines().Page(new GetSymbolPageParams("models")
            { Parent = new SymbolParent("models", "ev_tie.alo", "animations") });

        Assert.Equal(Names(Relations().Rows("models", "ev_tie.alo", "animations")), clips.Rows.Select(r => r.Name));
        Assert.Equal(2, clips.Total);
    }

    /// <summary>
    ///     Each relation names the list its rows are rows of, so they show the columns that list shows
    ///     at the top: a model's animations the Animations list's, an object's hardpoints the HardPoint
    ///     list's. What uses an entry, what names it and what it replaces are of several kinds.
    /// </summary>
    [Fact]
    public void EveryRelation_NamesTheListItsRowsAreOf()
    {
        var relations = Relations();

        Assert.Equal(
        [
            ("animations", "animations"), ("particleSystems", "particleSystems"), ("textures", "textures"),
            ("usedBy", null)
        ], relations.Node("models", "ev_tie.alo").Relations.Select(r => (r.Relation, r.Lists)));
        Assert.Equal(
            [
                ("model", "models"), ("playedBy", "xml:GameObjectType"),
                ("playedThroughOverride", "xml:GameObjectType")
            ],
            relations.Node("animations", "ev_tie_die.ala").Relations.Select(r => (r.Relation, r.Lists)));
        Assert.Equal([("loadedBy", null), ("requires", "luaScripts")],
            relations.Node("luaScripts", "tiescript.lua").Relations.Select(r => (r.Relation, r.Lists)));
        Assert.Equal([("values", "enumValues"), ("usedBy", "schemaTags")],
            relations.Node("enums", "AnimationType").Relations.Select(r => (r.Relation, r.Lists)));
        Assert.Equal(
        [
            ("models", "models"), ("particleSystems", "particleSystems"), ("particles", "xml:Particle"),
            ("sfxEvents", "xml:SFXEvent"), ("speechEvents", "xml:SpeechEvent"), ("hardpoints", "xml:HardPoint"),
            ("otherReferences", null), ("textures", "textures"), ("luaScript", "luaScripts"),
            ("referencedBy", null), ("overrides", null)
        ], relations.Node("xml:GameObjectType", "Tie_Fighter").Relations.Select(r => (r.Relation, r.Lists)));
        Assert.Equal(("samples", "audio"),
            relations.Node("xml:SFXEvent", "Unit_Speed_Tie").Relations.Select(r => (r.Relation, r.Lists)).First());
    }

    private static Dictionary<string, SymbolRelation> RelationsOf(SymbolRelations relations, string page, string id)
    {
        return relations.Node(page, id).Relations.ToDictionary(r => r.Relation);
    }

    private static IEnumerable<string> Names(IReadOnlyList<SymbolRow>? rows)
    {
        return rows!.Select(r => r.Name);
    }

    private List<(string Action, string? Reason)> ActionsOf(string page, string id)
    {
        return [.. Relations().Node(page, id).Actions.Select(a => (a.Action, a.Reason))];
    }

    [Fact]
    public void AModel_OpensInThePreview_AndHasNoTextToGoTo()
    {
        Assert.Equal([("definition", "binary"), ("previewModel", null), ("reveal", null)],
            ActionsOf("models", "ev_tie.alo"));
        Assert.Equal([("definition", "binary"), ("previewModel", null), ("reveal", "packed")],
            ActionsOf("particleSystems", "p_smoke.alo"));
        Assert.DoesNotContain(Relations().Node("models", "ev_tie.alo").Actions, a => a.Default);
    }

    // A texture's first action is its viewer, and the one the page and the menu put first.
    [Fact]
    public void ATexture_OpensInTheViewer_ByDefault()
    {
        Assert.Equal([("viewTexture", null), ("definition", "binary"), ("reveal", "packed")],
            ActionsOf("textures", "tie.tga"));
        Assert.Equal(["viewTexture"],
            Relations().Node("textures", "tie.tga").Actions.Where(a => a.Default).Select(a => a.Action));
    }

    // A sound is listened to: its player is what opening one is for, so it comes first (#499).
    [Fact]
    public void ASound_OpensInThePlayer_ByDefault()
    {
        Assert.Equal([("playSound", null), ("definition", "binary"), ("reveal", "packed")],
            ActionsOf("audio", "tie_speed1_eng.wav"));
        Assert.Equal(["playSound"],
            Relations().Node("audio", "tie_speed1_eng.wav").Actions.Where(a => a.Default).Select(a => a.Action));
    }

    // An animation is worth seeing only on its model: it opens the model preview with itself selected,
    // where a model pairs with it by name.
    [Fact]
    public void AnAnimation_PreviewsOnItsModel_WhereOnePairsWithIt()
    {
        Assert.Equal([("definition", "binary"), ("previewClip", null), ("reveal", "packed")],
            ActionsOf("animations", "ev_tie_die.ala"));
        Assert.Contains(("previewClip", "unpaired"), ActionsOf("animations", "stray_walk.ala"));
    }

    // Every file can be shown in the file manager where there is one on disk; one that only ships
    // inside the game's archives, or that is listed but not found, says which.
    [Fact]
    public void AFile_IsRevealedWhereItIsOnDisk()
    {
        var relations = Relations();

        Assert.Equal(TieModelFile, relations.Node("models", "ev_tie.alo").File);
        Assert.Equal(TieScriptFile, relations.Node("luaScripts", "tiescript.lua").File);
        Assert.Null(relations.Node("textures", "tie.tga").File);
        Assert.Contains(("reveal", null), ActionsOf("luaScripts", "tiescript.lua"));
        Assert.Contains(("reveal", "notFound"), ActionsOf("animations", "ev_tie_idle.ala"));
        Assert.DoesNotContain(ActionsOf("enums", "AnimationType"), a => a.Action == "reveal");
    }

    // An icon a mega texture packs is an entry of the .mtd, not a file: it says so, whoever ships it.
    [Fact]
    public void AnIconAMegaTexturePacks_SaysSo_RatherThanRevealing()
    {
        Assert.Null(Relations().Node("textures", MegaTextureIcon).File);
        Assert.Contains(("reveal", "megaTexture"), ActionsOf("textures", MegaTextureIcon));
    }

    // An entry opens into its preview; one whose preview would be its header alone has none, and
    // says so rather than opening an empty tab. An animation opens too, since who plays it is known (#293).
    [Fact]
    public void AnEntry_OpensOnlyWhereItsTypeHasAPreview()
    {
        var relations = Relations();

        Assert.Equal(new SymbolAction("open", null), relations.Node("models", "ev_tie.alo").Open);
        Assert.Equal(new SymbolAction("open", null), relations.Node("luaScripts", "tiescript.lua").Open);
        Assert.Equal(new SymbolAction("open", null), relations.Node("textures", "tie.tga").Open);
        Assert.Equal(new SymbolAction("open", null), relations.Node("animations", "ev_tie_die.ala").Open);
        Assert.Equal(new SymbolAction("open", null), relations.Node("enums", "AnimationType").Open);
        Assert.Equal(new SymbolAction("open", null), relations.Node("xml:GameObjectType", "Tie_Fighter").Open);
    }

    [Fact]
    public void ALuaScript_GoesToItsFile()
    {
        var node = Relations().Node("luaScripts", "tiescript.lua");

        Assert.Equal(new SymbolLocation(TieScript, 0), node.Location);
        Assert.Equal([("definition", null), ("reveal", null)], node.Actions.Select(a => (a.Action, a.Reason)));
    }

    [Fact]
    public void AnEnum_IsTheSchemas_NotAFileToGoTo()
    {
        Assert.Equal([("definition", "schema")], ActionsOf("enums", "AnimationType"));
    }

    [Fact]
    public void AModel_OpensIntoItsAnimationsAndTextures_ItsUsersUncountedUntilAskedFor()
    {
        var relations = Relations();

        var node = RelationsOf(relations, "models", "ev_tie.alo");

        Assert.Equal(["animations", "particleSystems", "textures", "usedBy"], node.Keys);
        Assert.Equal(2, node["animations"].Count);
        Assert.Equal(2, node["particleSystems"].Count);
        Assert.Equal(1, node["textures"].Count);
        Assert.Null(node["usedBy"].Count);
        Assert.Equal(0, _tags.Asked);
        Assert.Equal(["ev_tie_die.ala", "ev_tie_idle.ala"],
            Names(relations.Rows("models", "ev_tie.alo", "animations")));
        Assert.Equal(["tie.tga"], Names(relations.Rows("models", "ev_tie.alo", "textures")));
        Assert.Equal(["Tie_Fighter"], Names(relations.Rows("models", "ev_tie.alo", "usedBy")));
    }

    // A proxy names its particle system with the level tags the engine strips before loading it.
    [Fact]
    public void AModel_OpensIntoTheParticleSystemsItsProxiesName()
    {
        var rows = Relations().Rows("models", "ev_tie.alo", "particleSystems")!;

        Assert.Equal([("p_missing.alo", "missing"), ("p_smoke.alo", "game")], rows.Select(r => (r.Name, r.Origin))
            .OrderBy(r => r.Name, StringComparer.Ordinal));
    }

    [Fact]
    public void AParticleSystem_OpensIntoItsTextures_ATgaNameMeaningTheDdsShipped()
    {
        Assert.Equal(["smoke.tga", "glow.dds"], Names(Relations().Rows("particleSystems", "p_smoke.alo", "textures")));
    }

    // The models carrying a particle system are the ones whose proxies name it, level tags stripped.
    [Fact]
    public void AParticleSystem_IsUsedByTheModelsWhoseProxiesNameIt()
    {
        Assert.Equal(["ev_tie.alo"], Names(Relations().Rows("particleSystems", "p_smoke.alo", "usedBy")));
    }

    [Fact]
    public void AnAnimation_OpensIntoItsModel()
    {
        Assert.Equal(["ev_tie.alo"], Names(Relations().Rows("animations", "ev_tie_die.ala", "model")));
    }

    [Fact]
    public void ATexture_IsUsedByTheModelsAndObjectsNamingIt()
    {
        var relations = Relations();

        Assert.Equal(["ev_tie.alo"], Names(relations.Rows("textures", "tie.tga", "usedBy")));
        Assert.Equal(["Tie_Fighter"], Names(relations.Rows("textures", "i_tie.tga", "usedBy")));
        // Named as a .tga by the effect, shipped as a .dds: the game takes them for one texture.
        Assert.Equal(["p_smoke.alo"], Names(relations.Rows("textures", "glow.dds", "usedBy")));
    }

    // #420: the game's lookup - the name as written, then its first-dot stem as a .dds, nothing else.
    [Fact]
    public void AParticleSystem_OpensIntoItsTextures_AsTheGameLooksThemUp()
    {
        var rows = Relations().Rows("particleSystems", "p_fire.alo", "textures")!;

        Assert.Equal(["fire.png", "Ember.dds", "spark.dds"], Names(rows));
        // A .dds name is not satisfied by the .tga of its stem: the game never opens it.
        Assert.Equal("missing", rows[1].Origin);
    }

    [Fact]
    public void ATexture_IsUsedOnlyByTheModelsTheGameOpensItFor()
    {
        var relations = Relations();

        Assert.Equal(["p_fire.alo"], Names(relations.Rows("textures", "fire.png", "usedBy")));
        Assert.Equal(["p_fire.alo"], Names(relations.Rows("textures", "spark.dds", "usedBy")));
        Assert.Empty(Names(relations.Rows("textures", "ember.tga", "usedBy")));
    }

    [Fact]
    public void ALuaScript_IsLoadedByTheObjectsNamingIt_AndRequiresItsLibraries()
    {
        var relations = Relations();

        Assert.Equal(["Tie_Fighter"], Names(relations.Rows("luaScripts", "tiescript.lua", "loadedBy")));
        Assert.Equal(["pgbase.lua"], Names(relations.Rows("luaScripts", "tiescript.lua", "requires")));
    }

    [Fact]
    public void AnEnum_IsUsedByTheTagsTypedWithIt()
    {
        Assert.Equal(["Idle_Animation"], Names(Relations().Rows("enums", "AnimationType", "usedBy")));
    }

    // An SFXEvent names its samples by their game-relative path and the audio page lists them by
    // file name, as the textures page does; the two have to meet in both directions (#380).
    [Fact]
    public void ASample_IsUsedByTheSfxEventsNamingItByPath()
    {
        var relations = Relations();

        Assert.Equal(["Unit_Speed_Tie"], Names(relations.Rows("audio", "tie_speed1_eng.wav", "usedBy")));
        var samples = relations.Rows("xml:SFXEvent", "Unit_Speed_Tie", "samples")!;
        Assert.Equal(2, samples.Count);
        Assert.Equal("tie_speed1_eng.wav", samples[0].Name);
        Assert.NotEqual("missing", samples[0].Origin);
        Assert.Equal("missing", samples[1].Origin);
    }
}