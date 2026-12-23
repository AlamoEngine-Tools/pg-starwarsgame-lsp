// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Localisation;

namespace PG.StarWarsGame.LSP.Core.Symbols;

public interface IGameIndexService
{
    GameIndex Current { get; }

    Task UpdateDocumentAsync(string uri, string text, int version, CancellationToken ct);

    /// <summary>
    ///     Indexes a freshly opened document (didOpen). Unlike <see cref="UpdateDocumentAsync" />,
    ///     the committed version never suppresses this update: LSP client versions restart at 1 for
    ///     every open session, while the committed version deliberately survives a didClose
    ///     re-index - so a didOpen starts a new version epoch. An unchanged-content open skips the
    ///     re-parse but still re-stamps the stored version, so the new session's subsequent
    ///     didChanges are not dropped as stale.
    ///     Default implementation delegates to <see cref="UpdateDocumentAsync" /> so existing test
    ///     fakes keep working without changes.
    /// </summary>
    Task OpenDocumentAsync(string uri, string text, int version, CancellationToken ct)
    {
        return UpdateDocumentAsync(uri, text, version, ct);
    }

    /// <summary>
    ///     Indexes a file that no editor has open, from the text it has on disk: during a load, after a
    ///     change the client watched, and when a document closes. Such a text has no version of its own:
    ///     it replaces whatever an editor left in the index, and the document keeps the version it has.
    ///     It is dropped when an editor wrote the document since <paramref name="read" /> was called: that
    ///     text is the newer one. Hence the reading is handed in and not the text.
    /// </summary>
    Task UpdateFromDiskAsync(string uri, Func<CancellationToken, Task<string>> read, CancellationToken ct);

    /// <summary>
    ///     Applies a pre-built <see cref="DocumentIndex" /> (e.g. from a project index cache) without
    ///     re-parsing. All symbol/reference data is preserved as-is;
    ///     <see cref="DocumentIndex.LayerRank" /> and <see cref="DocumentIndex.LayerName" /> are
    ///     re-stamped from the live layer map when one is registered (snapshot ranks go stale when
    ///     the dependency graph changes between sessions) and preserved only in map-less setups.
    ///     The version is the one the document has, as for a text from disk: a snapshot holds none.
    /// </summary>
    void InjectDocument(DocumentIndex document);

    void RemoveDocument(string uri);
    void ApplyBaseline(BaselineIndex baseline);

    /// <summary>
    ///     Publishes the files the game loads and their order, from the metafile scan. Defaulted to a
    ///     no-op for the test doubles; one that ignores it keeps every shipped definition counting and
    ///     the layers deciding, as before.
    /// </summary>
    void ApplyLoadOrder(LoadOrder order)
    {
    }

    void ApplyLocalisation(ILocalisationIndex index);
    void ApplyAssetFiles(IAssetFileIndex index);
    void ApplyModelBones(ImmutableDictionary<string, ImmutableArray<string>> bones);

    /// <summary>
    ///     Publishes the merged texture catalog - the names each <c>.alo</c> carries inside itself.
    /// </summary>
    /// <remarks>
    ///     Defaulted to a no-op so the many narrow test doubles of this interface are unaffected;
    ///     the real service overrides it. A double that ignores this publishes no catalog, which
    ///     is the pre-catalog behaviour - the validator then opens the model, so the answer stays
    ///     correct and only the cost returns.
    /// </remarks>
    void ApplyModelTextures(ImmutableDictionary<string, ImmutableArray<string>> textures)
    {
    }

    /// <summary>
    ///     Publishes the merged set of <c>.alo</c> files that are particle systems (#270). Defaulted
    ///     to a no-op for the test doubles, like <see cref="ApplyModelTextures" />; one that ignores it
    ///     lists every <c>.alo</c> as a model.
    /// </summary>
    void ApplyParticleSystems(ImmutableHashSet<string> particleSystems)
    {
    }

    /// <summary>
    ///     Publishes the merged catalog of each model's proxy names (#270). Defaulted to a no-op for
    ///     the test doubles, like <see cref="ApplyParticleSystems" />; one that ignores it names no
    ///     model as a particle system's user.
    /// </summary>
    void ApplyModelProxies(ImmutableDictionary<string, ImmutableArray<string>> proxies)
    {
    }

    /// <summary>
    ///     Publishes the merged catalog of each model's parts (#449). Defaulted to a no-op for the test
    ///     doubles, like <see cref="ApplyModelProxies" />; one that ignores it knows no model's parts.
    /// </summary>
    void ApplyModelParts(ImmutableDictionary<string, ImmutableArray<ModelPart>> parts)
    {
    }

    void ApplyWorkspaceDynamicEnumValues(ImmutableDictionary<string, ImmutableArray<string>> values);

    void ApplyWorkspaceEnumValueDefinitions(
        ImmutableDictionary<string, ImmutableDictionary<string, FileOrigin>> definitions);

    /// <summary>
    ///     Suppresses <see cref="IndexChanged" /> while the returned scope is alive.
    ///     Fires exactly one <see cref="IndexChanged" /> on <see cref="IDisposable.Dispose" />
    ///     if at least one update occurred. Used by the workspace scanner to avoid
    ///     O(N^2) diagnostic republishing during bulk initial indexing.
    /// </summary>
    IDisposable BeginBulkUpdate();

    // Fires on the thread that completes a CAS write. Subscribers must not do heavy work
    // inline; queue a background diagnostics publish instead.
    event Action<GameIndex>? IndexChanged;

    // Fires only on ApplyLocalisation - never on document/asset/enum/baseline updates. Lets
    // subscribers that only care about localisation (e.g. the client-facing
    // aet/localisationIndexUpdated notification) avoid reacting to unrelated workspace churn.
    // Not suppressed by BeginBulkUpdate: localisation applies are coarse-grained (once per
    // reload), so the O(N^2) concern that suppression exists for doesn't apply here.
    event Action<ILocalisationIndex>? LocalisationChanged;

    // Fires only on ApplyBaseline and ApplyWorkspaceDynamicEnumValues - the two calls that can
    // change the merged dynamic-enum value set. Lets subscribers that cache dynamic-enum
    // completion candidates (see DynamicEnumValueProposalProvider) invalidate precisely instead
    // of on every unrelated document edit via IndexChanged. Not suppressed by BeginBulkUpdate:
    // both applies are coarse-grained (once per project load/reload or per changed enum source
    // file), not per-document.
    event Action<GameIndex>? DynamicEnumChanged;
}
