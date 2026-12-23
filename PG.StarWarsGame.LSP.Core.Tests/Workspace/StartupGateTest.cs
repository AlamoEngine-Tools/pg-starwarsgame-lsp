// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Testing;

namespace PG.StarWarsGame.LSP.Core.Tests.Workspace;

public sealed class StartupGateTest
{
    [Fact]
    public void IsOpen_IsFalse_ByDefault()
    {
        var gate = new StartupGate();

        Assert.False(gate.IsOpen);
    }

    [Fact]
    public async Task RunOrBufferAsync_WhileBuffering_DoesNotRunActionImmediately()
    {
        var gate = new StartupGate();
        var ran = false;

        await gate.RunOrBufferAsync("test", _ =>
        {
            ran = true;
            return Task.CompletedTask;
        }, CancellationToken.None);

        Assert.False(ran);
    }

    [Fact]
    public async Task OpenAsync_DrainsBufferedActions_InArrivalOrder()
    {
        var gate = new StartupGate();
        var order = new List<int>();

        await gate.RunOrBufferAsync("test", _ =>
        {
            order.Add(1);
            return Task.CompletedTask;
        }, CancellationToken.None);
        await gate.RunOrBufferAsync("test", _ =>
        {
            order.Add(2);
            return Task.CompletedTask;
        }, CancellationToken.None);
        await gate.RunOrBufferAsync("test", _ =>
        {
            order.Add(3);
            return Task.CompletedTask;
        }, CancellationToken.None);

        Assert.Empty(order);

        await gate.OpenAsync();

        Assert.Equal(new[] { 1, 2, 3 }, order);
        Assert.True(gate.IsOpen);
    }

    [Fact]
    public async Task RunOrBufferAsync_AfterOpen_RunsImmediately()
    {
        var gate = new StartupGate();
        await gate.OpenAsync();

        var ran = false;
        await gate.RunOrBufferAsync("test", _ =>
        {
            ran = true;
            return Task.CompletedTask;
        }, CancellationToken.None);

        Assert.True(ran);
    }

    [Fact]
    public async Task OpenAsync_CalledTwice_DoesNotReRunBufferedActions()
    {
        var gate = new StartupGate();
        var runCount = 0;
        await gate.RunOrBufferAsync("test", _ =>
        {
            runCount++;
            return Task.CompletedTask;
        }, CancellationToken.None);

        await gate.OpenAsync();
        await gate.OpenAsync();

        Assert.Equal(1, runCount);
    }

    [Fact]
    public async Task OpenAsync_DrainsActionsEnqueuedDuringDrain_AfterOriginalOnes()
    {
        var gate = new StartupGate();
        var order = new List<string>();

        // The first buffered action enqueues a follow-up while the gate is draining.
        await gate.RunOrBufferAsync("test", _ =>
        {
            order.Add("first");
            return gate.RunOrBufferAsync("test", _ =>
                {
                    order.Add("nested");
                    return Task.CompletedTask;
                },
                CancellationToken.None);
        }, CancellationToken.None);
        await gate.RunOrBufferAsync("test", _ =>
        {
            order.Add("second");
            return Task.CompletedTask;
        }, CancellationToken.None);

        await gate.OpenAsync();

        Assert.Equal(new[] { "first", "second", "nested" }, order);
        Assert.True(gate.IsOpen);
    }

    [Fact]
    public async Task OpenAsync_OnEmptyGate_JustOpens()
    {
        var gate = new StartupGate();

        await gate.OpenAsync();

        Assert.True(gate.IsOpen);
    }

    [Fact]
    public async Task Opened_IsRaisedOnce_AfterTheBufferDrainedAndTheGateIsOpen()
    {
        var gate = new StartupGate();
        var order = new List<string>();
        await gate.RunOrBufferAsync("test", _ =>
        {
            order.Add("buffered");
            return Task.CompletedTask;
        }, CancellationToken.None);
        gate.Opened += () => order.Add(gate.IsOpen ? "opened" : "opened-while-closed");

        await gate.OpenAsync();
        await gate.OpenAsync();

        Assert.Equal(["buffered", "opened"], order);
    }

    [Fact]
    public async Task OpenAsync_WhenABufferedActionThrows_RunsTheOthers_Opens_AndLogsTheActionByName()
    {
        var logger = new RecordingLogger<StartupGate>();
        var gate = new StartupGate(logger);
        var order = new List<string>();
        gate.Opened += () => order.Add("opened");

        await gate.RunOrBufferAsync("first", _ =>
        {
            order.Add("first");
            return Task.CompletedTask;
        }, CancellationToken.None);
        await gate.RunOrBufferAsync("textDocument/didOpen", _ => throw new InvalidOperationException("no parser"),
            CancellationToken.None);
        await gate.RunOrBufferAsync("third", _ =>
        {
            order.Add("third");
            return Task.CompletedTask;
        }, CancellationToken.None);

        await gate.OpenAsync();

        Assert.Equal(["first", "third", "opened"], order);
        Assert.True(gate.IsOpen);
        var line = Assert.Single(logger.Lines);
        Assert.Equal(LogLevel.Error, line.Level);
        Assert.Contains("textDocument/didOpen", line.Message);
        Assert.IsType<InvalidOperationException>(line.Exception);

        // The session goes on: what arrives after the drain runs at once.
        var ranAtOnce = false;
        await gate.RunOrBufferAsync("later", _ =>
        {
            ranAtOnce = true;
            return Task.CompletedTask;
        }, CancellationToken.None);
        Assert.True(ranAtOnce);
    }

    [Fact]
    public async Task OpenAsync_WhenABufferedActionFailsAfterItsFirstAwait_RunsTheOthers_AndOpens()
    {
        var logger = new RecordingLogger<StartupGate>();
        var gate = new StartupGate(logger);
        var ranAfter = false;

        await gate.RunOrBufferAsync("textDocument/didChange", async _ =>
        {
            await Task.Yield();
            throw new IOException("file gone");
        }, CancellationToken.None);
        await gate.RunOrBufferAsync("after", _ =>
        {
            ranAfter = true;
            return Task.CompletedTask;
        }, CancellationToken.None);

        await gate.OpenAsync();

        Assert.True(ranAfter);
        Assert.True(gate.IsOpen);
        var line = Assert.Single(logger.Lines);
        Assert.Contains("textDocument/didChange", line.Message);
        Assert.IsType<IOException>(line.Exception);
    }

    [Fact]
    public async Task RunOrBufferAsync_AfterOpen_LetsAFailureReachItsCaller()
    {
        // Only the drain has no caller to report to. An action that runs at once fails its own request.
        var logger = new RecordingLogger<StartupGate>();
        var gate = new StartupGate(logger);
        await gate.OpenAsync();

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            gate.RunOrBufferAsync("textDocument/didOpen", _ => throw new InvalidOperationException("no parser"),
                CancellationToken.None));

        Assert.Empty(logger.Lines);
    }
}