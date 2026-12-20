// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Project;
using PG.StarWarsGame.LSP.Story.Model;

namespace PG.StarWarsGame.LSP.Server.Story;

/// <summary>
///     Returns the campaign graph as it would look with the staged edit-mode batch applied, WITHOUT
///     writing to disk: the commands are composed onto an in-memory <see cref="WorkingTextSet" /> and
///     the campaign model is re-assembled reading each thread from that working copy (unchanged
///     threads fall back to buffer text). This lets the webview show structural edits - new/deleted/
///     renamed events, new prereq edges and their junctions - with the server doing the graph build,
///     so the client never re-implements it and the XML files stay untouched until Save.
/// </summary>
public sealed class PreviewStoryGraphHandler(
    IStoryModelService modelService,
    IDocumentTextSource textSource,
    ISchemaProvider schema,
    IFileHelper fileHelper,
    IModProjectReloadService reloadService,
    StoryCommandExecutor executor,
    IMessageCatalog messages)
    : IJsonRpcRequestHandler<PreviewStoryGraphParams, GetStoryGraphResult>
{
    public Task<GetStoryGraphResult> Handle(PreviewStoryGraphParams request, CancellationToken ct)
    {
        var baseModel = modelService.GetCampaignModel(request.Campaign, request.Faction);
        if (baseModel is null)
            return Task.FromResult(new GetStoryGraphResult([], [],
                messages.Format("StoryHandlers_CampaignWasNotFound", request.Campaign)));

        // No staged commands -> identical to the committed graph.
        if (request.Commands.Count == 0)
            return Task.FromResult(StoryGraphProjection.Project(
                baseModel, request.NameFilter, request.Branch, request.Lifecycle, request.ReachableFrom,
                request.PlotState, request.ReachableDirection, request.Scope,
                nameFilterMode: request.NameFilterMode));

        var texts = new WorkingTextSet(textSource);

        var (failedIndex, error) = executor.Compose(baseModel, request.Campaign, request.Commands, texts);
        if (error is not null)
            return Task.FromResult(new GetStoryGraphResult([], [],
                messages.Format("StoryHandlers_ChangeCanTBeStaged", (failedIndex ?? 0) + 1,
                    request.Commands.Count, error)));

        // Re-assemble the campaign over the composed working copy. The chain (campaign -> manifest ->
        // thread) comes from committed state; graph gestures only touch thread files, which the
        // reader serves from the working set (staged) or buffer (unchanged).
        var previewModel = new StoryCampaignAssembler(schema)
            .Assemble(request.Campaign, request.Faction, modelService.GetChainResult(), ReadThread);
        if (previewModel is null)
            return Task.FromResult(new GetStoryGraphResult([], [],
                messages.Format("StoryHandlers_CampaignCouldNotBeAssembled",
                    request.Campaign)));

        return Task.FromResult(StoryGraphProjection.Project(
            previewModel, request.NameFilter, request.Branch, request.Lifecycle, request.ReachableFrom,
            request.PlotState, request.ReachableDirection, request.Scope,
            nameFilterMode: request.NameFilterMode));

        (string Uri, string Text)? ReadThread(string xmlRelativePath)
        {
            return LayeredXml.Read(fileHelper, reloadService.LastWorkspaceConfig?.XmlDirectories ?? [],
                xmlRelativePath, (_, address) => texts.GetText(address)) is var (_, uri, text)
                ? (uri, text)
                : null;
        }
    }
}
