// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Server.Preview;

namespace PG.StarWarsGame.LSP.Server.Tests.Preview;

public sealed class PreviewSceneChangeNotifierTest
{
    [Fact]
    public void IndexChanged_Fires_SendsPreviewSceneChanged()
    {
        var sent = new List<string>();
        var indexService = new FakeGameIndexService();
        _ = new PreviewSceneChangeNotifier(
            indexService, StartupGates.Open(), m => sent.Add(m),
            NullLogger<PreviewSceneChangeNotifier>.Instance, 0);

        indexService.Raise(GameIndex.Empty);

        Assert.Equal(["aet/previewSceneChanged"], sent);
    }

    /// <summary>
    ///     The whole reason this is driven by the index rather than by a file watcher in the client:
    ///     the event fires once the new index is live, so a preview that re-fetches on it reads the
    ///     edit rather than racing it.
    /// </summary>
    [Fact]
    public void IndexChanged_FiresRepeatedly_SendsEachTimeWhenNotDebounced()
    {
        var sent = new List<string>();
        var indexService = new FakeGameIndexService();
        _ = new PreviewSceneChangeNotifier(
            indexService, StartupGates.Open(), m => sent.Add(m),
            NullLogger<PreviewSceneChangeNotifier>.Instance, 0);

        indexService.Raise(GameIndex.Empty);
        indexService.Raise(GameIndex.Empty);

        Assert.Equal(2, sent.Count);
    }

    /// <summary>
    ///     A workspace-wide rename or a bulk index raises this event a great many times, and every
    ///     one of them would otherwise cost every open preview a scene rebuild.
    /// </summary>
    [Fact]
    public async Task IndexChanged_BurstOfChanges_CollapsesToOneNotification()
    {
        var sent = new List<string>();
        var indexService = new FakeGameIndexService();
        _ = new PreviewSceneChangeNotifier(
            indexService, StartupGates.Open(), m => sent.Add(m),
            NullLogger<PreviewSceneChangeNotifier>.Instance, 40);

        for (var at = 0; at < 20; at++) indexService.Raise(GameIndex.Empty);

        // Waited for rather than expected after a fixed time: a busy machine is late with the timer.
        Assert.True(SpinWait.SpinUntil(() => sent.Count > 0, TimeSpan.FromSeconds(10)), "Nothing was sent.");
        await Task.Delay(120, TestContext.Current.CancellationToken);

        Assert.Single(sent);
    }

    [Fact]
    public async Task IndexChanged_SeparatedByMoreThanTheWindow_SendsBoth()
    {
        var sent = new List<string>();
        var indexService = new FakeGameIndexService();
        _ = new PreviewSceneChangeNotifier(
            indexService, StartupGates.Open(), m => sent.Add(m),
            NullLogger<PreviewSceneChangeNotifier>.Instance, 40);

        indexService.Raise(GameIndex.Empty);
        await Task.Delay(250, TestContext.Current.CancellationToken);
        indexService.Raise(GameIndex.Empty);
        await Task.Delay(250, TestContext.Current.CancellationToken);

        Assert.Equal(2, sent.Count);
    }

    /// <summary>
    ///     A preview is a convenience. A client that has gone away, or a facade that is mid-shutdown,
    ///     must not take the indexer's thread down with it - this runs on the thread that completed
    ///     the index write.
    /// </summary>
    [Fact]
    public void Send_Throws_ExceptionDoesNotPropagate()
    {
        var indexService = new FakeGameIndexService();
        _ = new PreviewSceneChangeNotifier(
            indexService, StartupGates.Open(), _ => throw new InvalidOperationException("boom"),
            NullLogger<PreviewSceneChangeNotifier>.Instance, 0);

        var ex = Record.Exception(() => indexService.Raise(GameIndex.Empty));

        Assert.Null(ex);
    }

    /// <summary>
    ///     Localisation applies have their own notification and reach the preview through the index
    ///     like anything else; reacting to both would send two for one change.
    /// </summary>
    [Fact]
    public void LocalisationChanged_Fires_NothingSent()
    {
        var sent = new List<string>();
        var indexService = new FakeGameIndexService();
        _ = new PreviewSceneChangeNotifier(
            indexService, StartupGates.Open(), m => sent.Add(m),
            NullLogger<PreviewSceneChangeNotifier>.Instance, 0);

        indexService.RaiseLocalisation(GameIndex.Empty.Localisation);

        Assert.Empty(sent);
    }

    /// <summary>
    ///     Startup rewrites the index stage by stage; a push per stage would rebuild every open
    ///     preview for content that is not final yet, and a late one landed after scan complete.
    /// </summary>
    [Fact]
    public async Task IndexChanged_WhileStartupRuns_IsHeldThenSentOnceWhenTheGateOpens()
    {
        var sent = new List<string>();
        var indexService = new FakeGameIndexService();
        var gate = StartupGates.Closed();
        _ = new PreviewSceneChangeNotifier(
            indexService, gate, m => sent.Add(m),
            NullLogger<PreviewSceneChangeNotifier>.Instance, 40);

        for (var at = 0; at < 5; at++) indexService.Raise(GameIndex.Empty);
        await Task.Delay(150, TestContext.Current.CancellationToken);
        Assert.Empty(sent);

        await gate.OpenAsync();

        // Sent while the gate opens, not after a debounce: nothing is in flight afterwards.
        Assert.Equal(["aet/previewSceneChanged"], sent);
        await Task.Delay(150, TestContext.Current.CancellationToken);
        Assert.Single(sent);
    }

    [Fact]
    public async Task NoIndexChange_WhileStartupRuns_NothingSentWhenTheGateOpens()
    {
        var sent = new List<string>();
        var gate = StartupGates.Closed();
        _ = new PreviewSceneChangeNotifier(
            new FakeGameIndexService(), gate, m => sent.Add(m),
            NullLogger<PreviewSceneChangeNotifier>.Instance, 0);

        await gate.OpenAsync();

        Assert.Empty(sent);
    }

    // ── helpers ──────────────────────────────────────────────────────────────
}
