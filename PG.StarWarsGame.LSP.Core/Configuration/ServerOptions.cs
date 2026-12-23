// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using System.Text.Json;
using JetBrains.Annotations;

namespace PG.StarWarsGame.LSP.Core.Configuration;

/// <summary>
///     Runtime timeout and debounce settings for the LSP server.
///     Defaults are suitable for normal operation; use <see cref="WithDebugger" /> to disable all
///     timeouts when the process is launched under a debugger.
/// </summary>
[PublicAPI]
public sealed record ServerOptions
{
    public static readonly ServerOptions Default = new();

    /// <summary>Maximum time to wait for the schema provider to become ready before proceeding with a degraded scan.</summary>
    public TimeSpan SchemaWaitTimeout { get; init; } = TimeSpan.FromSeconds(30);

    /// <summary>Maximum time to wait for the LSP client to acknowledge a window/workDoneProgress/create request.</summary>
    public TimeSpan ProgressReporterTimeout { get; init; } = TimeSpan.FromSeconds(2);

    /// <summary>Debounce window for diagnostics re-publishing after an index change.</summary>
    public TimeSpan DiagnosticsDebounce { get; init; } = TimeSpan.FromMilliseconds(100);

    /// <summary>
    ///     The clock the debounce window is measured on. The system's, except in a test, which moves a
    ///     clock of its own instead of waiting the window out.
    /// </summary>
    public TimeProvider Clock { get; init; } = TimeProvider.System;

    /// <summary>
    ///     Maximum number of documents whose parse artifacts (XML DOM / Lua syntax tree) are kept
    ///     in the per-language parse caches. 0 disables parse caching entirely.
    /// </summary>
    public int ParseCacheCapacity { get; init; } = 16;

    /// <summary>
    ///     Returns a copy with all wait timeouts set to infinite and the debounce set to zero.
    ///     Call this when launching with <c>--wait-for-debugger</c> so breakpoints and slow attach
    ///     do not trigger premature cancellation.
    /// </summary>
    public ServerOptions WithDebugger()
    {
        return this with
        {
            SchemaWaitTimeout = Timeout.InfiniteTimeSpan,
            ProgressReporterTimeout = Timeout.InfiniteTimeSpan,
            DiagnosticsDebounce = TimeSpan.Zero
        };
    }

    /// <summary>
    ///     Reads the options file beside the server. A missing file gives the defaults, and so does
    ///     one that cannot be used, which <paramref name="warn" /> is then told with the path.
    /// </summary>
    /// <param name="fileSystem">The file system the path is read from.</param>
    /// <param name="path">The path of <c>appsettings.json</c>.</param>
    /// <param name="warn">Told why the defaults apply when the file is there and cannot be used.</param>
    public static ServerOptions Load(IFileSystem fileSystem, string path, Action<string> warn)
    {
        if (!fileSystem.File.Exists(path))
            return Default;

        try
        {
            return FromJson(fileSystem.File.ReadAllText(path));
        }
        catch (Exception ex)
        {
            // A file that is no JSON, or holds a value of the wrong kind. It used to become the
            // defaults without a word, and a value set by hand then looked as if it were ignored.
            warn($"The server settings in '{path}' could not be read, so the defaults apply: {ex.Message}");
            return Default;
        }
    }

    /// <summary>
    ///     Parses a JSON string (typically the contents of <c>appsettings.json</c>) and returns
    ///     a <see cref="ServerOptions" /> that overrides only the values present in the JSON.
    ///     Missing keys retain their defaults.
    /// </summary>
    public static ServerOptions FromJson(string json)
    {
        using var doc = JsonDocument.Parse(json);
        if (!doc.RootElement.TryGetProperty("server", out var server))
            return Default;

        var result = Default;

        if (server.TryGetProperty("schemaWaitTimeoutSeconds", out var swt) &&
            swt.TryGetDouble(out var swts))
            result = result with { SchemaWaitTimeout = TimeSpan.FromSeconds(swts) };

        if (server.TryGetProperty("progressReporterTimeoutSeconds", out var prt) &&
            prt.TryGetDouble(out var prts))
            result = result with { ProgressReporterTimeout = TimeSpan.FromSeconds(prts) };

        if (server.TryGetProperty("diagnosticsDebounceMs", out var ddb) &&
            ddb.TryGetDouble(out var ddbs))
            result = result with { DiagnosticsDebounce = TimeSpan.FromMilliseconds(ddbs) };

        if (server.TryGetProperty("parseCacheCapacity", out var pcc) &&
            pcc.TryGetInt32(out var pccValue))
            result = result with { ParseCacheCapacity = pccValue };

        return result;
    }
}