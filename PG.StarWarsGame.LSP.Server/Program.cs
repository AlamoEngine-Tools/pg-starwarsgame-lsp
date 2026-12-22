// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Diagnostics;
using System.IO.Abstractions;
using System.Net;
using System.Net.Sockets;
using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Server;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Lua.Debug.Dap;
using PG.StarWarsGame.LSP.Server;
using PG.StarWarsGame.LSP.Server.Startup;
using Serilog;

// The rule catalogue for the documentation site: standard output holds the JSON and nothing else.
if (args.Contains(RuleCatalogue.Argument))
{
    await using var output = Console.OpenStandardOutput();
    RuleCatalogue.Write(output, ResxMessageCatalog.Server("en"));
    return;
}

// The home directory is written as ~ in what goes to the error stream: the client shows these lines
// in the project's output channel, and the log folder is a path under the home directory.
Console.Error.WriteLine(HomePath.AsTilde(
    $"[LSP] PID {Environment.ProcessId} args=[{(args.Length == 0 ? "<none>" : string.Join(", ", args))}]"));

var waitForDebugger = args.Contains("--wait-for-debugger") ||
                      Environment.GetEnvironmentVariable("LSP_WAIT_DEBUGGER") == "1";

if (waitForDebugger)
{
    Console.Error.WriteLine($"[LSP] Waiting for debugger - PID {Environment.ProcessId}");
    while (!Debugger.IsAttached)
        Thread.Sleep(100);
    Console.Error.WriteLine("[LSP] Debugger attached, continuing startup.");
}

var logLevel = ServerLogLevel.Resolve(args);

// The file log: at the level --log-file-level= asks for in any build, and unasked in a Debug build
// alone. See ServerFileLog.
#if DEBUG
const bool debugBuild = true;
#else
const bool debugBuild = false;
#endif
var fileLogLevel = ServerFileLog.Resolve(args, debugBuild);
if (fileLogLevel is { } fileLevel)
{
    // An absolute path, never a relative one: see ServerLogPath for what a relative one cost.
    var logPath = ServerLogPath.Resolve(args, AppContext.BaseDirectory);
    Console.Error.WriteLine(HomePath.AsTilde($"[LSP] Logging to {logPath}"));
    Log.Logger = ServerFileLog.Create(logPath, fileLevel);
}

// The Lua debug adapter is a second process of this same exe: VS Code starts one per debug
// session and talks DAP to it over stdio. It shares nothing with a running language server.
if (args.Contains("--debug-adapter"))
{
    using var loggerFactory = LoggerFactory.Create(builder =>
    {
        builder.SetMinimumLevel(LogLevel.Information);
        ServerFileLog.Apply(builder, fileLogLevel);
    });
    Console.Error.WriteLine($"[DAP] PID {Environment.ProcessId} serving the Lua debug adapter on stdio");
    await LuaDebugAdapterHost.RunAsync(Console.OpenStandardInput(), Console.OpenStandardOutput(), loggerFactory,
        CancellationToken.None);
    return;
}

var serverOptions = LoadServerOptions();
if (waitForDebugger)
    serverOptions = serverOptions.WithDebugger();

var tcpPortArg = args.FirstOrDefault(a => a.StartsWith("--tcp=", StringComparison.Ordinal));
if (tcpPortArg is not null && int.TryParse(tcpPortArg["--tcp=".Length..], out var tcpPort))
{
    var listener = new TcpListener(IPAddress.Loopback, tcpPort);
    listener.Start();
    Console.Error.WriteLine(
        $"[LSP] PID {Environment.ProcessId} listening on TCP port {tcpPort} - connect your LSP client now");

    // One connection at a time, one after another, so several test fixtures in a row can use this
    // server process. Runs until the process ends.
    await TcpSessions.ServeAsync(listener, async (stream, gone) =>
    {
        // Disposed with its session: the next client gets a server of its own, and this one's
        // services and the programs it started do not stay behind.
        using var server = await LanguageServer.From(options =>
            ServerConfigurator.Apply(options
                .WithInput(stream)
                .WithOutput(stream), serverOptions, logLevel, fileLogLevel), gone);
        await server.WaitForExit.WaitAsync(gone);
    }, Console.Error.WriteLine);
    return;
}

{
    var server = await LanguageServer.From(options =>
        ServerConfigurator.Apply(options
            .WithInput(Console.OpenStandardInput())
            .WithOutput(Console.OpenStandardOutput()), serverOptions, logLevel, fileLogLevel));

    await server.WaitForExit;
}

static ServerOptions LoadServerOptions()
{
    // The warning goes where the other lines of the start go: the client shows the error stream in
    // the project's output channel.
    return ServerOptions.Load(new FileSystem(), Path.Combine(AppContext.BaseDirectory, "appsettings.json"),
        warning => Console.Error.WriteLine(HomePath.AsTilde($"[LSP] {warning}")));
}
