// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace PG.StarWarsGame.LSP.Core.Workspace;

public sealed class StartupGate : IStartupGate
{
    private readonly Lock _lock = new();
    private readonly ILogger<StartupGate> _logger;
    private readonly Queue<(string Name, Func<CancellationToken, Task> Action)> _pending = new();
    private bool _open;

    /// <summary>A gate that reports nothing, for a test that has no failing action.</summary>
    public StartupGate() : this(NullLogger<StartupGate>.Instance)
    {
    }

    public StartupGate(ILogger<StartupGate> logger)
    {
        _logger = logger;
    }

    public bool IsOpen
    {
        get
        {
            lock (_lock)
            {
                return _open;
            }
        }
    }

    public Task RunOrBufferAsync(string name, Func<CancellationToken, Task> action, CancellationToken ct)
    {
        lock (_lock)
        {
            // While buffering - and while draining (_open is still false) - enqueue rather than run,
            // so live events never overtake the buffered ones mid-drain.
            if (!_open)
            {
                _pending.Enqueue((name, action));
                return Task.CompletedTask;
            }
        }

        return action(ct);
    }

    public event Action? Opened;

    public async Task OpenAsync()
    {
        while (true)
        {
            (string Name, Func<CancellationToken, Task> Action) next;
            lock (_lock)
            {
                if (_pending.Count == 0)
                {
                    // Flip to open under the lock once the queue is empty so no late arrival is missed.
                    if (_open) return;
                    _open = true;
                    break;
                }

                next = _pending.Dequeue();
            }

            // Awaited outside the lock; actions enqueued by this call (or by concurrent handlers)
            // land in _pending and are picked up by the next loop iteration.
            try
            {
                await next.Action(CancellationToken.None);
            }
            catch (Exception ex)
            {
                // A buffered action has no caller left: its notification was accepted when it was
                // queued. Left to escape, the failure ends the drain with the gate still closed, and
                // every later notification of the session is queued and never run.
                _logger.LogError(ex,
                    "The buffered {Name} failed while the startup gate drained; the notifications after it still run",
                    next.Name);
            }
        }

        // Outside the lock, once: a subscriber may send to the client from here.
        Opened?.Invoke();
    }
}