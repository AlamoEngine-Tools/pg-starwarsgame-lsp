// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Server.Preview;

/// <summary>
///     A sound's bytes (#499), by the path the Mod Browser lists it under: a loose file or an archive
///     entry, undecoded. The webview's audio decoder reads them, so the facts the player shows are the
///     decoder's.
/// </summary>
public sealed class GetSoundHandler(
    IGameAssetResolver assets,
    IPreviewAssetFingerprints fingerprints,
    IFileHelper fileHelper,
    IPreviewTransferChannel transfers,
    IMessageCatalog messages,
    ILogger<GetSoundHandler> logger)
    : IJsonRpcRequestHandler<GetSoundParams, GetSoundResult>
{
    private readonly PreviewAssetOffer _offer = new(fingerprints, fileHelper, transfers, logger);

    public Task<GetSoundResult> Handle(GetSoundParams request, CancellationToken cancellationToken)
    {
        // A listed name with no install to read it from is said as missing, with what the resolver
        // could read from.
        var location = assets.Locate(request.Path);
        if (location is null || location.Tier == GameAssetTier.Shipped)
            return Task.FromResult(new GetSoundResult(null, null,
                messages.Format("PreviewHandlers_SoundWasNotFound", request.Path, assets.Tiers.Explain(messages))));

        var format = Path.GetExtension(location.ResolvedPath).TrimStart('.').ToLowerInvariant();
        return Task.FromResult(_offer.Offer(request.Path, location, format, request.Have) is { } offered
            ? new GetSoundResult(format, offered.Transfer, null, offered.Version)
            : new GetSoundResult(null, null,
                messages.Format("PreviewHandlers_SoundResolvedButCouldNot", request.Path)));
    }
}