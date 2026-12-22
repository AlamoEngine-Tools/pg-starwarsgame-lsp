// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Net;
using System.Net.Sockets;
using PG.StarWarsGame.LSP.Core.Messages;

namespace PG.StarWarsGame.LSP.Lua.Debug.Session;

/// <inheritdoc />
public sealed class UdpTransport : IUdpTransport
{
    /// <summary>
    ///     Windows reports an ICMP "port unreachable" for an earlier send as a reset on the next
    ///     receive of an unconnected UDP socket. This control code turns that off, so a game that
    ///     has not started listening yet does not kill the socket that will talk to it.
    /// </summary>
    private const int SioUdpConnReset = -1744830452;

    private readonly UdpClient _client;

    public UdpTransport(IPEndPoint remote, int localPort)
    {
        RemoteEndPoint = remote;
        _client = new UdpClient(new IPEndPoint(LocalAddressFor(remote.Address), localPort));
        _client.Client.ReceiveBufferSize = 1024 * 1024;
        if (OperatingSystem.IsWindows())
            // ReSharper disable once UseUtf8StringLiteral - four zero bytes of a socket option, not text.
            _client.Client.IOControl(SioUdpConnReset, [0, 0, 0, 0], null);
    }

    private IPEndPoint RemoteEndPoint { get; }

    /// <summary>The address and port this end is bound to.</summary>
    public IPEndPoint LocalEndPoint => (IPEndPoint)_client.Client.LocalEndPoint!;

    /// <summary>
    ///     The address a socket for a game at <paramref name="remote" /> is bound to: the loopback
    ///     address for a game on this machine, every interface for one on another.
    /// </summary>
    /// <remarks>
    ///     Only datagrams from the game's own endpoint are taken, and one sent from a loopback address
    ///     arrives on the loopback interface. Bound to every interface, the port was open to the network
    ///     for senders it would never listen to, and could raise a firewall prompt for the server.
    /// </remarks>
    private static IPAddress LocalAddressFor(IPAddress remote)
    {
        var v6 = remote.AddressFamily == AddressFamily.InterNetworkV6;
        if (IPAddress.IsLoopback(remote))
            return v6 ? IPAddress.IPv6Loopback : IPAddress.Loopback;
        return v6 ? IPAddress.IPv6Any : IPAddress.Any;
    }

    public async ValueTask SendAsync(ReadOnlyMemory<byte> datagram, CancellationToken cancellationToken)
    {
        await _client.SendAsync(datagram, RemoteEndPoint, cancellationToken).ConfigureAwait(false);
    }

    public async ValueTask<byte[]> ReceiveAsync(CancellationToken cancellationToken)
    {
        while (true)
        {
            UdpReceiveResult received;
            try
            {
                received = await _client.ReceiveAsync(cancellationToken).ConfigureAwait(false);
            }
            catch (SocketException e) when (e.SocketErrorCode == SocketError.ConnectionReset)
            {
                throw new LuaDebugConnectionLostException(
                    new CatalogueText("LuaDebugTransport_GameResetDebuggerConnection"), e);
            }
            catch (ObjectDisposedException)
            {
                throw new OperationCanceledException(cancellationToken);
            }

            if (received.RemoteEndPoint.Equals(RemoteEndPoint))
                return received.Buffer;
        }
    }

    public void Dispose()
    {
        _client.Dispose();
    }
}