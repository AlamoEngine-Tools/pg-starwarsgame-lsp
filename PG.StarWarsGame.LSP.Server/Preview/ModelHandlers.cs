// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Assets.Models;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Preview;
using PG.StarWarsGame.LSP.Server.Icons;

namespace PG.StarWarsGame.LSP.Server.Preview;

/// <summary>
///     Serves one model as a glTF binary: resolves it, takes it from the preview cache or converts
///     it, and offers the bytes on the transfer channel. The reply names the transfer; it carries
///     no payload.
/// </summary>
public sealed class GetModelGlbHandler(
    IGameAssetResolver assets,
    IPreviewModelCache cache,
    IModelGlbConverter converter,
    IPreviewTransferChannel transfers,
    IMessageCatalog messages,
    ILogger<GetModelGlbHandler> logger)
    : IJsonRpcRequestHandler<GetModelGlbParams, GetModelGlbResult>
{
    public async Task<GetModelGlbResult> Handle(GetModelGlbParams request, CancellationToken cancellationToken)
    {
        var reference = PreviewModelReference.Normalise(request.ModelReference);
        if (string.IsNullOrEmpty(reference))
            return new GetModelGlbResult(null, [], messages.Format("PreviewHandlers_NoModelWasNamed"));

        try
        {
            // Not on the thread the request arrived on. A miss converts, which takes seconds on a
            // large model, and a model the background build has in hand is waited for; the cache
            // sees to it that the build's thread does not make that wait a slow one.
            var converted = await Task.Run(() => cache.GetOrConvert(
                PreviewModelReference.ModelPath(reference),
                [.. request.Animations.Select(name => (name, PreviewModelReference.ModelPath(name)))],
                converter.Convert, converter.Judge, request.Have), CancellationToken.None);

            if (converted is null)
                return new GetModelGlbResult(null, [],
                    messages.Format("PreviewHandlers_ModelWasNotFound", reference,
                        assets.Tiers.Explain(messages)));

            // Said on every request, a cache hit included: the notes are kept beside the entry.
            Say(reference, converted.Notes);

            // The client's copy stands: nothing is offered, so nothing is read or sent.
            if (request.Have is { Length: > 0 } have && have == converted.Key)
                return new GetModelGlbResult(null, converted.Animations, null, converted.Key);

            return new GetModelGlbResult(
                transfers.Offer("glb", converted.Length, converted.OpenPayload), converted.Animations, null,
                converted.Key);
        }
        catch (AloFormatException e)
        {
            // The reader is strict on purpose; a refusal names the chunk that did not add up, which is
            // far more use to the author than a half-drawn model would be.
            return new GetModelGlbResult(null, [],
                messages.Format("PreviewHandlers_CouldNotBeRead", reference, e.Message));
        }
        catch (Exception e)
        {
            logger.LogWarning(e, "Unexpected failure exporting {Model}", reference);
            return new GetModelGlbResult(null, [],
                messages.Format("PreviewHandlers_CouldNotBeExported", reference,
                    e.Message));
        }
    }

    /// <summary>Writes what the conversion said about the clips to the log, against this model's name.</summary>
    private void Say(string reference, IReadOnlyList<PreviewClipNote> notes)
    {
        foreach (var note in notes)
            switch (note.Kind)
            {
                case PreviewClipNoteKind.DiffersButPlays:
                    // Still worth saying: the clip will play, and the bones it moves may not be the
                    // ones it was authored to move.
                    logger.LogInformation(
                        "Animation {Animation} plays on {Model} across a differing skeleton: {Reason}",
                        note.Clip, reference, note.Reason);
                    break;
                case PreviewClipNoteKind.CannotPlay:
                    logger.LogInformation("Animation {Animation} cannot be played on {Model}: {Reason}",
                        note.Clip, reference, note.Reason);
                    break;
                default:
                    logger.LogInformation("Skipping animation {Animation}: {Reason}", note.Clip, note.Reason);
                    break;
            }
    }
}

/// <summary>Serves what is inside one model: bones, mesh bounds and proxies.</summary>
/// <remarks>
///     Everything here is read off the FILE rather than derived from what was exported. The glTF the
///     client holds has been rotated Z-up to Y-up and had its doubled-up bone/mesh nodes split apart,
///     so a matrix taken from it is not a matrix the author has ever seen.
/// </remarks>
public sealed class GetModelDetailHandler(
    IGameAssetResolver assets,
    IMessageCatalog messages,
    ILogger<GetModelDetailHandler> logger)
    : IJsonRpcRequestHandler<GetModelDetailParams, GetModelDetailResult>
{
    public Task<GetModelDetailResult> Handle(
        GetModelDetailParams request, CancellationToken cancellationToken)
    {
        var reference = PreviewModelReference.Normalise(request.ModelReference);
        if (string.IsNullOrEmpty(reference))
            return Task.FromResult(new GetModelDetailResult(null,
                messages.Format("PreviewHandlers_NoModelWasNamed")));

        var bytes = assets.Read(PreviewModelReference.ModelPath(reference));
        if (bytes is null)
            return Task.FromResult(new GetModelDetailResult(null,
                messages.Format("PreviewHandlers_ModelWasNotFound", reference,
                    assets.Tiers.Explain(messages))));

        try
        {
            // Geometry included: the mesh panel reports vertex and triangle counts per mesh, and
            // SkipGeometry would leave every one of them at zero.
            var model = AloModelReader.Read(bytes);

            return Task.FromResult(new GetModelDetailResult(PreviewModelDetail.From(reference, model)));
        }
        catch (AloFormatException e)
        {
            return Task.FromResult(new GetModelDetailResult(null,
                messages.Format("PreviewHandlers_CouldNotBeRead", reference, e.Message)));
        }
        catch (Exception e)
        {
            logger.LogWarning(e, "Unexpected failure reading detail for {Model}", reference);
            return Task.FromResult(new GetModelDetailResult(null,
                messages.Format("PreviewHandlers_CouldNotBeInspected", reference,
                    e.Message)));
        }
    }
}

/// <summary>Serves one page of one sub-mesh's vertices, faces or bone mapping.</summary>
/// <remarks>
///     Read fresh from the file on every request rather than cached. The alternative is holding a
///     parsed model per open preview for a table almost nobody opens, and the read is a few
///     milliseconds against a memory cost that would last as long as the panel does.
/// </remarks>
public sealed class GetSubMeshGeometryHandler(
    IGameAssetResolver assets,
    IMessageCatalog messages,
    ILogger<GetSubMeshGeometryHandler> logger)
    : IJsonRpcRequestHandler<GetSubMeshGeometryParams, GetSubMeshGeometryResult>
{
    public Task<GetSubMeshGeometryResult> Handle(
        GetSubMeshGeometryParams request, CancellationToken cancellationToken)
    {
        var reference = PreviewModelReference.Normalise(request.ModelReference);
        if (string.IsNullOrEmpty(reference))
            return Task.FromResult(new GetSubMeshGeometryResult(null,
                messages.Format("PreviewHandlers_NoModelWasNamed")));

        var bytes = assets.Read(PreviewModelReference.ModelPath(reference));
        if (bytes is null)
            return Task.FromResult(new GetSubMeshGeometryResult(null,
                messages.Format("PreviewHandlers_ModelWasNotFound", reference,
                    assets.Tiers.Explain(messages))));

        try
        {
            var model = AloModelReader.Read(bytes);

            return Task.FromResult(new GetSubMeshGeometryResult(PreviewSubMeshGeometry.From(
                reference, model, request.MeshIndex, request.SubMeshIndex, request.Table,
                request.Offset, request.Count, messages)));
        }
        catch (ArgumentOutOfRangeException e)
        {
            // The panel asked about something this model does not have - a stale request after a
            // reload, most likely. Its own words say which part did not add up.
            return Task.FromResult(new GetSubMeshGeometryResult(null, e.Message));
        }
        catch (AloFormatException e)
        {
            return Task.FromResult(new GetSubMeshGeometryResult(null,
                messages.Format("PreviewHandlers_CouldNotBeRead", reference, e.Message)));
        }
        catch (Exception e)
        {
            logger.LogWarning(e, "Unexpected failure reading geometry for {Model}", reference);
            return Task.FromResult(new GetSubMeshGeometryResult(null,
                messages.Format("PreviewHandlers_CouldNotBeInspected", reference,
                    e.Message)));
        }
    }
}

/// <summary>
///     Serves one texture's bytes, undecoded: resolves the name once and offers the file on the
///     transfer channel. The reply names the transfer and the format found; it carries no payload.
/// </summary>
public sealed class GetModelTextureHandler(
    IGameAssetResolver assets,
    IPreviewAssetFingerprints fingerprints,
    IFileHelper fileHelper,
    IPreviewTransferChannel transfers,
    IMessageCatalog messages,
    ILogger<GetModelTextureHandler> logger)
    : IJsonRpcRequestHandler<GetModelTextureParams, GetModelTextureResult>
{
    /// <summary>
    ///     Textures live here. A shader parameter names one without a path - or, in the shipped
    ///     particle systems, by the art machine's absolute path, of which the game keeps the file name
    ///     (<see cref="GameTextureName.FileName" />, #292).
    /// </summary>
    private const string TextureDirectory = "Data/Art/Textures/";

    /// <summary>The format an icon of a mega texture is served in: the resolver reads it as PNG.</summary>
    private const string IconFormat = "png";

    private readonly PreviewAssetOffer _offer = new(fingerprints, fileHelper, transfers, logger);

    public Task<GetModelTextureResult> Handle(
        GetModelTextureParams request, CancellationToken cancellationToken)
    {
        var name = GameTextureName.FileName(request.Name);
        if (string.IsNullOrEmpty(name))
            return Task.FromResult(new GetModelTextureResult(null, null,
                messages.Format("PreviewHandlers_NoTextureWasNamed")));

        // Resolved ONCE, by the game's texture lookup (#420). The location says the ACTUAL extension -
        // a .tga reference routinely resolves to a .dds - and the same location is what is read, where
        // this used to resolve the name a second time to read it. The client decodes by the bytes.
        // Where no file answers and the caller names an icon - an entry of the Mod Browser's list of
        // textures - the resolver's mega texture tier does (#498). A listed name with no install to read
        // it from is said as missing, with what the resolver could read from.
        var location = assets.LocateTexture(TextureDirectory + name)
                       ?? (request.MegaTexture ? assets.LocateIcon(name) : null);
        if (location is null || location.Tier == GameAssetTier.Shipped)
            return Task.FromResult(new GetModelTextureResult(null, null,
                messages.Format("PreviewHandlers_TextureWasNotFound", name,
                    UnsearchedTga(name) + assets.Tiers.Explain(messages))));

        return Task.FromResult(Serve(name, location, request.Have));
    }

    private GetModelTextureResult Serve(string name, GameAssetLocation location, string? have)
    {
        var format = location.Tier == GameAssetTier.MegaTexture
            ? IconFormat
            : Path.GetExtension(location.ResolvedPath).TrimStart('.').ToLowerInvariant();
        return _offer.Offer(name, location, format, have) is { } offered
            ? new GetModelTextureResult(format, offered.Transfer, null, offered.Version)
            : new GetModelTextureResult(null, null,
                messages.Format("PreviewHandlers_TextureResolvedButCouldNot", name));
    }

    /// <summary>
    ///     For a <c>.dds</c> name, the sentence that the <c>.tga</c> of its stem exists and is not what the
    ///     game opens (#420, FR-5); empty otherwise.
    /// </summary>
    private string UnsearchedTga(string name)
    {
        return GameTextureName.UnsearchedTga(name) is { } tga && assets.Locate(TextureDirectory + tga) is not null
            ? messages.Format("AssetFileExistence_GameDoesNotLookForTga", tga) + " "
            : string.Empty;
    }
}