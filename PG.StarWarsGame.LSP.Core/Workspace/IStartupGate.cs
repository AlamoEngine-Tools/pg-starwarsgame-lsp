// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Workspace;

/// <summary>
///     Buffers inbound client notifications that arrive while the startup pipeline is running,
///     then drains them in arrival order once the server is truly ready, after which it becomes
///     a transparent pass-through. Replaces the old flag-gated <c>PreOpenBuffer</c> race.
/// </summary>
public interface IStartupGate
{
    /// <summary>
    ///     <see langword="true" /> once <see cref="OpenAsync" /> has completed and the gate runs
    ///     actions immediately.
    /// </summary>
    bool IsOpen { get; }

    /// <summary>
    ///     Raised once, on the thread that opens the gate, after the buffer has drained and
    ///     <see cref="IsOpen" /> is true. A subscriber that held work back while startup ran
    ///     releases it here, before <see cref="OpenAsync" /> returns.
    /// </summary>
    event Action? Opened;

    /// <summary>
    ///     Runs <paramref name="action" /> immediately when the gate is open; otherwise buffers it
    ///     for replay during <see cref="OpenAsync" /> and returns without running it.
    /// </summary>
    /// <param name="name">
    ///     What the action is, for the log: the method of the notification it handles. A buffered
    ///     action has no caller left to report a failure to, so the gate reports it under this name.
    /// </param>
    /// <param name="action">The work to run now or at the replay.</param>
    /// <param name="ct">Cancels an action that runs at once. A replayed action is not cancelled.</param>
    Task RunOrBufferAsync(string name, Func<CancellationToken, Task> action, CancellationToken ct);

    /// <summary>
    ///     Drains all buffered actions in arrival order, then opens the gate. Actions enqueued while
    ///     draining are replayed after the originally-buffered ones. Idempotent: a second call is a
    ///     no-op and never re-runs already-drained actions. An action that fails is logged under its
    ///     name and the drain goes on: the gate opens whatever the buffered actions did.
    /// </summary>
    Task OpenAsync();
}