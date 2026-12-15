// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Assets.Projection;
using PG.StarWarsGame.LSP.Assets.Models;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Startup;

namespace PG.StarWarsGame.LSP.Server.Indexing;

/// <summary>
///     The model catalog: the bones, textures, particle-system flag, proxies and parts of every
///     workspace model, merged over the baseline's layer by layer and published on the game index.
/// </summary>
public sealed class ModelCatalogBuilder
{
    private readonly IModelBoneCatalogCache _boneCache;
    private readonly IFileHelper _fileHelper;
    private readonly IGameIndexService _indexService;
    private readonly ILogger<ModelCatalogBuilder> _logger;

    // Each layer's models as the last full pass found them, dependencies first, so a refresh changes one
    // model and merges again without reading the others. Null before the first pass.
    private List<(ProjectLayer Layer, Dictionary<string, ModelCatalogEntry> Models)>? _layers;

    // The configuration the layers were read with; another one needs a full pass.
    private WorkspaceConfiguration? _config;

    public ModelCatalogBuilder(IFileHelper fileHelper, IGameIndexService indexService, IModelBoneCatalogCache boneCache,
        ILogger<ModelCatalogBuilder> logger)
    {
        _fileHelper = fileHelper;
        _indexService = indexService;
        _boneCache = boneCache;
        _logger = logger;
    }

    /// <summary>How the last build used its snapshots. Null before the first build.</summary>
    public BoneCatalogStats? LastBoneCatalog { get; private set; }

    /// <summary>
    ///     Extracts bone names from loose workspace .alo models, unions them with the baseline bone
    ///     catalog (workspace models override shipped ones of the same filename), and publishes the
    ///     merged map on the GameIndex for boneName completion.
    /// </summary>
    public void Apply(WorkspaceConfiguration config)
    {
        // Rank ASCENDING - dependencies first, root project last - so a leaf's own model of the
        // same filename overwrites the dependency's, matching every other layered lookup. The old
        // flat config.AssetRoots union was already deps-first; this preserves that order while
        // making each layer separately cacheable.
        var layers = new List<(ProjectLayer Layer, Dictionary<string, ModelCatalogEntry> Models)>();
        var reusedLayers = 0;
        foreach (var layer in LayersForBones(config))
        {
            var (models, reused) = ModelsForLayer(layer);
            if (reused) reusedLayers++;
            layers.Add((layer, new Dictionary<string, ModelCatalogEntry>(models, StringComparer.OrdinalIgnoreCase)));
        }

        _layers = layers;
        _config = config;
        LastBoneCatalog = new BoneCatalogStats(reusedLayers, layers.Count);

        var (workspaceCount, baselineCount, textureCount) = Publish(layers);
        if (_logger.IsEnabled(LogLevel.Information))
            _logger.LogInformation(
                "Model catalog: {Workspace} workspace model(s) merged with {Baseline} baseline "
                + "model(s); {Reused} layer(s) reused a snapshot; {Textures} model(s) with texture data",
                workspaceCount, baselineCount, reusedLayers, textureCount);
    }

    /// <summary>
    ///     Reads the changed model files again and merges the catalog anew, every other model as the last pass
    ///     read it. A deleted model gives way to what the full pass would find; a model that cannot be read
    ///     yet - empty, or still held by the program writing it - keeps its entry. Without a pass over this
    ///     configuration, the full pass runs.
    /// </summary>
    public void Refresh(IReadOnlyCollection<string> changedPaths, WorkspaceConfiguration config)
    {
        if (_layers is null || !ReferenceEquals(config, _config))
        {
            Apply(config);
            return;
        }

        var read = 0;
        Func<string, IList<string>?>? boneLoader = null;
        foreach (var path in changedPaths)
        {
            if (!IsModel(path)) continue;
            var key = ModelBoneKey.From(path);
            foreach (var (layer, models) in _layers)
            {
                if (!layer.AssetRoots.Any(root => GamePaths.Under(path, root))) continue;

                if (!_fileHelper.FileSystem.File.Exists(path))
                {
                    if (models.Remove(key)) read++;
                    continue;
                }

                boneLoader ??= BoneNameExtractor.BoneLoader(_fileHelper.FileSystem);
                if (ReadModel(path, boneLoader) is not { } entry) continue;
                models[key] = entry;
                read++;
            }
        }

        if (read == 0) return;
        Publish(_layers);
        _logger.LogInformation("Model catalog: {Count} changed model(s) read again", read);
    }

    /// <summary>Merges the layers' models over the baseline's and publishes them on the game index.</summary>
    private (int Workspace, int Baseline, int Textures) Publish(
        IEnumerable<(ProjectLayer Layer, Dictionary<string, ModelCatalogEntry> Models)> layers)
    {
        var baselineBones = _indexService.Current.Baseline.ModelBones;
        var baselineTextures = _indexService.Current.Baseline.ModelTextures;

        var mergedBones = ImmutableDictionary.CreateBuilder<string, ImmutableArray<string>>(
            StringComparer.OrdinalIgnoreCase);
        foreach (var (path, bones) in baselineBones)
            mergedBones[path] = bones;

        var mergedTextures = ImmutableDictionary.CreateBuilder<string, ImmutableArray<string>>(
            StringComparer.OrdinalIgnoreCase);
        foreach (var (path, textures) in baselineTextures)
            mergedTextures[path] = textures;

        // Which .alo files are particle systems (#270), the workspace's entry deciding for its name.
        var particleSystems = _indexService.Current.Baseline.ParticleSystems.ToBuilder();
        // Each model's proxy names (#270), the workspace's model replacing the shipped one's.
        var proxies = _indexService.Current.Baseline.ModelProxies.ToBuilder();
        // Each model's parts (#449), the workspace's model replacing the shipped one's - with nothing
        // when its parts could not be read, since the shipped parts describe a file no longer loaded.
        var parts = _indexService.Current.Baseline.ModelParts.ToBuilder();

        var workspaceCount = 0;
        foreach (var (_, models) in layers)
        {
            foreach (var (path, entry) in models)
            {
                mergedBones[path] = [.. entry.Bones];
                // An empty texture list is recorded on purpose: it is the answer "this model names
                // none", and it is what keeps the validator from reopening the file to find out.
                mergedTextures[path] = [.. entry.Textures];
                if (entry.ParticleSystem) particleSystems.Add(path);
                else particleSystems.Remove(path);
                proxies[path] = [.. entry.Proxies];
                if (entry.Parts is { } modelParts) parts[path] = [.. modelParts];
                else parts.Remove(path);
                workspaceCount++;
            }
        }

        _indexService.ApplyModelBones(mergedBones.ToImmutable());
        _indexService.ApplyModelTextures(mergedTextures.ToImmutable());
        _indexService.ApplyParticleSystems(particleSystems.ToImmutable());
        _indexService.ApplyModelProxies(proxies.ToImmutable());
        _indexService.ApplyModelParts(parts.ToImmutable());
        return (workspaceCount, baselineBones.Count, mergedTextures.Count);
    }

    /// <summary>
    ///     The layers to extract bones from, dependencies first. Falls back to one synthetic layer
    ///     over the flattened asset roots when the workspace resolved no projects (a heuristic
    ///     scan), which cannot be cached because there is no <c>.pgproj</c> to store it beside.
    /// </summary>
    private static ProjectLayer[] LayersForBones(WorkspaceConfiguration config)
    {
        return config.Layers.Count == 0
            ? [new ProjectLayer(0, "(workspace)", [], [], [], config.AssetRoots, null)]
            : [.. config.Layers.OrderBy(l => l.Rank)];
    }

    /// <summary>
    ///     One layer's models, from its persisted snapshot when the files on disk are unchanged,
    ///     otherwise by extracting and writing a fresh snapshot.
    /// </summary>
    private (IReadOnlyDictionary<string, ModelCatalogEntry> Models, bool Reused) ModelsForLayer(
        ProjectLayer layer)
    {
        var roots = layer.AssetRoots;
        if (roots.Count == 0)
            return (new Dictionary<string, ModelCatalogEntry>(), false);

        // No pgproj means no place to keep a snapshot beside - extract every time, as before.
        if (layer.ProjectPath is not { } pgprojPath)
            return (ExtractModels(roots), false);

        var fingerprint = ModelBoneFingerprint.Compute(_fileHelper, roots);
        if (_boneCache.TryLoad(pgprojPath, fingerprint) is { } cached)
            return (cached, true);

        var extracted = ExtractModels(roots);
        _boneCache.Save(pgprojPath, fingerprint, extracted);
        return (extracted, false);
    }

    /// <summary>
    ///     Bones and textures for every model under <paramref name="roots" />, each read as
    ///     <see cref="ReadModel" /> reads it.
    /// </summary>
    private Dictionary<string, ModelCatalogEntry> ExtractModels(IReadOnlyList<string> roots)
    {
        var models = new Dictionary<string, ModelCatalogEntry>(StringComparer.OrdinalIgnoreCase);
        var boneLoader = BoneNameExtractor.BoneLoader(_fileHelper.FileSystem);

        foreach (var root in roots)
        {
            if (!_fileHelper.FileSystem.Directory.Exists(root)) continue;

            foreach (var file in
                     _fileHelper.FileSystem.Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories))
                if (IsModel(file) && ReadModel(file, boneLoader) is { } entry)
                    models[ModelBoneKey.From(file)] = entry;
        }

        return models;
    }

    /// <summary>
    ///     One model file's entry, for the full pass and a refresh alike: its bones, and what the scan of its
    ///     bytes finds. The two reads fail independently - a model whose skeleton will not load still has
    ///     readable textures. Null for a file that cannot be read: empty, or not to be opened, as one still
    ///     being written is.
    /// </summary>
    private ModelCatalogEntry? ReadModel(string path, Func<string, IList<string>?> boneLoader)
    {
        byte[] bytes;
        try
        {
            bytes = _fileHelper.FileSystem.File.ReadAllBytes(path);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return null;
        }

        if (bytes.Length == 0) return null;

        IList<string>? bones;
        try
        {
            bones = boneLoader(path);
        }
        catch
        {
            // Corrupt, unsupported, or not a model: no skeleton, and the scan below still runs.
            bones = null;
        }

        var scan = ModelTextureNames.Scan(bytes);
        return ModelCatalogEntry.Empty with
        {
            Bones = bones is { Count: > 0 } ? [.. bones] : ModelCatalogEntry.Empty.Bones,
            Textures = [.. scan.Textures],
            ParticleSystem = scan.Kind == AloFileKind.Particle,
            Proxies = [.. scan.Proxies],
            Parts = scan.Parts is { } scanned ? [.. scanned] : null
        };
    }

    private static bool IsModel(string path)
    {
        return path.EndsWith(".alo", StringComparison.OrdinalIgnoreCase);
    }
}