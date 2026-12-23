// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using MediatR;
using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol.Client.Capabilities;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using OmniSharp.Extensions.LanguageServer.Protocol.Workspace;
using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Xml.Commands;

/// <summary>
///     Backs "EaWEdit: Re-validate Workspace". Refreshes every language's diagnostics, which is what
///     the command has always claimed to do - it depended on the XML revalidator alone, from when
///     XML was the only language that published diagnostics.
/// </summary>
public sealed class RevalidateWorkspaceCommandHandler : ExecuteCommandHandlerBase
{
    public const string CommandName = "aet-eaw-edit.lsp.revalidateWorkspace";

    private readonly ILogger<RevalidateWorkspaceCommandHandler> _logger;
    private readonly IEnumerable<IDiagnosticsRepublisher> _republishers;

    public RevalidateWorkspaceCommandHandler(
        IEnumerable<IDiagnosticsRepublisher> republishers,
        ILogger<RevalidateWorkspaceCommandHandler> logger)
    {
        _republishers = republishers;
        _logger = logger;
    }

    public async Task ExecuteAsync(CancellationToken ct)
    {
        // One language failing is not a reason to abandon the sweep: the user asked for a refresh,
        // and a partial one beats leaving the rest of the workspace stale as well.
        foreach (var republisher in _republishers)
            try
            {
                await republisher.RepublishAllAsync(ct);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "{Cmd}: {Publisher} failed to revalidate",
                    CommandName, republisher.GetType().Name);
            }
    }

    /// <remarks>
    ///     Answered once the validation has started. It takes 11 s on the base game and 83 s on a large
    ///     mod (measured), it shows its own progress, and the request that started it was held for all of
    ///     it. Not on the request's token either: that one ends with this answer.
    /// </remarks>
    public override Task<Unit> Handle(ExecuteCommandParams request, CancellationToken ct)
    {
        _ = Task.Run(() => ExecuteAsync(CancellationToken.None), CancellationToken.None);
        return Unit.Task;
    }

    protected override ExecuteCommandRegistrationOptions CreateRegistrationOptions(
        ExecuteCommandCapability capability, ClientCapabilities clientCapabilities)
    {
        return new ExecuteCommandRegistrationOptions { Commands = new Container<string>(CommandName) };
    }
}
