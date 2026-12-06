// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using JetBrains.Annotations;
using MediatR;
using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.Server;

/// <summary>Reads the project's view state: the personal document when <see cref="Local" />, else the shared one.</summary>
[Method("aet/getViewState", Direction.ClientToServer)]
public sealed record GetViewStateParams : IRequest<ViewStateDto>
{
    public bool Local { get; init; }
}

/// <summary>Pins a pick at a UI path, or unpins it when no values are given.</summary>
[Method("aet/setViewPin", Direction.ClientToServer)]
public sealed record SetViewPinParams(string Path, IReadOnlyList<string>? Values, bool Local = false)
    : IRequest<ViewStateDto>;

/// <summary>
///     Keeps one element's state at its UI path, or removes it when no value is given. At most one value:
///     a path belongs to one element, and an element keeps one kind of state.
/// </summary>
[Method("aet/setViewEntry", Direction.ClientToServer)]
public sealed record SetViewEntryParams(
    bool Local,
    string Path,
    DialogPlacement? Dialog,
    WeaponBench? WeaponBench,
    PreviewFaction? Faction) : IRequest<ViewStateDto>;

/// <summary>One pin. A list rather than a map on the wire, so no serializer recases a UI path used as a key.</summary>
[PublicAPI]
public sealed record ViewPinDto(string Path, IReadOnlyList<string> Values);

/// <summary>One element's state at its UI path. A list entry for the same reason as <see cref="ViewPinDto" />.</summary>
[PublicAPI]
public sealed record ViewEntryDto<T>(string Path, T Value);

[PublicAPI]
public sealed record ViewStateDto(
    IReadOnlyList<ViewPinDto> Pins,
    IReadOnlyList<ViewEntryDto<DialogPlacement>> Dialogs,
    IReadOnlyList<ViewEntryDto<WeaponBench>> WeaponBenches,
    IReadOnlyList<ViewEntryDto<PreviewFaction>> Factions)
{
    public static ViewStateDto Of(ViewState state)
    {
        return new ViewStateDto(
            state.Pins.OrderBy(p => p.Key, StringComparer.Ordinal)
                .Select(p => new ViewPinDto(p.Key, p.Value)).ToList(),
            Entries(state.Dialogs), Entries(state.WeaponBenches), Entries(state.Factions));
    }

    internal static List<ViewEntryDto<T>> Entries<T>(Dictionary<string, T> byPath)
    {
        return byPath.OrderBy(p => p.Key, StringComparer.Ordinal)
            .Select(p => new ViewEntryDto<T>(p.Key, p.Value)).ToList();
    }
}

public sealed class GetViewStateHandler(IViewStateStore store)
    : IJsonRpcRequestHandler<GetViewStateParams, ViewStateDto>
{
    public Task<ViewStateDto> Handle(GetViewStateParams request, CancellationToken ct)
    {
        return Task.FromResult(ViewStateDto.Of(store.Get(request.Local)));
    }
}

public sealed class SetViewPinHandler(IViewStateStore store)
    : IJsonRpcRequestHandler<SetViewPinParams, ViewStateDto>
{
    public Task<ViewStateDto> Handle(SetViewPinParams request, CancellationToken ct)
    {
        ViewEntries.RequirePath(request.Path);

        var updated = store.Update(request.Local, current =>
        {
            var pins = new Dictionary<string, List<string>>(current.Pins, StringComparer.Ordinal);
            if (request.Values is { Count: > 0 } values)
                pins[request.Path] = values.ToList();
            else
                pins.Remove(request.Path);
            return current with { Pins = pins };
        });
        return Task.FromResult(ViewStateDto.Of(updated));
    }
}

public sealed class SetViewEntryHandler(IViewStateStore store)
    : IJsonRpcRequestHandler<SetViewEntryParams, ViewStateDto>
{
    public Task<ViewStateDto> Handle(SetViewEntryParams request, CancellationToken ct)
    {
        ViewEntries.RequirePath(request.Path);
        ViewEntries.RequireAtMostOne(request.Dialog, request.WeaponBench, request.Faction);

        var path = request.Path;
        var updated = store.Update(request.Local, current => current with
        {
            Dialogs = ViewEntries.Put(current.Dialogs, path, request.Dialog),
            WeaponBenches = ViewEntries.Put(current.WeaponBenches, path, request.WeaponBench),
            Factions = ViewEntries.Put(current.Factions, path, request.Faction)
        });
        return Task.FromResult(ViewStateDto.Of(updated));
    }
}

/// <summary>The checks and the put every entry request shares, the user state's included.</summary>
internal static class ViewEntries
{
    public static void RequirePath(string path)
    {
        // A blank path would file the state under no element; it is the client's bug, not a state to keep.
        // l10n-exempt: a protocol misuse read by the maintainers, never by an author.
        if (string.IsNullOrWhiteSpace(path))
            // ReSharper disable once LocalizableElement - a protocol misuse, read by the maintainers
            throw new ArgumentException("An entry needs the UI path of its element.", nameof(path));
    }

    public static void RequireAtMostOne(params object?[] values)
    {
        // l10n-exempt: a protocol misuse read by the maintainers, never by an author.
        if (values.Count(v => v is not null) > 1)
            // ReSharper disable once LocalizableElement - a protocol misuse, read by the maintainers
            throw new ArgumentException("An entry holds one value: one element keeps one kind of state.",
                nameof(values));
    }

    /// <summary>
    ///     The map with <paramref name="value" /> at <paramref name="path" />, or without anything there
    ///     when it is null - which also clears a value of another kind left at that path.
    /// </summary>
    public static Dictionary<string, T> Put<T>(Dictionary<string, T> byPath, string path, T? value) where T : class
    {
        var next = new Dictionary<string, T>(byPath, StringComparer.Ordinal);
        if (value is null)
            next.Remove(path);
        else
            next[path] = value;
        return next;
    }
}
