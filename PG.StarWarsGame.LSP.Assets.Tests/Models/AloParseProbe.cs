// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Diagnostics;
using PG.StarWarsGame.LSP.Assets.Models;

namespace PG.StarWarsGame.LSP.Assets.Tests.Models;

/// <summary>
///     What reading and parsing a real model costs: the time of each and the bytes the parsed model
///     takes, for each file named in <c>AET_PROBE_MODELS</c>, a list of paths separated by <c>;</c>. A
///     measurement rig, not a gate - it runs only with the variable set and prints.
/// </summary>
public sealed class AloParseProbe(ITestOutputHelper output)
{
    private const string ProbeVariable = "AET_PROBE_MODELS";
    private const int Runs = 3;

    [Fact]
    public void MeasureTheParseOfEachModel()
    {
        if (Environment.GetEnvironmentVariable(ProbeVariable) is not { Length: > 0 } paths)
            throw new Exception($"$XunitDynamicSkip$Set {ProbeVariable} to the models to measure.");

        foreach (var path in paths.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var reading = Stopwatch.StartNew();
            var bytes = File.ReadAllBytes(path);
            reading.Stop();

            var fastest = TimeSpan.MaxValue;
            long held = 0;
            var counted = "";
            for (var run = 0; run < Runs; run++)
            {
                GC.Collect();
                GC.WaitForPendingFinalizers();
                GC.Collect();
                var before = GC.GetTotalMemory(true);
                var watch = Stopwatch.StartNew();
                var model = AloModelReader.Read(bytes);
                watch.Stop();
                held = GC.GetTotalMemory(true) - before;
                counted = $"{model.Meshes.Count} meshes, {model.Bones.Count} bones";
                GC.KeepAlive(model);
                if (watch.Elapsed < fastest)
                    fastest = watch.Elapsed;
            }

            output.WriteLine(
                $"{Path.GetFileName(path)}: {bytes.Length:N0} bytes, read in {reading.Elapsed.TotalMilliseconds:N0} ms, " +
                $"{counted}, parsed in {fastest.TotalMilliseconds:N0} ms (fastest of {Runs}), " +
                $"{held:N0} bytes held by the parsed model");
        }
    }
}
