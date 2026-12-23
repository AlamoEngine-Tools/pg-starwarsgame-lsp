// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Diagnostics;
using PG.StarWarsGame.LSP.Core.Caching;

namespace PG.StarWarsGame.LSP.Core.Tests.Caching;

/// <summary>
///     What reading a real snapshot costs: the time and the bytes allocated for each file named in
///     <c>AET_PROBE_SNAPSHOTS</c>, a list of paths separated by <c>;</c>. A file in an <c>indices</c>
///     folder is read as an index snapshot, any other as a bone snapshot. A measurement rig, not a
///     gate - it runs only with the variable set and prints.
/// </summary>
public sealed class SnapshotLoadProbe(ITestOutputHelper output)
{
    private const string ProbeVariable = "AET_PROBE_SNAPSHOTS";
    private const int Runs = 3;

    [Fact]
    public void MeasureTheLoadOfEachSnapshot()
    {
        if (Environment.GetEnvironmentVariable(ProbeVariable) is not { Length: > 0 } paths)
            throw new Exception($"$XunitDynamicSkip$Set {ProbeVariable} to the snapshots to measure.");

        foreach (var path in paths.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var bytes = File.ReadAllBytes(path);
            var isIndex = path.Replace('\\', '/').Contains("/indices/", StringComparison.OrdinalIgnoreCase);
            var fastest = TimeSpan.MaxValue;
            var allocated = long.MaxValue;
            var held = "";
            for (var run = 0; run < Runs; run++)
            {
                GC.Collect();
                GC.WaitForPendingFinalizers();
                var before = GC.GetTotalAllocatedBytes(true);
                var watch = Stopwatch.StartNew();
                held = isIndex
                    ? ProjectIndexSerializer.Deserialize(bytes) is { } index
                        ? $"{index.Files.Length} files"
                        : "no snapshot"
                    : ModelBoneCatalogSerializer.Deserialize(bytes) is { } bones
                        ? $"{bones.Models.Length} models"
                        : "no snapshot";
                watch.Stop();
                allocated = Math.Min(allocated, GC.GetTotalAllocatedBytes(true) - before);
                if (watch.Elapsed < fastest)
                    fastest = watch.Elapsed;
            }

            output.WriteLine(
                $"{Path.GetFileName(path)}: {bytes.Length:N0} bytes on disk, {held}, fastest of {Runs} runs " +
                $"{fastest.TotalMilliseconds:N0} ms, {allocated:N0} bytes allocated");
        }
    }
}
