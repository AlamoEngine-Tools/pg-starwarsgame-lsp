// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;

namespace PG.StarWarsGame.LSP.Testing;

/// <summary>One line a <see cref="RecordingLogger{T}" /> was given, with its message already formatted.</summary>
public sealed record LoggedLine(LogLevel Level, string Message, Exception? Exception);

/// <summary>
///     Keeps every line logged through it, at every level, for a test that asserts what a failure
///     left in the log.
/// </summary>
public sealed class RecordingLogger<T> : ILogger<T>
{
    private readonly List<LoggedLine> _lines = [];

    /// <summary>The lines so far, in the order they were logged.</summary>
    public IReadOnlyList<LoggedLine> Lines
    {
        get
        {
            lock (_lines)
            {
                return _lines.ToList();
            }
        }
    }

    public IDisposable? BeginScope<TState>(TState state) where TState : notnull
    {
        return null;
    }

    public bool IsEnabled(LogLevel logLevel)
    {
        return true;
    }

    public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
        Func<TState, Exception?, string> formatter)
    {
        lock (_lines)
        {
            _lines.Add(new LoggedLine(logLevel, formatter(state, exception), exception));
        }
    }
}