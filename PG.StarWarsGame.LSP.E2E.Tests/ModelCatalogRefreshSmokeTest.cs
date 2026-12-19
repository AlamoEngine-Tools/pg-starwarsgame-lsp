// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Diagnostics;
using System.IO.Abstractions;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Indexing;

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     A model changed on disk is read again on its own: over the FoC corpus's 1,957 loose models, refreshing
///     one leaves the catalog as the full pass built it, in a fraction of the full pass's time.
/// </summary>
[Trait("Category", "E2E")]
public sealed class ModelCatalogRefreshSmokeTest
{
    [Fact]
    public void RefreshingOneModel_ReadsThatModelAlone()
    {
        if (LspTestEnvironment.WorkspacePath is not { } workspace)
            throw new Exception("$XunitDynamicSkip$Set LSP_WORKSPACE_PATH to run this test.");

        var models = Path.Combine(workspace, "Data", "Art", "Models");
        var config = WorkspaceConfiguration.Empty with { AssetRoots = [Path.Combine(workspace, "Data", "Art")] };
        var index = new FakeGameIndexService();
        var builder = new ModelCatalogBuilder(new FileHelper(new FileSystem()), index, new NullModelBoneCatalogCache(),
            NullLogger<ModelCatalogBuilder>.Instance);

        var full = Stopwatch.StartNew();
        builder.Apply(config);
        full.Stop();
        var bones = index.Current.ModelBones;
        var textures = index.Current.ModelTextures;

        var one = Stopwatch.StartNew();
        builder.Refresh([Directory.EnumerateFiles(models, "*.alo").First()], config);
        one.Stop();

        TestContext.Current.SendDiagnosticMessage(
            $"Model catalog over {bones.Count} models: full pass {full.ElapsedMilliseconds} ms, "
            + $"one model refreshed {one.ElapsedMilliseconds} ms");
        Assert.True(bones.Count > 1000, $"Only {bones.Count} models were read");
        Assert.Equal(bones.OrderBy(b => b.Key).Select(b => (b.Key, string.Join(',', b.Value))),
            index.Current.ModelBones.OrderBy(b => b.Key).Select(b => (b.Key, string.Join(',', b.Value))));
        Assert.Equal(textures.OrderBy(t => t.Key).Select(t => (t.Key, string.Join(',', t.Value))),
            index.Current.ModelTextures.OrderBy(t => t.Key).Select(t => (t.Key, string.Join(',', t.Value))));
        Assert.True(one.ElapsedMilliseconds * 10 < full.ElapsedMilliseconds,
            $"One model took {one.ElapsedMilliseconds} ms against {full.ElapsedMilliseconds} ms for all");
    }
}