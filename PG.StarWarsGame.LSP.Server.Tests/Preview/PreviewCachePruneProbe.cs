// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Diagnostics;
using System.IO.Abstractions;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Preview;

namespace PG.StarWarsGame.LSP.Server.Tests.Preview;

/// <summary>
///     What a prune of a real preview cache folder costs: the time to read what every entry says it
///     was made from, and to remove the ones that go. Run on the folder named in
///     <c>AET_PROBE_PREVIEW_CACHE</c>, which must be a COPY: no project is behind it here, so every
///     source counts as gone and the folder is emptied. A measurement rig, not a gate - it runs only
///     with the variable set and prints.
/// </summary>
public sealed class PreviewCachePruneProbe(ITestOutputHelper output)
{
    private const string ProbeVariable = "AET_PROBE_PREVIEW_CACHE";

    [Fact]
    public void MeasureAPruneOfTheFolder()
    {
        var directory = Environment.GetEnvironmentVariable(ProbeVariable) ?? "";
        if (directory.Length == 0)
            Assert.Skip($"Set {ProbeVariable} to a copy of a preview cache folder.");

        var fileHelper = new FileHelper(new FileSystem());
        var entries = Directory.GetFiles(directory, "*" + PreviewCacheEntryFormat.Extension);
        var bytes = entries.Sum(e => new FileInfo(e).Length);
        var cache = new PreviewModelCache(new PreviewAssetFingerprints(new NoAssets(), fileHelper), fileHelper,
            new Folder(directory), NullLogger<PreviewModelCache>.Instance);

        var watch = Stopwatch.StartNew();
        var removed = cache.Prune(TestContext.Current.CancellationToken);
        watch.Stop();

        output.WriteLine(
            $"{entries.Length:N0} entries, {bytes / 1048576.0:N0} MB: {removed:N0} removed in " +
            $"{watch.Elapsed.TotalMilliseconds:N0} ms");
    }

    private sealed class Folder(string directory) : IPreviewCacheLocation
    {
        public string Directory => directory;

        public void EnsureIgnored()
        {
        }
    }

    /// <summary>No project: every path resolves nowhere.</summary>
    private sealed class NoAssets : IGameAssetResolver
    {
        public GameAssetTiers Tiers => new(0, false, false, 0);

        public GameAssetLocation? Locate(string gameRelativePath)
        {
            return null;
        }

        public byte[]? Read(string gameRelativePath)
        {
            return null;
        }
    }
}
