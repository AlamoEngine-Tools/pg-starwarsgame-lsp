// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     The server logs of this run from one moment on: what a server wrote after a test marked them.
/// </summary>
/// <remarks>
///     For what the protocol gives no signal for. Re-validate Workspace answers once the validation
///     has started, and the validation's end is a line in the log. Only what was appended since the
///     mark is read, so a wait does not read the run's whole log on every look.
/// </remarks>
internal sealed class ServerLogMark
{
    /// <summary>The line the server writes when a validation of the workspace has ended.</summary>
    public const string ValidationEnded = "Revalidate complete";

    private readonly Dictionary<string, long> _lengths;

    private ServerLogMark(Dictionary<string, long> lengths)
    {
        _lengths = lengths;
    }

    private static IEnumerable<string> Logs => Directory.EnumerateFiles(AppContext.BaseDirectory, "aetswg-*.log");

    /// <summary>Marks the logs as they are now.</summary>
    public static ServerLogMark Now()
    {
        return new ServerLogMark(Logs.ToDictionary(log => log, log => new FileInfo(log).Length));
    }

    /// <summary>Whether a line written since the mark contains <paramref name="text" />.</summary>
    public bool Wrote(string text)
    {
        foreach (var log in Logs)
        {
            using var stream =
                new FileStream(log, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            stream.Seek(Math.Min(_lengths.GetValueOrDefault(log), stream.Length), SeekOrigin.Begin);
            using var reader = new StreamReader(stream);
            if (reader.ReadToEnd().Contains(text, StringComparison.Ordinal)) return true;
        }

        return false;
    }

    /// <summary>Waits until a line written since the mark contains <paramref name="text" />; false when none did in time.</summary>
    public async Task<bool> WroteWithinAsync(string text, TimeSpan within, CancellationToken ct)
    {
        var deadline = DateTime.UtcNow + within;
        while (!Wrote(text))
        {
            if (DateTime.UtcNow >= deadline) return false;
            await Task.Delay(250, ct);
        }

        return true;
    }
}
