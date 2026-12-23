// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Server.Startup;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Indexing;
using PG.StarWarsGame.LSP.Testing;

namespace PG.StarWarsGame.LSP.Server.Tests.Indexing;

/// <summary>
///     The model catalog on its own (#315): bones, textures, particle systems and proxies of every
///     workspace model, merged over the baseline's layer by layer, and each layer's snapshot.
/// </summary>
public sealed class ModelCatalogBuilderTest
{
    private static string Root(string sub)
    {
        return Path.Combine(Path.GetPathRoot(Path.GetFullPath("."))!, sub);
    }

    private static ModelCatalogBuilder Build(MockFileSystem fs, IGameIndexService svc,
        IModelBoneCatalogCache? boneCache = null)
    {
        return new ModelCatalogBuilder(new FileHelper(fs), svc, boneCache ?? new NullModelBoneCatalogCache(),
            NullLogger<ModelCatalogBuilder>.Instance);
    }

    private sealed class StubBoneCache : IModelBoneCatalogCache
    {
        public Dictionary<string, IReadOnlyDictionary<string, ModelCatalogEntry>> Stored { get; } = new();
        public List<string> Saved { get; } = [];

        public IReadOnlyDictionary<string, ModelCatalogEntry>? TryLoad(string pgprojPath, string fingerprint)
        {
            return Stored.GetValueOrDefault(pgprojPath);
        }

        public void Save(
            string pgprojPath, string fingerprint, IReadOnlyDictionary<string, ModelCatalogEntry> models)
        {
            Saved.Add(pgprojPath);
        }
    }

    [Fact]
    public void Apply_AppliesBaselineBones()
    {
        var root = Root("ws");
        var fs = new MockFileSystem();
        fs.AddDirectory(root);
        var baseline = BaselineIndex.Empty with
        {
            ModelBones = ImmutableDictionary<string, ImmutableArray<string>>.Empty
                .Add("data/art/models/shipped.alo", ["root", "muzzle_bone"])
        };
        var svc = new FakeGameIndexService(GameIndex.Empty with { Baseline = baseline });
        var builder = Build(fs, svc);

        builder.Apply(WorkspaceConfiguration.Empty with { AssetRoots = [root] });

        Assert.Equal(["root", "muzzle_bone"], svc.Current.ModelBones["data/art/models/shipped.alo"].ToArray());
    }

    // Models and particle systems share the extension (#270): the scan that reads every .alo records
    // which are particle systems, merged over the baseline's - a mod's model replaces a shipped
    // particle system of the same name, as every other model catalog entry does.
    [Fact]
    public void Apply_PublishesTheParticleSystems_TheModsOverTheBaselines()
    {
        var root = Root("ws");
        var models = Path.Combine(root, "Data", "Art", "Models");
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [Path.Combine(models, "P_Smoke.alo")] = new([0x00, 0x09, 0x00, 0x00]),
            [Path.Combine(models, "My_Frigate.alo")] = new([0x00, 0x02, 0x00, 0x00])
        });
        var baseline = BaselineIndex.Empty with
        {
            ParticleSystems = ImmutableHashSet.Create(StringComparer.OrdinalIgnoreCase, "p_shipped.alo",
                "my_frigate.alo")
        };
        var svc = new FakeGameIndexService(GameIndex.Empty with { Baseline = baseline });
        var builder = Build(fs, svc);

        builder.Apply(WorkspaceConfiguration.Empty with
        {
            AssetRoots = [Path.Combine(root, "Data", "Art")]
        });

        Assert.Equal(["p_shipped.alo", "p_smoke.alo"], svc.Current.ParticleSystems.Order());
    }

    /// <summary>
    ///     A workspace that resolved no projects - a heuristic scan - still has to produce a
    ///     catalog. It cannot be cached (there is no .pgproj to keep a snapshot beside), so the
    ///     flattened asset roots stand in for a layer, and the behaviour must be what it was
    ///     before snapshots existed.
    /// </summary>
    [Fact]
    public void Apply_NoLayers_StillAppliesFromTheFlattenedRoots()
    {
        var root = Root("ws");
        var fs = new MockFileSystem();
        fs.AddDirectory(root);
        var baseline = BaselineIndex.Empty with
        {
            ModelBones = ImmutableDictionary<string, ImmutableArray<string>>.Empty
                .Add("shipped.alo", ["root"])
        };
        var svc = new FakeGameIndexService(GameIndex.Empty with { Baseline = baseline });
        var builder = Build(fs, svc);

        builder.Apply(WorkspaceConfiguration.Empty with { AssetRoots = [root], Layers = [] });

        Assert.True(svc.Current.ModelBones.ContainsKey("shipped.alo"));
    }

    // A model's proxies name the particle systems it carries (#270): the scan that reads every .alo
    // records them, merged over the baseline's like the rest of the model catalog, so a particle
    // system can list the models that carry it.
    [Fact]
    public void Apply_PublishesTheModelsProxies_TheModsOverTheBaselines()
    {
        var fs = new MockFileSystem();
        fs.AddDirectory(Root("mod/art"));
        var baseline = BaselineIndex.Empty with
        {
            ModelProxies = ImmutableDictionary<string, ImmutableArray<string>>.Empty
                .WithComparers(StringComparer.OrdinalIgnoreCase)
                .Add("shipped.alo", ["P_Shipped"]).Add("my_frigate.alo", ["P_Old_Engine"])
        };
        var svc = new FakeGameIndexService(GameIndex.Empty with { Baseline = baseline });
        var cache = new StubBoneCache
        {
            Stored =
            {
                [Root("mod/mod.pgproj")] = new Dictionary<string, ModelCatalogEntry>
                {
                    ["my_frigate.alo"] = new(["root"], []) { Proxies = ["P_Engine_ALT2"] }
                }
            }
        };
        var builder = Build(fs, svc, cache);

        builder.Apply(WorkspaceConfiguration.Empty with
        {
            AssetRoots = [Root("mod/art")],
            Layers = [new ProjectLayer(0, "mod", [], [], [], [Root("mod/art")], null, Root("mod/mod.pgproj"))]
        });

        Assert.Equal(["P_Engine_ALT2"], svc.Current.ModelProxies["my_frigate.alo"].ToArray());
        Assert.Equal(["P_Shipped"], svc.Current.ModelProxies["shipped.alo"].ToArray());
    }

    // A model's parts with their file flags (#449), merged over the baseline's like the rest of the
    // catalog. A mod's model whose parts could not be read REPLACES the shipped entry with nothing:
    // the shipped file's parts would describe a model the game no longer loads.
    [Fact]
    public void Apply_PublishesTheModelsParts_TheModsOverTheBaselines()
    {
        var fs = new MockFileSystem();
        fs.AddDirectory(Root("mod/art"));
        var baseline = BaselineIndex.Empty with
        {
            ModelParts = ImmutableDictionary<string, ImmutableArray<ModelPart>>.Empty
                .WithComparers(StringComparer.OrdinalIgnoreCase)
                .Add("shipped.alo", [new ModelPart("Shipped_Hull", false, true, true)])
                .Add("my_frigate.alo", [new ModelPart("Old_Hull", false, true, true)])
                .Add("my_corvette.alo", [new ModelPart("Old_Hull", false, true, true)])
        };
        var svc = new FakeGameIndexService(GameIndex.Empty with { Baseline = baseline });
        var cache = new StubBoneCache
        {
            Stored =
            {
                [Root("mod/mod.pgproj")] = new Dictionary<string, ModelCatalogEntry>
                {
                    ["my_frigate.alo"] = new(["root"], []) { Parts = [new ModelPart("Hull", false, false, true)] },
                    ["my_corvette.alo"] = new(["root"], [])
                }
            }
        };
        var builder = Build(fs, svc, cache);

        builder.Apply(WorkspaceConfiguration.Empty with
        {
            AssetRoots = [Root("mod/art")],
            Layers = [new ProjectLayer(0, "mod", [], [], [], [Root("mod/art")], null, Root("mod/mod.pgproj"))]
        });

        Assert.Equal([new ModelPart("Hull", false, false, true)], svc.Current.ModelParts["my_frigate.alo"].ToArray());
        Assert.Equal([new ModelPart("Shipped_Hull", false, true, true)],
            svc.Current.ModelParts["shipped.alo"].ToArray());
        Assert.False(svc.Current.ModelParts.ContainsKey("my_corvette.alo"));
    }

    /// <summary>
    ///     The reason the snapshot is per LAYER: a layer whose models are unchanged must be served
    ///     from its own snapshot, and must NOT be re-extracted because a sibling layer changed.
    /// </summary>
    [Fact]
    public void Apply_ReusesASnapshotPerLayer()
    {
        var fs = new MockFileSystem();
        fs.AddDirectory(Root("dep/art"));
        fs.AddDirectory(Root("leaf/art"));
        var svc = new FakeGameIndexService(GameIndex.Empty);
        // Only the dependency has a snapshot; the leaf must still be extracted and then saved.
        var cache = new StubBoneCache
        {
            Stored =
            {
                [Root("dep/dep.pgproj")] = new Dictionary<string, ModelCatalogEntry>
                {
                    ["dep_model.alo"] = new(["dep_bone"], ["dep_texture.tga"])
                }
            }
        };
        var builder = Build(fs, svc, cache);

        builder.Apply(WorkspaceConfiguration.Empty with
        {
            AssetRoots = [Root("dep/art"), Root("leaf/art")],
            Layers =
            [
                new ProjectLayer(0, "dep", [], [], [], [Root("dep/art")], null, Root("dep/dep.pgproj")),
                new ProjectLayer(1, "leaf", [], [], [], [Root("leaf/art")], null, Root("leaf/leaf.pgproj"))
            ]
        });

        Assert.Equal(["dep_bone"], svc.Current.ModelBones["dep_model.alo"].ToArray());
        // The dependency was reused, so it was never re-saved; the leaf missed and was.
        Assert.DoesNotContain(Root("dep/dep.pgproj"), cache.Saved);
        Assert.Contains(Root("leaf/leaf.pgproj"), cache.Saved);
        Assert.Equal(new BoneCatalogStats(1, 2), builder.LastBoneCatalog);
    }

    // ── refresh after a change on disk ───────────────────────────────────────

    private static readonly byte[] AModel = [0x00, 0x02, 0x00, 0x00];
    private static readonly byte[] AParticleSystem = [0x00, 0x09, 0x00, 0x00];

    private static string ModelsFolder => Path.Combine(Root("ws"), "Data", "Art", "Models");

    /// <summary>One configuration for a test's full pass and its refreshes: another one would need a new pass.</summary>
    private static readonly WorkspaceConfiguration Workspace = WorkspaceConfiguration.Empty with
    {
        AssetRoots = [Path.Combine(Root("ws"), "Data", "Art")]
    };

    /// <summary>
    ///     A model written over on disk is read again, and only the files named are: the catalog changed for
    ///     the frigate, while the corvette, changed on disk too, waits for its own notification.
    /// </summary>
    [Fact]
    public void Refresh_ReadsTheChangedModelsAgain_AndOnlyThose()
    {
        var frigate = Path.Combine(ModelsFolder, "My_Frigate.alo");
        var corvette = Path.Combine(ModelsFolder, "My_Corvette.alo");
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [frigate] = new(AModel),
            [corvette] = new(AModel)
        });
        var svc = new FakeGameIndexService();
        var builder = Build(fs, svc);
        builder.Apply(Workspace);

        fs.File.WriteAllBytes(frigate, AParticleSystem);
        fs.File.WriteAllBytes(corvette, AParticleSystem);
        builder.Refresh([frigate], Workspace);

        Assert.Equal(["my_frigate.alo"], svc.Current.ParticleSystems.Order());
    }

    /// <summary>A deleted model gives way to what the full pass would find: here the baseline's entry.</summary>
    [Fact]
    public void Refresh_ADeletedModel_GivesWayToTheBaselines()
    {
        var frigate = Path.Combine(ModelsFolder, "My_Frigate.alo");
        var fs = new MockFileSystem(new Dictionary<string, MockFileData> { [frigate] = new(AModel) });
        var svc = new FakeGameIndexService(GameIndex.Empty with
        {
            Baseline = BaselineIndex.Empty with
            {
                ParticleSystems = ImmutableHashSet.Create(StringComparer.OrdinalIgnoreCase, "my_frigate.alo")
            }
        });
        var builder = Build(fs, svc);
        builder.Apply(Workspace);
        Assert.Empty(svc.Current.ParticleSystems);

        fs.File.Delete(frigate);
        builder.Refresh([frigate], Workspace);

        Assert.Equal(["my_frigate.alo"], svc.Current.ParticleSystems);
    }

    /// <summary>A model that is still being written - empty for now - keeps the entry it had.</summary>
    [Fact]
    public void Refresh_AModelStillBeingWritten_KeepsItsEntry()
    {
        var smoke = Path.Combine(ModelsFolder, "P_Smoke.alo");
        var fs = new MockFileSystem(new Dictionary<string, MockFileData> { [smoke] = new(AParticleSystem) });
        var svc = new FakeGameIndexService();
        var builder = Build(fs, svc);
        builder.Apply(Workspace);

        fs.File.WriteAllBytes(smoke, []);
        builder.Refresh([smoke], Workspace);

        Assert.Equal(["p_smoke.alo"], svc.Current.ParticleSystems);
    }

    /// <summary>A model created since is added; a file that is no model is left out.</summary>
    [Fact]
    public void Refresh_ACreatedModel_IsAdded()
    {
        var fs = new MockFileSystem();
        fs.AddDirectory(ModelsFolder);
        var svc = new FakeGameIndexService();
        var builder = Build(fs, svc);
        builder.Apply(Workspace);

        var smoke = Path.Combine(ModelsFolder, "P_Smoke.alo");
        fs.File.WriteAllBytes(smoke, AParticleSystem);
        builder.Refresh([smoke, Path.Combine(ModelsFolder, "Notes.txt")], Workspace);

        Assert.Equal(["p_smoke.alo"], svc.Current.ParticleSystems);
    }
}