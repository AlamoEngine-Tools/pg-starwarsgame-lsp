// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Net.Sockets;

namespace PG.StarWarsGame.LSP.Server.Startup;

/// <summary>
///     The server's <c>--tcp=</c> mode: one client after another on a loopback listener, so that
///     several test fixtures in a row can use one server process that a debugger is attached to.
/// </summary>
internal static class TcpSessions
{
    /// <summary>How often a client's connection is looked at while its session runs.</summary>
    private static readonly TimeSpan Look = TimeSpan.FromMilliseconds(100);

    /// <summary>
    ///     Accepts a client, runs <paramref name="session" /> on its stream, and accepts the next when
    ///     that session has ended. A client is released with its session: its connection is closed,
    ///     where it used to stay open for as long as the process ran. A session that fails is said and
    ///     the next client is taken. Ends only by cancellation.
    /// </summary>
    /// <param name="listener">A started listener.</param>
    /// <param name="session">
    ///     One client's session on its stream. Its token is cancelled when the client has gone, so a
    ///     session that waits for the client's goodbye ends without one.
    /// </param>
    /// <param name="say">Where the two lines about each client go.</param>
    /// <param name="cancellationToken">Ends the wait for the next client.</param>
    public static async Task ServeAsync(TcpListener listener, Func<Stream, CancellationToken, Task> session,
        Action<string> say, CancellationToken cancellationToken = default)
    {
        while (true)
        {
            using var client = await listener.AcceptTcpClientAsync(cancellationToken);
            say($"[LSP] Client connected from {client.Client.RemoteEndPoint}");
            using var gone = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            await using var stream = client.GetStream();
            var watching = WatchAsync(client.Client, gone);
            try
            {
                await session(stream, gone.Token);
            }
            catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
            {
                // The client went without a goodbye, and the session ended with it.
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                say($"[LSP] Session ended with {e.GetType().Name}: {e.Message}");
            }

            await gone.CancelAsync();
            await watching;
            say("[LSP] Client disconnected - waiting for next connection");
        }
        // ReSharper disable once FunctionNeverReturns - the mode runs until the process ends
    }

    /// <summary>
    ///     Cancels <paramref name="gone" /> once the client has closed its end. A socket that is readable
    ///     and holds nothing to read is one whose other end is closed; looking does not take a byte from
    ///     the session.
    /// </summary>
    private static async Task WatchAsync(Socket socket, CancellationTokenSource gone)
    {
        try
        {
            while (!gone.IsCancellationRequested)
            {
                await Task.Delay(Look, gone.Token);
                if (!socket.Poll(0, SelectMode.SelectRead) || socket.Available != 0) continue;
                await gone.CancelAsync();
                return;
            }
        }
        catch (OperationCanceledException)
        {
            // The session ended first.
        }
        catch (Exception e) when (e is SocketException or ObjectDisposedException)
        {
            // A socket that can no longer be asked is a client that has gone.
            await gone.CancelAsync();
        }
    }
}
