// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using JetBrains.Annotations;
using MediatR;
using OmniSharp.Extensions.JsonRpc;

namespace PG.StarWarsGame.LSP.Server;

[Method("aet/getViewState", Direction.ClientToServer)]
public sealed record GetViewStateParams : IRequest<ViewStateDto>;

/// <summary>Pins a pick at a UI path, or unpins it when no values are given.</summary>
[Method("aet/setViewPin", Direction.ClientToServer)]
public sealed record SetViewPinParams(string Path, IReadOnlyList<string>? Values) : IRequest<ViewStateDto>;

/// <summary>One pin. A list rather than a map on the wire, so no serializer recases a UI path used as a key.</summary>
[PublicAPI]
public sealed record ViewPinDto(string Path, IReadOnlyList<string> Values);

[PublicAPI]
public sealed record ViewStateDto(IReadOnlyList<ViewPinDto> Pins)
{
    public static ViewStateDto Of(ViewState state)
    {
        return new ViewStateDto(state.Pins
            .OrderBy(p => p.Key, StringComparer.Ordinal)
            .Select(p => new ViewPinDto(p.Key, p.Value))
            .ToList());
    }
}

public sealed class GetViewStateHandler(IViewStateStore store)
    : IJsonRpcRequestHandler<GetViewStateParams, ViewStateDto>
{
    public Task<ViewStateDto> Handle(GetViewStateParams request, CancellationToken ct)
    {
        return Task.FromResult(ViewStateDto.Of(store.Get()));
    }
}

public sealed class SetViewPinHandler(IViewStateStore store)
    : IJsonRpcRequestHandler<SetViewPinParams, ViewStateDto>
{
    public Task<ViewStateDto> Handle(SetViewPinParams request, CancellationToken ct)
    {
        // A blank path would file the pin under no element; it is the client's bug, not a state to keep.
        // l10n-exempt: a protocol misuse read by the maintainers, never by an author.
        if (string.IsNullOrWhiteSpace(request.Path))
            throw new ArgumentException("A pin needs the UI path of its element.", nameof(request));

        var current = store.Get();
        var pins = new Dictionary<string, List<string>>(current.Pins, StringComparer.Ordinal);
        if (request.Values is { Count: > 0 } values)
            pins[request.Path] = values.ToList();
        else
            pins.Remove(request.Path);

        var updated = current with { Pins = pins };
        store.Set(updated);
        return Task.FromResult(ViewStateDto.Of(updated));
    }
}