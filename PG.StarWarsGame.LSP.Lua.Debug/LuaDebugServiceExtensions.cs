// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using PG.StarWarsGame.LSP.Lua.Debug.Dap;
using PG.StarWarsGame.LSP.Lua.Debug.PgNet;
using PG.StarWarsGame.LSP.Lua.Debug.Protocol;
using PG.StarWarsGame.LSP.Lua.Debug.Session;
using PG.StarWarsGame.LSP.Lua.Debug.Sources;

namespace PG.StarWarsGame.LSP.Lua.Debug;

public static class LuaDebugServiceExtensions
{
    /// <summary>
    ///     Registers the Lua debugger's protocol, session and adapter services. The datagram codec
    ///     computes its CRC-32 itself and needs no hashing service from the host. Logging and
    ///     <c>IFileHelper</c> are the host's.
    /// </summary>
    public static IServiceCollection AddLuaDebugServices(this IServiceCollection services)
    {
        // The reliable channel's resend timer and every timeout read this clock; a host or test
        // that registers its own TimeProvider first keeps it.
        services.TryAddSingleton(TimeProvider.System);
        services.AddSingleton<IPgNetDatagramCodec, PgNetDatagramCodec>();
        services.AddSingleton<IConnectHandshake, ConnectHandshake>();
        services.AddSingleton<ILuaMessageCodec, LuaMessageCodec>();
        services.AddSingleton<IUdpTransportFactory, UdpTransportFactory>();
        services.AddSingleton<ICallstackParser, CallstackParser>();
        // Needs the host's IFileHelper, the same one the index resolves documents with.
        services.AddSingleton<IScriptSourceMapFactory, ScriptSourceMapFactory>();
        services.AddSingleton<IFrameLocalsProvider, FrameLocalsProvider>();
        services.AddSingleton<ILuaDebugSessionFactory, LuaDebugSessionFactory>();
        services.TryAddSingleton<IGameLauncher, ProcessGameLauncher>();
        // One channel per connection and one connection per session: each resolution is fresh.
        services.AddTransient<IReliableChannel, ReliableChannel>();
        services.AddTransient<ILuaDebugConnection, LuaDebugConnection>();
        services.AddTransient<ILuaDebugSession, LuaDebugSession>();
        services.AddTransient<LuaDebugAdapter>();
        return services;
    }
}