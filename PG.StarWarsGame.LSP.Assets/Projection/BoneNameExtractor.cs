// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using Microsoft.Extensions.DependencyInjection;
using PG.Commons;
using PG.StarWarsGame.Files.ALO;
using PG.StarWarsGame.Files.ALO.Services;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Assets.Projection;

/// <summary>
///     Extracts the animation-bone names exposed by each loose <c>.alo</c> model file under a game
///     repository root. The result is keyed by the model's bare lowercased filename
///     (<see cref="Core.Symbols.ModelBoneKey" />). Used by the BaselineBuilder to populate
///     <see cref="Core.Symbols.BaselineIndex.ModelBones" /> and by the workspace scanner for mod models.
/// </summary>
/// <remarks>
///     Names are the union of the model's skeleton bones (read via the engine's
///     <see cref="IAloFileService" /> loader, <c>AlamoModel.Bones</c>) and its mesh names, because the
///     engine synthesises a bone at every mesh origin so a bone reference resolves against either. The
///     union is produced by <see cref="ModelNameCatalog" />. Any model that fails to load (corrupt,
///     unsupported version, or not a model ALO) is skipped silently - extraction never throws for a
///     single bad file.
/// </remarks>
public static class BoneNameExtractor
{
    /// <summary>
    ///     Enumerates loose <c>.alo</c> files under <paramref name="rootPath" /> and reads their bones via
    ///     the engine's ALO model loader. Returns an empty map when the root is missing or no model loads.
    /// </summary>
    public static Dictionary<string, string[]> Extract(IFileSystem fileSystem, string rootPath)
    {
        return Extract(fileSystem, rootPath, CreateDefaultBoneLoader(fileSystem));
    }

    /// <summary>
    ///     Testable core: <paramref name="boneLoader" /> receives the absolute path of each <c>.alo</c>
    ///     file and returns its bone names (or <c>null</c>/empty to omit it). Exceptions thrown by the
    ///     loader for an individual file are swallowed so one bad model never aborts the whole scan.
    /// </summary>
    public static Dictionary<string, string[]> Extract(
        IFileSystem fileSystem, string rootPath, Func<string, IList<string>?> boneLoader)
    {
        var result = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
        if (string.IsNullOrEmpty(rootPath) || !fileSystem.Directory.Exists(rootPath))
            return result;

        var root = fileSystem.Path.GetFullPath(rootPath);

        foreach (var file in fileSystem.Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories))
        {
            if (!fileSystem.Path.GetExtension(file).Equals(".alo", StringComparison.OrdinalIgnoreCase))
                continue;

            IList<string>? bones;
            try
            {
                bones = boneLoader(file);
            }
            catch
            {
                // Corrupt, unsupported, or non-model ALO - skip without failing the whole scan.
                continue;
            }

            if (bones is null || bones.Count == 0)
                continue;

            // Keyed by bare filename (ModelBoneKey), matching the MEG baseline catalog and how XML
            // references models. A loose workspace model overrides a shipped one of the same name.
            result[ModelBoneKey.From(file)] = bones.ToArray();
        }

        return result;
    }

    /// <summary>
    ///     The texture names of every loose <c>.alo</c> under <paramref name="rootPath" />, keyed
    ///     the same way as <see cref="Extract(IFileSystem,string)" />.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         A separate walk rather than a second output of the bone pass, deliberately: the bone
    ///         pass loads a model through the engine's ALO service to read its SKELETON, which needs
    ///         a file-backed stream and is the expensive half, while textures come straight off the
    ///         raw bytes. Fusing them would tie the two catalogs' failure modes together - a model
    ///         whose skeleton will not load still has perfectly readable textures, and is exactly
    ///         the kind of file a mod ships.
    ///     </para>
    ///     <para>
    ///         Why it exists at all: these were parsed lazily during validation, which MEASURED as
    ///         the entire cost of a workspace diagnostics sweep. See <see cref="ModelTextureNames" />.
    ///     </para>
    /// </remarks>
    public static Dictionary<string, AloScan> ExtractTextures(IFileSystem fileSystem, string rootPath)
    {
        var result = new Dictionary<string, AloScan>(StringComparer.OrdinalIgnoreCase);
        if (string.IsNullOrEmpty(rootPath) || !fileSystem.Directory.Exists(rootPath))
            return result;

        var root = fileSystem.Path.GetFullPath(rootPath);

        foreach (var file in fileSystem.Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories))
        {
            if (!fileSystem.Path.GetExtension(file).Equals(".alo", StringComparison.OrdinalIgnoreCase))
                continue;

            AloScan scan;
            try
            {
                scan = ModelTextureNames.Scan(fileSystem.File.ReadAllBytes(file));
            }
            catch
            {
                // Unreadable file - skip it, exactly as the bone pass does.
                continue;
            }

            // An empty list is a REAL answer and is kept: "this model names no textures" is what
            // stops the validator falling back to parsing the file again on every reference. The
            // scan also says whether the file is a model or a particle system (#270).
            result[ModelBoneKey.From(file)] = scan;
        }

        return result;
    }

    /// <summary>
    ///     The bone names of one <c>.alo</c> file by its absolute path, read with the engine's ALO loader; it
    ///     throws for a file that is no readable model. Built once for many files.
    /// </summary>
    public static Func<string, IList<string>?> BoneLoader(IFileSystem fileSystem)
    {
        return CreateDefaultBoneLoader(fileSystem);
    }

    private static Func<string, IList<string>?> CreateDefaultBoneLoader(IFileSystem fileSystem)
    {
        var services = new ServiceCollection();
        services.AddSingleton(fileSystem);
        PetroglyphCommons.ContributeServices(services);
        services.SupportALO();
        var provider = services.BuildServiceProvider();
        var aloService = provider.GetRequiredService<IAloFileService>();

        return CreateBoneLoader(fileSystem, stream =>
        {
            using var model = aloService.LoadModel(stream);
            return model.Content.Bones as IReadOnlyList<string> ?? [.. model.Content.Bones];
        });
    }

    /// <summary>
    ///     Builds the per-file bone loader over an arbitrary skeleton reader. The loader unions the
    ///     model's mesh names (recovered from the raw bytes by the shim) with the skeleton bones from
    ///     <paramref name="readSkeletonBones" />.
    ///     <para>
    ///         The skeleton reader is handed a <em>file-backed</em> <see cref="FileSystemStream" />, never
    ///         a <see cref="MemoryStream" />: the ALO loader derives the model's directory from the
    ///         stream's path to resolve it, and throws "Unable to get file path from Stream" on a pathless
    ///         stream - which the swallowing scan turned into a silently empty catalog. Kept internal so
    ///         that contract is regression-tested without the real ALO parser or a binary fixture.
    ///     </para>
    /// </summary>
    internal static Func<string, IList<string>?> CreateBoneLoader(
        IFileSystem fileSystem, Func<Stream, IReadOnlyList<string>> readSkeletonBones)
    {
        return file =>
        {
            var bytes = fileSystem.File.ReadAllBytes(file);
            var names = ModelNameCatalog.ReadBoneReferenceTargets(bytes, _ =>
            {
                using var stream = fileSystem.File.OpenRead(file);
                return readSkeletonBones(stream);
            });
            return names.ToList();
        };
    }
}