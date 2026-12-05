// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Server.Preview;

/// <summary>
///     What an SFX event plays (#499): its effective object - presets copied as the engine copies them -
///     read into the sample lists, the text keys and the play switches the sound player needs.
/// </summary>
public sealed class GetSfxEventHandler(
    IGameIndexService indexService,
    ISchemaProvider schema,
    IVariantTagSource tagSource,
    IMessageCatalog messages)
    : IJsonRpcRequestHandler<GetSfxEventParams, GetSfxEventResult>
{
    /// <summary>The type an SFX event is, in the index and the schema.</summary>
    public const string SfxEventType = "SFXEvent";

    public Task<GetSfxEventResult> Handle(GetSfxEventParams request, CancellationToken cancellationToken)
    {
        var index = indexService.Current;
        var effective = new EffectiveObjectResolver(index, schema, tagSource).Resolve(request.Name, SfxEventType);

        // A shipped event the baseline names but holds no tags of is not known; an event of the project
        // or a dependency always is, an empty one included.
        var known = effective.Tags.Length > 0
                    || (index.WorkspaceDefinitions.TryGetValue(effective.ObjectId, out var defined)
                        && defined.Any(d => string.Equals(d.TypeName, SfxEventType,
                            StringComparison.OrdinalIgnoreCase)));
        return Task.FromResult(SfxEventPlayList.From(effective, known, messages, index.Localisation));
    }
}