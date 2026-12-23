// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging.Abstractions;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Xml.Commands;

namespace PG.StarWarsGame.LSP.Xml.Tests;

public sealed class RevalidateWorkspaceCommandHandlerTest
{
    [Fact]
    public async Task Handle_CallsPublisherRevalidateWorkspace()
    {
        var fake = new FakeRepublisher();
        var handler =
            new RevalidateWorkspaceCommandHandler([fake], NullLogger<RevalidateWorkspaceCommandHandler>.Instance);

        await handler.ExecuteAsync(CancellationToken.None);

        Assert.True(fake.Called);
    }

    // The failure this prevents: the command is offered as "re-runs all diagnostics across indexed
    // files", but it only ever refreshed XML - so running it to clear a stale Lua or dialog problem
    // reported success while re-checking nothing.
    [Fact]
    public async Task Handle_RefreshesEveryLanguage()
    {
        var fakes = new List<FakeRepublisher> { new(), new(), new() };
        var handler =
            new RevalidateWorkspaceCommandHandler(fakes, NullLogger<RevalidateWorkspaceCommandHandler>.Instance);

        await handler.ExecuteAsync(CancellationToken.None);

        Assert.All(fakes, f => Assert.True(f.Called));
    }

    // One language failing must not abandon the rest of the sweep.
    [Fact]
    public async Task Handle_OneRepublisherThrowing_StillRefreshesTheRest()
    {
        var fakes = new List<FakeRepublisher> { new() { Throw = true }, new(), new() };
        var handler =
            new RevalidateWorkspaceCommandHandler(fakes, NullLogger<RevalidateWorkspaceCommandHandler>.Instance);

        await handler.ExecuteAsync(CancellationToken.None);

        Assert.True(fakes[1].Called);
        Assert.True(fakes[2].Called);
    }

    // A validation takes 11 s on the base game and 83 s on a large mod, and the request that started it
    // was held for all of it.
    [Fact]
    public async Task Handle_AnswersOnceTheValidationHasStarted()
    {
        var fake = new FakeRepublisher { Hold = new TaskCompletionSource() };
        var handler =
            new RevalidateWorkspaceCommandHandler([fake], NullLogger<RevalidateWorkspaceCommandHandler>.Instance);

        await handler.Handle(new ExecuteCommandParams { Command = RevalidateWorkspaceCommandHandler.CommandName },
            CancellationToken.None).WaitAsync(TimeSpan.FromSeconds(5), TestContext.Current.CancellationToken);

        await fake.Started.Task.WaitAsync(TimeSpan.FromSeconds(30), TestContext.Current.CancellationToken);
        Assert.False(fake.Finished);
        fake.Hold.SetResult();
    }

    private sealed class FakeRepublisher : IDiagnosticsRepublisher
    {
        public bool Called { get; private set; }

        public bool Throw { get; init; }

        /// <summary>When set, the republish does not end before the test completes it.</summary>
        public TaskCompletionSource? Hold { get; init; }

        public TaskCompletionSource Started { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public bool Finished { get; private set; }

        public async Task RepublishAllAsync(CancellationToken ct)
        {
            Called = true;
            Started.TrySetResult();
            if (Throw) throw new InvalidOperationException("boom");
            if (Hold is not null) await Hold.Task;
            Finished = true;
        }

        public Task ApplyGlobalSuppressionsAsync(CancellationToken ct)
        {
            return Task.CompletedTask;
        }
    }
}