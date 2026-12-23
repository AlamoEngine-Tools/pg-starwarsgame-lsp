// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Core.Messages;

namespace PG.StarWarsGame.LSP.Server.Editing;

/// <summary>The composers by the editor they serve.</summary>
public sealed class EditBatchComposers(IEnumerable<IEditBatchComposer> composers)
{
    private readonly Dictionary<string, IEditBatchComposer> _byEditor =
        composers.ToDictionary(c => c.Editor, StringComparer.Ordinal);

    /// <summary>The composer for <paramref name="editor" />, or null when no editor of that name writes here.</summary>
    public IEditBatchComposer? For(string? editor)
    {
        return editor is not null && _byEditor.TryGetValue(editor, out var composer) ? composer : null;
    }
}

/// <summary>
///     <c>aet/validateEditBatch</c>: hands the batch to its editor's composer to be checked. A batch
///     from an editor nothing here writes for is a fault of the tool: the answer is the one general
///     text, and the log names the editor.
/// </summary>
public sealed class ValidateEditBatchHandler(
    EditBatchComposers composers,
    ILogger<ValidateEditBatchHandler> logger,
    IMessageCatalog messages)
    : IJsonRpcRequestHandler<ValidateEditBatchParams, ValidateEditBatchResult>
{
    public Task<ValidateEditBatchResult> Handle(ValidateEditBatchParams request, CancellationToken ct)
    {
        if (composers.For(request.Editor) is { } composer)
            return composer.ValidateAsync(request.Subject, request.Commands, ct);

        logger.LogWarning("A batch to check came from '{Editor}', an editor nothing here writes for", request.Editor);
        return Task.FromResult(new ValidateEditBatchResult([], messages.Format("Change_CouldNotBeApplied")));
    }
}

/// <summary>
///     <c>aet/applyEditBatch</c>: hands the batch to its editor's composer to be composed, and holds
///     what comes back to the one rule every editor shares - nothing is written below the project.
/// </summary>
public sealed class ApplyEditBatchHandler(
    EditBatchComposers composers,
    EditBatchLayerGuard layers,
    ILogger<ApplyEditBatchHandler> logger,
    IMessageCatalog messages)
    : IJsonRpcRequestHandler<ApplyEditBatchParams, ApplyEditBatchResult>
{
    public async Task<ApplyEditBatchResult> Handle(ApplyEditBatchParams request, CancellationToken ct)
    {
        if (composers.For(request.Editor) is not { } composer)
        {
            logger.LogWarning("A batch to apply came from '{Editor}', an editor nothing here writes for",
                request.Editor);
            return new ApplyEditBatchResult(false, Error: messages.Format("Change_CouldNotBeApplied"));
        }

        var result = await composer.ComposeAsync(request.Subject, request.Commands, ct);
        return result.Success && layers.Objection(result.Edit) is { } objection
            ? new ApplyEditBatchResult(false, Error: objection)
            : result;
    }
}