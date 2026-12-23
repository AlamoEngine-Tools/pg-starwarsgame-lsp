// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Server.Notifications;

/// <summary>
///     How far a validation of the whole workspace is, as the <c>aet/workspaceValidation</c>
///     notification carries it.
/// </summary>
/// <param name="State"><c>running</c> while documents are being validated, <c>ended</c> once it has stopped.</param>
/// <param name="Done">The documents validated so far.</param>
/// <param name="Total">The documents the validation covers.</param>
public sealed record WorkspaceValidationProgress(string State, int Done, int Total);

/// <summary>
///     Shows a validation of the whole workspace to the reader by telling the client about it.
/// </summary>
/// <remarks>
///     A notification of our own rather than <c>window/workDoneProgress</c>: the client keeps every
///     work-done progress of a server off the screen, because the editor would draw it as a second
///     status item beside the one the extension writes for all its projects. The client puts these
///     counts into that one item.
/// </remarks>
public sealed class NotifiedValidationProgress(
    Action<WorkspaceValidationProgress> send,
    ILogger<NotifiedValidationProgress> logger) : IWorkspaceValidationProgress
{
    /// <summary>The notification's method.</summary>
    public const string Notification = "aet/workspaceValidation";

    private const string Running = "running";
    private const string Ended = "ended";

    public IWorkspaceValidationRun Begin(int documents)
    {
        var run = new Run(this, documents);
        run.Report(0);
        return run;
    }

    private void Send(WorkspaceValidationProgress progress)
    {
        try
        {
            send(progress);
        }
        catch (Exception e)
        {
            // A client that has gone away must not stop the validation.
            if (logger.IsEnabled(LogLevel.Debug))
                logger.LogDebug(e, "Could not send {Method}", Notification);
        }
    }

    private sealed class Run(NotifiedValidationProgress owner, int documents) : IWorkspaceValidationRun
    {
        private int _done;

        public void Report(int done)
        {
            _done = done;
            owner.Send(new WorkspaceValidationProgress(Running, done, documents));
        }

        public void Dispose()
        {
            owner.Send(new WorkspaceValidationProgress(Ended, _done, documents));
        }
    }
}
