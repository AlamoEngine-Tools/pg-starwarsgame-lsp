// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Diagnostics;
using System.IO.Pipelines;
using System.Net;
using System.Net.Sockets;
using OmniSharp.Extensions.LanguageServer.Client;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Client.Capabilities;
using OmniSharp.Extensions.LanguageServer.Protocol.Document;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using OmniSharp.Extensions.LanguageServer.Protocol.Window;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server;

namespace PG.StarWarsGame.LSP.E2E.Tests;

public class LspServerFixture : IAsyncLifetime
{
    private readonly TaskCompletionSource _scanCompleteTcs =
        new(TaskCreationOptions.RunContinuationsAsynchronously);

    private readonly TaskCompletionSource _scanStartedTcs =
        new(TaskCreationOptions.RunContinuationsAsynchronously);

    private LanguageClient? _client;

    private Process? _process;
    private int _scansCompleted;
    private TcpClient? _tcpClient;

    public LanguageClient Client => _client!;
    public string TestDataDirectory { get; private set; } = string.Empty;

    /// <summary>
    ///     Completes when the server has published its first diagnostics notification,
    ///     which signals that the workspace scan has started and the FileTypeRegistry is populated.
    /// </summary>
    public Task ScanStarted => _scanStartedTcs.Task;

    /// <summary>
    ///     Completes only when the server sends the <c>$/workspaceScanComplete</c> notification,
    ///     meaning the full workspace index is populated. Use this instead of
    ///     <see cref="ScanStarted" /> when tests depend on the complete index.
    /// </summary>
    public Task ScanCompleted => _scanCompleteTcs.Task;

    /// <summary>
    ///     How often the server has sent <c>$/workspaceScanComplete</c>: once for the startup, and once
    ///     more for every reload of the project.
    /// </summary>
    public int ScansCompleted => Volatile.Read(ref _scansCompleted);

    public virtual async ValueTask InitializeAsync()
    {
        TestDataDirectory = Path.Combine(
            Path.GetDirectoryName(typeof(LspServerFixture).Assembly.Location)!,
            "TestData");

        var workspacePath = ResolveWorkspacePath();

        if (LspTestEnvironment.ExternalServerPort is { } port)
            await InitializeExternalAsync(workspacePath, port);
        else
            await InitializeSpawnedAsync(workspacePath);
    }

    public virtual async ValueTask DisposeAsync()
    {
        (_client as IDisposable)?.Dispose();

        _tcpClient?.Dispose();

        if (_process is not null)
            try
            {
                if (!_process.HasExited)
                    _process.Kill(true);
            }
            catch
            {
                // ignore cleanup errors
            }
            finally
            {
                _process.Dispose();
            }

        try
        {
            if (Directory.Exists(UserHomeDirectory)) Directory.Delete(UserHomeDirectory, true);
        }
        catch (IOException)
        {
            // A temporary folder the system clears; a server still letting go of it costs nothing.
        }
    }

    protected virtual string ResolveWorkspacePath()
    {
        return LspTestEnvironment.WorkspacePath ?? TestDataDirectory;
    }

    /// <summary>
    ///     The project file the server starts on, when the window holds several and the server must
    ///     not choose one itself; null lets it find the one project under the workspace root.
    /// </summary>
    protected virtual string? ProjectPath => null;

    /// <summary>
    ///     Environment variables the spawned server starts with, over the test run's own; a null value
    ///     removes one. A home of the fixture's own, so no run reads or writes the person's user state.
    /// </summary>
    protected virtual IReadOnlyDictionary<string, string?> ServerEnvironment =>
        new Dictionary<string, string?> { [UserHome.OverrideVariable] = UserHomeDirectory };

    /// <summary>The home the spawned server keeps the user state under, deleted with the fixture.</summary>
    public string UserHomeDirectory { get; } =
        Path.Combine(Path.GetTempPath(), "aetswg-e2e-home-" + Guid.NewGuid().ToString("N"));

    /// <summary>
    ///     Fired on every <c>publishDiagnostics</c> notification received from the server.
    ///     Use this instead of <c>client.Register(r => r.OnPublishDiagnostics(...))</c>,
    ///     which does not reliably receive server-push notifications in OmniSharp 0.19.x.
    /// </summary>
    public event Action<PublishDiagnosticsParams>? DiagnosticsReceived;

    /// <summary>Every <c>window/showMessage</c> the server sent, in order - the notifications a reader sees.</summary>
    public List<ShowMessageParams> MessagesShown { get; } = [];

    /// <summary>
    ///     Completes on the first <c>publishDiagnostics</c> for <paramref name="uri" /> that
    ///     satisfies <paramref name="wanted" />, or returns null after <paramref name="timeout" />.
    /// </summary>
    /// <remarks>
    ///     Needed wherever a document is published REPEATEDLY. The workspace scan republishes open
    ///     documents as it goes, so "the next publish for this file" is very often not the one the
    ///     test caused - a test that takes the first one passes or fails on timing rather than on
    ///     behaviour.
    /// </remarks>
    public async Task<PublishDiagnosticsParams?> WaitForDiagnosticsAsync(
        DocumentUri uri, Func<PublishDiagnosticsParams, bool> wanted, TimeSpan timeout)
    {
        var tcs = new TaskCompletionSource<PublishDiagnosticsParams>(
            TaskCreationOptions.RunContinuationsAsynchronously);
        var uriStr = uri.ToString();

        void Handler(PublishDiagnosticsParams p)
        {
            if (!string.Equals(p.Uri.ToString(), uriStr, StringComparison.OrdinalIgnoreCase)) return;
            if (!wanted(p)) return;
            tcs.TrySetResult(p);
        }

        DiagnosticsReceived += Handler;
        try
        {
            var completed = await Task.WhenAny(tcs.Task, Task.Delay(timeout));
            return completed == tcs.Task ? await tcs.Task : null;
        }
        finally
        {
            DiagnosticsReceived -= Handler;
        }
    }

    /// <summary>
    ///     Fired on every <c>aet/previewSceneChanged</c> push.
    ///     <para>
    ///         Worth observing from a test rather than trusting: a notification can be correctly
    ///         implemented and never actually reach the client. That is precisely what happened with
    ///         <c>didChangeWatchedFiles</c>, where zero ever arrived and nothing noticed for months.
    ///     </para>
    /// </summary>
    public event Action? PreviewSceneChanged;

    /// <summary>
    ///     Completes on the first <c>aet/previewSceneChanged</c>, or returns false after
    ///     <paramref name="timeout" />.
    /// </summary>
    public async Task<bool> WaitForPreviewSceneChangedAsync(TimeSpan timeout)
    {
        var tcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);

        void Handler()
        {
            tcs.TrySetResult(true);
        }

        PreviewSceneChanged += Handler;
        try
        {
            var completed = await Task.WhenAny(tcs.Task, Task.Delay(timeout));
            return completed == tcs.Task;
        }
        finally
        {
            PreviewSceneChanged -= Handler;
        }
    }

    /// <summary>
    ///     The diagnostics a document ENDS UP with: the last publish after they stop arriving for
    ///     <paramref name="quiet" />, or null if none arrived at all.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         For a NEGATIVE assertion - that some name no longer appears - waiting for the next
    ///         publish is not enough. An edit that touches several files is applied one didChange at
    ///         a time, so a publish computed against a half-applied edit, or one already in flight
    ///         when the edit landed, can be the one that arrives first. Asserting on it reports
    ///         staleness that the author never sees.
    ///     </para>
    ///     <para>
    ///         A predicate wait does not help here either: it would stop at the first publish that
    ///         happens to satisfy a negative, which is the same coin the other way up. Settling is
    ///         the only reading that matches what the assertion means.
    ///     </para>
    ///     <para>
    ///         A test that changes something while it waits passes <paramref name="after" />: the
    ///         moment the server has taken the change in, such as the answer to a request sent after
    ///         the edit's notifications. Publishes from before it are dropped and the quiet window
    ///         starts there - see <see cref="SettledDiagnostics.WaitAsync" /> for what goes wrong
    ///         without it.
    ///     </para>
    /// </remarks>
    public Task<PublishDiagnosticsParams?> WaitForSettledDiagnosticsAsync(
        DocumentUri uri, TimeSpan quiet, TimeSpan timeout, Task? after = null)
    {
        return SettledDiagnostics.WaitAsync(
            handler => DiagnosticsReceived += handler,
            handler => DiagnosticsReceived -= handler,
            uri, quiet, timeout, after);
    }

    /// <summary>
    ///     Returns a task that completes with the first <c>publishDiagnostics</c> notification
    ///     for <paramref name="uri" />, or faults with <see cref="TaskCanceledException" />
    ///     after <paramref name="timeout" />.
    /// </summary>
    public Task<PublishDiagnosticsParams> WaitForDiagnosticsAsync(DocumentUri uri, TimeSpan timeout)
    {
        var tcs = new TaskCompletionSource<PublishDiagnosticsParams>(
            TaskCreationOptions.RunContinuationsAsynchronously);
        var uriStr = uri.ToString();

        void Handler(PublishDiagnosticsParams p)
        {
            if (!string.Equals(p.Uri.ToString(), uriStr, StringComparison.OrdinalIgnoreCase)) return;
            DiagnosticsReceived -= Handler;
            tcs.TrySetResult(p);
        }

        DiagnosticsReceived += Handler;
        _ = Task.Delay(timeout).ContinueWith(_ =>
        {
            DiagnosticsReceived -= Handler;
            tcs.TrySetCanceled();
        }, TaskScheduler.Default);

        return tcs.Task;
    }

    private async Task InitializeExternalAsync(string workspacePath, int port)
    {
        var tcpClient = new TcpClient();
        await tcpClient.ConnectAsync(IPAddress.Loopback, port);
        _tcpClient = tcpClient;

        var stream = tcpClient.GetStream();
        _client = await LanguageClient.From(options =>
        {
            options.Input = PipeReader.Create(stream);
            options.Output = PipeWriter.Create(stream);
            ConfigureClientOptions(options, workspacePath);
        });
    }

    private async Task InitializeSpawnedAsync(string workspacePath)
    {
        var assemblyDir = Path.GetDirectoryName(typeof(LspServerFixture).Assembly.Location)!;
        var serverDll = Path.Combine(assemblyDir, "PG.StarWarsGame.LSP.Server.dll");

        // Asked for, because a Release server writes no log file of its own accord and some tests read it.
        var startInfo = new ProcessStartInfo("dotnet", $"\"{serverDll}\" --log-file-level=Debug")
        {
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        foreach (var (name, value) in ServerEnvironment)
            if (value is null) startInfo.Environment.Remove(name);
            else startInfo.Environment[name] = value;
        _process = Process.Start(startInfo)!;

        _ = Task.Run(async () =>
        {
            try
            {
                while (await _process.StandardError.ReadLineAsync() is { } line)
                    await Console.Error.WriteLineAsync($"[LSP] {line}");
            }
            catch
            {
                // process exited
            }
        });

        _client = await LanguageClient.From(options =>
        {
            options.Input = PipeReader.Create(_process.StandardOutput.BaseStream);
            options.Output = PipeWriter.Create(_process.StandardInput.BaseStream);
            ConfigureClientOptions(options, workspacePath);
        });
    }

    private void ConfigureClientOptions(LanguageClientOptions options, string workspacePath)
    {
        options.RootUri = DocumentUri.FromFileSystemPath(workspacePath);
        options.InitializationOptions = BuildInitOptions();
        options.ClientCapabilities = new ClientCapabilities
        {
            TextDocument = new TextDocumentClientCapabilities
            {
                Completion = new CompletionCapability
                {
                    CompletionItem = new CompletionItemCapabilityOptions
                    {
                        SnippetSupport = false
                    }
                },
                Hover = new HoverCapability
                {
                    ContentFormat = new Container<MarkupKind>(MarkupKind.Markdown)
                },
                PublishDiagnostics = new PublishDiagnosticsCapability(),
                // As the extension asks for them: statically, like every language feature
                // (ForceStaticCapabilitiesFeature). The dynamic path is FormattingRegistrationSmokeTest's,
                // on the wire, because this client files registrations by id and hides a duplicate.
                Formatting = new DocumentFormattingCapability { DynamicRegistration = false },
                RangeFormatting = new DocumentRangeFormattingCapability { DynamicRegistration = false }
            }
        };
        // Registered here (before From() returns) so the notification is never missed.
        // The typed overload fails to deserialize absent params; use the parameterless one.
        options.OnNotification("$/workspaceScanComplete", () =>
        {
            Interlocked.Increment(ref _scansCompleted);
            _scanStartedTcs.TrySetResult();
            _scanCompleteTcs.TrySetResult();
        });
        // Same reason as above - registered before From() returns, so a push that lands during
        // startup is not missed. Parameterless: this notification carries none.
        options.OnNotification("aet/previewSceneChanged", () => PreviewSceneChanged?.Invoke());
        // Route all incoming publishDiagnostics through the fixture so tests can await
        // them without fighting OmniSharp's dynamic-registration limitations.
        options.OnPublishDiagnostics(p =>
        {
            _scanStartedTcs.TrySetResult();
            DiagnosticsReceived?.Invoke(p);
        });
        options.OnShowMessage(p =>
        {
            lock (MessagesShown) MessagesShown.Add(p);
        });
    }

    /// <summary>
    ///     Builds the <c>initializationOptions</c> object sent to the server on connect. Override to
    ///     add a <c>features</c> node (see <see cref="FeatureFlagsServerFixture" />) - a well-behaved
    ///     client always sends the fully-resolved object, but tests only need to name the flags
    ///     under test; missing flags keep the server's all-true defaults.
    /// </summary>
    protected virtual object BuildInitOptions()
    {
        return new
        {
            schemaLocalPath = LspTestEnvironment.SchemaLocalPath,
            gamePath = LspTestEnvironment.GamePath,
            baselineLocalPath = LspTestEnvironment.BaselineLocalPath,
            locale = LspTestEnvironment.Locale,
            projectPath = ProjectPath
        };
    }
}