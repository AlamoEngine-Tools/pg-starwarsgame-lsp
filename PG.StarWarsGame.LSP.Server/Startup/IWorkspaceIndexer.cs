// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Server.Startup;

/// <summary>
///     The pgproj-driven indexing work invoked by the <see cref="StartupPipeline" />. Implemented
///     by <see cref="WorkspaceIndexer" />; abstracted so the pipeline's stage ordering can be
///     verified in isolation.
/// </summary>
public interface IWorkspaceIndexer
{
    /// <summary>How the last scan used the index snapshots. Null before the first scan.</summary>
    IndexCacheStats? LastIndexCache => null;

    /// <summary>How the last bone catalog build used its snapshots. Null before the first build.</summary>
    BoneCatalogStats? LastBoneCatalog => null;

    void PreScanMetafiles(WorkspaceConfiguration config, IReadOnlyList<string> roots);

    Task<int> IndexDocumentsAsync(WorkspaceConfiguration config, CancellationToken ct,
        Action<int, int>? progress = null);

    void ApplyAssetCatalog(WorkspaceConfiguration config);

    void ApplyModelBoneCatalog(WorkspaceConfiguration config);

    /// <summary>Reads the changed model files again into the model catalog; a full pass when it has none yet.</summary>
    void RefreshModels(IReadOnlyCollection<string> changedPaths, WorkspaceConfiguration config);

    void ApplyDynamicEnumCatalog(IReadOnlyList<string> xmlRoots);
}