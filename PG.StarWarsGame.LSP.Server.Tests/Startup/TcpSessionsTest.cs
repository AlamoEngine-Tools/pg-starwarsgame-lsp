// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Net;
using System.Net.Sockets;
using PG.StarWarsGame.LSP.Server.Startup;

namespace PG.StarWarsGame.LSP.Server.Tests.Startup;

/// <summary>
///     The server's <c>--tcp=</c> mode serves one client after another. A client whose session has
///     ended is released: its connection is closed, where it used to stay open for as long as the
///     process ran.
/// </summary>
public sealed class TcpSessionsTest : IDisposable
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(3);
    private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
    private readonly List<string> _said = [];
    private readonly CancellationTokenSource _stop = new();

    /// <summary>How many sessions have started, counted from the sessions and read by the test.</summary>
    private int _served;

    public TcpSessionsTest()
    {
        _listener.Start();
    }

    private int Port => ((IPEndPoint)_listener.LocalEndpoint).Port;

    public void Dispose()
    {
        _stop.Cancel();
        _listener.Stop();
        _stop.Dispose();
    }

    private Task Serve(Func<Stream, CancellationToken, Task> session)
    {
        return TcpSessions.ServeAsync(_listener, session, line =>
        {
            lock (_said)
            {
                _said.Add(line);
            }
        }, _stop.Token);
    }

    private async Task<TcpClient> ConnectAsync()
    {
        var client = new TcpClient();
        await client.ConnectAsync(IPAddress.Loopback, Port, TestContext.Current.CancellationToken);
        return client;
    }

    /// <summary>Whether the other end closed the connection within <see cref="Patience" />: a read that ends with nothing.</summary>
    private static async Task<bool> WasClosedAsync(TcpClient client)
    {
        var read = client.GetStream().ReadAsync(new byte[1], TestContext.Current.CancellationToken).AsTask();
        return await Task.WhenAny(read, Task.Delay(Patience, TestContext.Current.CancellationToken)) == read
               && await read == 0;
    }

    [Fact]
    public async Task AClient_IsReleased_WhenItsSessionEnds()
    {
        _ = Serve((_, _) => Task.CompletedTask);

        using var client = await ConnectAsync();

        Assert.True(await WasClosedAsync(client), "The server kept the connection of a session that had ended.");
    }

    [Fact]
    public async Task TheNextClient_IsServed_AfterTheOneBefore()
    {
        _ = Serve(async (stream, _) =>
        {
            Interlocked.Increment(ref _served);
            await stream.WriteAsync(new byte[] { 42 }, TestContext.Current.CancellationToken);
        });

        foreach (var _ in Enumerable.Range(0, 3))
        {
            using var client = await ConnectAsync();
            var answer = new byte[1];
            Assert.Equal(1, await client.GetStream().ReadAsync(answer, TestContext.Current.CancellationToken));
            Assert.Equal(42, answer[0]);
            Assert.True(await WasClosedAsync(client));
        }

        Assert.Equal(3, Volatile.Read(ref _served));
    }

    [Fact]
    public async Task EachClient_IsSaidToHaveConnectedAndDisconnected()
    {
        _ = Serve((_, _) => Task.CompletedTask);

        using var client = await ConnectAsync();
        Assert.True(await WasClosedAsync(client));

        lock (_said)
        {
            Assert.Contains(_said, line => line.StartsWith("[LSP] Client connected from ", StringComparison.Ordinal));
            Assert.Contains("[LSP] Client disconnected - waiting for next connection", _said);
        }
    }

    [Fact]
    public async Task Cancelling_EndsTheWaitForTheNextClient()
    {
        var serving = Serve((_, _) => Task.CompletedTask);

        await _stop.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            serving.WaitAsync(Patience, TestContext.Current.CancellationToken));
    }

    // A language server's session waits for the client's goodbye. A test fixture that is done drops its
    // connection without one, and the session went on waiting: the next fixture never got in.
    [Fact]
    public async Task ASessionThatWaitsForAGoodbye_Ends_WhenItsClientDisconnects()
    {
        _ = Serve(async (_, gone) =>
        {
            Interlocked.Increment(ref _served);
            await Task.Delay(Timeout.Infinite, gone);
        });

        (await ConnectAsync()).Dispose();
        using var next = await ConnectAsync();
        var deadline = DateTime.UtcNow + Patience;
        while (Volatile.Read(ref _served) < 2 && DateTime.UtcNow < deadline)
            await Task.Delay(20, TestContext.Current.CancellationToken);

        Assert.Equal(2, Volatile.Read(ref _served));
    }

    // Looking asks twice, whether there is something to read and how much. A session that takes the last
    // byte in between makes a live connection look like a closed one.
    [Fact]
    public async Task ASession_GoesOn_WhenItsClientLookedGoneOnce()
    {
        var looks = 0;
        var ended = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        _ = TcpSessions.ServeAsync(_listener, async (_, gone) =>
        {
            while (Volatile.Read(ref looks) < 3 && !gone.IsCancellationRequested)
                await Task.Delay(20, TestContext.Current.CancellationToken);
            ended.TrySetResult(gone.IsCancellationRequested);
        }, _ => { }, _stop.Token, _ => Interlocked.Increment(ref looks) == 1);

        using var client = await ConnectAsync();

        Assert.False(await ended.Task.WaitAsync(Patience, TestContext.Current.CancellationToken),
            "The session was ended while its client was connected.");
    }

    [Fact]
    public async Task ASessionThatFails_DoesNotEndTheMode()
    {
        _ = Serve((_, _) => Interlocked.Increment(ref _served) == 1
            ? throw new InvalidOperationException("the first session fails")
            : Task.CompletedTask);

        using (var first = await ConnectAsync())
        {
            Assert.True(await WasClosedAsync(first));
        }

        using var next = await ConnectAsync();
        Assert.True(await WasClosedAsync(next));
        Assert.Equal(2, Volatile.Read(ref _served));
        lock (_said)
        {
            Assert.Contains(_said, line => line.Contains("the first session fails", StringComparison.Ordinal));
        }
    }
}
