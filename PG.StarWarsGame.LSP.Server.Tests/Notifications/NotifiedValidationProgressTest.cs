// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Server.Notifications;

namespace PG.StarWarsGame.LSP.Server.Tests.Notifications;

/// <summary>
///     A validation of the whole workspace runs in the background, so the client is told that it
///     runs, how far it is and when it has ended: without that the editor shows nothing between the
///     command and the last problem.
/// </summary>
public sealed class NotifiedValidationProgressTest
{
    private static (NotifiedValidationProgress Progress, List<WorkspaceValidationProgress> Sent) Build()
    {
        var sent = new List<WorkspaceValidationProgress>();
        return (new NotifiedValidationProgress(sent.Add, NullLogger<NotifiedValidationProgress>.Instance), sent);
    }

    [Fact]
    public void Begin_SaysTheValidationRuns_WithNothingDoneYet()
    {
        var (progress, sent) = Build();

        using var run = progress.Begin(40);

        Assert.Equal([new WorkspaceValidationProgress("running", 0, 40)], sent);
    }

    [Fact]
    public void Report_SaysHowFarTheValidationIs()
    {
        var (progress, sent) = Build();
        using var run = progress.Begin(40);

        run.Report(10);

        Assert.Equal(new WorkspaceValidationProgress("running", 10, 40), sent[^1]);
    }

    // The end carries the last count: a validation that was cut short did not reach its total.
    [Fact]
    public void TheEndOfARun_SaysTheValidationHasEnded_WithTheLastCount()
    {
        var (progress, sent) = Build();
        var run = progress.Begin(40);
        run.Report(10);

        run.Dispose();

        Assert.Equal(new WorkspaceValidationProgress("ended", 10, 40), sent[^1]);
        Assert.Equal(3, sent.Count);
    }

    // A client that has gone away must not stop the validation, nor leave it unended.
    [Fact]
    public void ASendThatFails_DoesNotReachTheValidation()
    {
        var progress = new NotifiedValidationProgress(
            _ => throw new InvalidOperationException("The client has gone."),
            NullLogger<NotifiedValidationProgress>.Instance);

        var run = progress.Begin(2);
        run.Report(1);
        run.Dispose();
    }
}
