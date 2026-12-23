// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Diagnostics;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Lua.Analyzer.Tests;

/// <summary>
///     What one analyzer process holds: the memory of each analyzer started for the scripts named in
///     <c>AET_PROBE_ANALYZER_SCRIPTS</c>, paths below <c>Data/Scripts</c> of the FoC scripts separated
///     by <c>;</c>. The number behind the limit on running analyzers, which is lifted here: every
///     script named keeps its analyzer. A measurement rig, not a gate - it runs only with the variable
///     set and prints.
/// </summary>
/// <remarks>Local only, see <see cref="VanillaScriptStack" />.</remarks>
public sealed class AnalyzerMemoryProbe(ITestOutputHelper output)
{
    private const string ProbeVariable = "AET_PROBE_ANALYZER_SCRIPTS";
    private static readonly TimeSpan Reported = TimeSpan.FromSeconds(60);
    private static readonly TimeSpan AtRest = TimeSpan.FromSeconds(3);

    [Fact]
    public async Task MeasureTheMemoryOfEachAnalyzer()
    {
        var named = Environment.GetEnvironmentVariable(ProbeVariable) ?? "";
        if (named.Length == 0)
            Assert.Skip($"Set {ProbeVariable} to the scripts to measure.");

        var scripts = named.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var before = VanillaScriptStack.Analyzers();
        await using var stack = VanillaScriptStack.CreateFor("foc", int.MaxValue, scripts);
        var files = stack.FileHelper;
        var reported = new HashSet<string>(DocumentUris.Comparer);
        stack.Analyzer.DiagnosticsPublished += p =>
        {
            lock (reported)
            {
                reported.Add(files.NormalizeUri(p.Uri.ToString()));
            }
        };

        long total = 0;
        foreach (var script in scripts)
        {
            var uri = stack.UriOf(script);
            var known = VanillaScriptStack.Analyzers();
            var watch = Stopwatch.StartNew();
            stack.Analyzer.DidOpen(uri, await File.ReadAllTextAsync(stack.FileHelper.FileUriToPath(uri)!,
                TestContext.Current.CancellationToken), 1);
            await VanillaScriptStack.UntilAsync(() =>
            {
                lock (reported)
                {
                    return reported.Contains(uri);
                }
            }, Reported);
            watch.Stop();
            await Task.Delay(AtRest, TestContext.Current.CancellationToken);

            foreach (var id in VanillaScriptStack.Analyzers().Except(known))
            {
                using var process = Process.GetProcessById(id);
                total += process.PrivateMemorySize64;
                output.WriteLine(
                    $"{script}: reported after {watch.Elapsed.TotalMilliseconds:N0} ms, " +
                    $"private {process.PrivateMemorySize64 / 1048576.0:N1} MB, " +
                    $"working set {process.WorkingSet64 / 1048576.0:N1} MB, " +
                    $"peak working set {process.PeakWorkingSet64 / 1048576.0:N1} MB");
            }
        }

        var mine = VanillaScriptStack.Analyzers().Except(before).Count();
        output.WriteLine($"{mine} analyzer(s) running, {total / 1048576.0:N1} MB private in all");
    }
}
