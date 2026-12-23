// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Net;
using System.Net.Sockets;
using PG.StarWarsGame.LSP.Lua.Debug.Session;

namespace PG.StarWarsGame.LSP.Lua.Debug.Tests.Session;

/// <summary>
///     The socket the debug adapter talks to the game over. The game is on this machine unless a
///     launch configuration names another, so the socket is bound where the game is: on the loopback
///     address for a game on this machine. Bound to every interface it was open to the network, where
///     nothing it accepts can come from, and it could raise a firewall prompt for the server.
/// </summary>
public sealed class UdpTransportTest
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(5);

    [Fact]
    public void WithAGameOnThisMachine_TheSocketIsBoundToTheLoopbackAddress()
    {
        using var transport = new UdpTransport(new IPEndPoint(IPAddress.Loopback, 5001), 0);

        Assert.Equal(IPAddress.Loopback, transport.LocalEndPoint.Address);
        Assert.NotEqual(0, transport.LocalEndPoint.Port);
    }

    [Fact]
    public void WithAGameOnThisMachineByItsIPv6Address_TheSocketIsBoundToThatLoopbackAddress()
    {
        Assert.SkipUnless(Socket.OSSupportsIPv6, "This machine has no IPv6.");

        using var transport = new UdpTransport(new IPEndPoint(IPAddress.IPv6Loopback, 5001), 0);

        Assert.Equal(IPAddress.IPv6Loopback, transport.LocalEndPoint.Address);
    }

    // 192.0.2.0/24 is set aside for examples: a game on another machine, which only an interface to
    // the network can reach.
    [Fact]
    public void WithAGameOnAnotherMachine_TheSocketTakesEveryInterface()
    {
        using var transport = new UdpTransport(new IPEndPoint(IPAddress.Parse("192.0.2.10"), 5001), 0);

        Assert.Equal(IPAddress.Any, transport.LocalEndPoint.Address);
    }

    [Fact]
    public async Task TheGameAndTheSocket_ReachEachOtherOverLoopback()
    {
        using var game = new UdpClient(new IPEndPoint(IPAddress.Loopback, 0));
        using var transport = new UdpTransport((IPEndPoint)game.Client.LocalEndPoint!, 0);
        using var patience = CancellationTokenSource.CreateLinkedTokenSource(TestContext.Current.CancellationToken);
        patience.CancelAfter(Patience);

        await transport.SendAsync(new byte[] { 1, 2, 3 }, patience.Token);
        var atTheGame = await game.ReceiveAsync(patience.Token);
        await game.SendAsync(new byte[] { 4, 5 }, transport.LocalEndPoint, patience.Token);
        var atTheSocket = await transport.ReceiveAsync(patience.Token);

        Assert.Equal([1, 2, 3], atTheGame.Buffer);
        Assert.Equal(transport.LocalEndPoint, atTheGame.RemoteEndPoint);
        Assert.Equal([4, 5], atTheSocket);
    }

    [Fact]
    public async Task ADatagramFromAnotherSender_IsPassedOver()
    {
        using var game = new UdpClient(new IPEndPoint(IPAddress.Loopback, 0));
        using var other = new UdpClient(new IPEndPoint(IPAddress.Loopback, 0));
        using var transport = new UdpTransport((IPEndPoint)game.Client.LocalEndPoint!, 0);
        using var patience = CancellationTokenSource.CreateLinkedTokenSource(TestContext.Current.CancellationToken);
        patience.CancelAfter(Patience);

        await other.SendAsync(new byte[] { 9 }, transport.LocalEndPoint, patience.Token);
        await game.SendAsync(new byte[] { 7 }, transport.LocalEndPoint, patience.Token);

        Assert.Equal([7], await transport.ReceiveAsync(patience.Token));
    }
}
