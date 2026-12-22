// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Assets.Icons;
using PG.StarWarsGame.LSP.Core.Project;
using PG.StarWarsGame.LSP.Server.Icons;
using PG.StarWarsGame.LSP.Server.Tests.Assets;

namespace PG.StarWarsGame.LSP.Server.Tests.Icons;

/// <summary>
///     A catalog that cannot be built answers "no icons", by design. It used to answer so without
///     a word, which is how a broken atlas reader once looked like a mod without art.
/// </summary>
public sealed class WorkspaceIconCatalogFailureTest
{
    [Fact]
    public async Task ACatalogThatCannotBeBuilt_AnswersNoIcons_AndLogsWhyWithTheRoot()
    {
        var config = new FakeLspConfigurationProvider();
        config.Current = config.Current with { WorkspaceRoot = @"C:\mod" };
        var logger = new RecordingLogger<WorkspaceIconCatalog>();
        var catalog = new WorkspaceIconCatalog(config, new UnreadableIcons(), new StubProjects(null), logger);

        var answer = await catalog.GetAsync(TestContext.Current.CancellationToken);

        Assert.Null(answer);
        var line = Assert.Single(logger.Lines);
        Assert.Equal(LogLevel.Warning, line.Level);
        Assert.Contains(@"C:\mod", line.Message);
        Assert.IsType<IOException>(line.Exception);
    }

    [Fact]
    public async Task ACancelledRequest_IsNotLoggedAsAFailure()
    {
        var config = new FakeLspConfigurationProvider();
        config.Current = config.Current with { WorkspaceRoot = @"C:\mod" };
        var logger = new RecordingLogger<WorkspaceIconCatalog>();
        var catalog = new WorkspaceIconCatalog(config, new CancelledIcons(), new StubProjects(null), logger);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            catalog.GetAsync(TestContext.Current.CancellationToken));

        Assert.Empty(logger.Lines);
    }

    private sealed class UnreadableIcons : IIconCatalogProvider
    {
        public IReadOnlySet<string> IconsAwaitingRepack => new HashSet<string>();

        public Task<IconCatalog> GetAsync(IReadOnlyList<IconLayer> layers, CancellationToken ct)
        {
            throw new IOException("atlas unreadable");
        }

        public void Invalidate()
        {
        }
    }

    private sealed class CancelledIcons : IIconCatalogProvider
    {
        public IReadOnlySet<string> IconsAwaitingRepack => new HashSet<string>();

        public Task<IconCatalog> GetAsync(IReadOnlyList<IconLayer> layers, CancellationToken ct)
        {
            throw new OperationCanceledException();
        }

        public void Invalidate()
        {
        }
    }
}