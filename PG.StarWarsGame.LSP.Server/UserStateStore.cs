// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using JetBrains.Annotations;
using MediatR;
using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Persistence;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.Server;

/// <summary>
///     What follows the person across every project (#505), each by the UI path of the element it
///     belongs to: a comfortable dock width, the preview's room, the screen the encyclopedia is drawn for,
///     what a graph canvas draws behind its nodes, how the simulator plays a story.
/// </summary>
public sealed record UserState
{
    /// <summary>Each editor's dock width, by the UI path of the dock (<c>storyGraph/dock</c>).</summary>
    public Dictionary<string, DockSize> Docks { get; init; } = new(StringComparer.Ordinal);

    /// <summary>The preview's room, by the UI path of the preview.</summary>
    public Dictionary<string, PreviewRoom> Rooms { get; init; } = new(StringComparer.Ordinal);

    /// <summary>The encyclopedia's screen, by the UI path of its control.</summary>
    public Dictionary<string, EncyclopediaScreen> Screens { get; init; } = new(StringComparer.Ordinal);

    /// <summary>A graph canvas's view, by the UI path of the canvas (<c>storyGraph/canvas</c>).</summary>
    public Dictionary<string, CanvasView> Canvases { get; init; } = new(StringComparer.Ordinal);

    /// <summary>The story simulator's speed and lenses, by its UI path (<c>storyGraph/simulation</c>).</summary>
    public Dictionary<string, SimulationView> Simulations { get; init; } = new(StringComparer.Ordinal);

    /// <summary>
    ///     Each preview page's layout as the person arranged it (#347), by the UI path of the page
    ///     (<see cref="ModBrowser.TileLayoutKeys" />). A page with none here gets its default.
    /// </summary>
    public Dictionary<string, TileLayout> Layouts { get; init; } = new(StringComparer.Ordinal);
}

public static class UserStateDocument
{
    public const string TypeName = "aetswg.UserState";

    public static readonly TypeVersion Version = TypeVersion.Of("aetswg", 1);

    public static readonly DocumentShapePin Shape = new(
        TypeName, Version, "7d5faecfa20d0d00a433890f8f07c53c51c370fd4263fc865aa3a5aad5e148d1");

    /// <summary>
    ///     The document and the data objects it holds. No steps: it was versioned from its first
    ///     release; the values it replaces are carried over by the client, which held them.
    /// </summary>
    public static readonly MigrationInventory Inventory =
        new([new TypeRegistration(TypeName, Version, typeof(UserState)), .. ViewDataObjects.All], []);
}

public interface IUserStateStore
{
    /// <summary>The document as its file holds it now - another server may have written it since.</summary>
    UserState Get();

    /// <summary>
    ///     Applies <paramref name="update" /> to the document as its file holds it now, writes it, and
    ///     returns what it holds afterwards.
    /// </summary>
    /// <exception cref="InvalidOperationException">
    ///     The write was refused - the file is newer than this build - or failed. The client must not
    ///     take a refused write for a kept one: it would stop keeping the value itself.
    /// </exception>
    UserState Update(Func<UserState, UserState> update);
}

/// <summary>
///     The user state document, <c>~/.aetswg/settings/user.state.json</c>.
///     <para>
///         One server runs per open project and every one of them writes this file, so a read goes to
///         the file every time and a write re-reads it under the cross-process lock first: one
///         project's write never drops what another wrote since.
///     </para>
/// </summary>
public sealed class UserStateStore : IUserStateStore
{
    private readonly SidecarStore<UserState> _store;

    /// <summary>A store for the user whose home directory is <paramref name="homeDirectory" />.</summary>
    public UserStateStore(
        string homeDirectory,
        IFileHelper fileHelper,
        ICrossProcessLock crossProcessLock,
        ILogger<UserStateStore> logger,
        IMessageCatalog messages)
    {
        var path = fileHelper.FileSystem.Path.Combine(homeDirectory, ".aetswg", "settings", "user.state.json");
        _store = new SidecarStore<UserState>(
            "user.state.json", UserStateDocument.TypeName, UserStateDocument.Inventory, new FixedLocator(path),
            fileHelper, logger, () => new UserState(), messages, crossProcessLock);
    }

    public UserState Get()
    {
        return _store.Reload().Value;
    }

    public UserState Update(Func<UserState, UserState> update)
    {
        if (!_store.Update(update, out var error)) throw new InvalidOperationException(error);
        return _store.Load().Value;
    }

    private sealed class FixedLocator(string path) : ISidecarLocator
    {
        public string TryLocate(string fileName)
        {
            return path;
        }
    }
}

[Method("aet/getUserState", Direction.ClientToServer)]
public sealed record GetUserStateParams : IRequest<UserStateDto>;

/// <summary>Keeps one element's state at its UI path, or removes it when no value is given. At most one value.</summary>
[Method("aet/setUserEntry", Direction.ClientToServer)]
public sealed record SetUserEntryParams(
    string Path,
    DockSize? Dock,
    PreviewRoom? Room,
    EncyclopediaScreen? Screen,
    CanvasView? Canvas = null,
    SimulationView? Simulation = null) : IRequest<UserStateDto>;

[PublicAPI]
public sealed record UserStateDto(
    IReadOnlyList<ViewEntryDto<DockSize>> Docks,
    IReadOnlyList<ViewEntryDto<PreviewRoom>> Rooms,
    IReadOnlyList<ViewEntryDto<EncyclopediaScreen>> Screens,
    IReadOnlyList<ViewEntryDto<CanvasView>> Canvases,
    IReadOnlyList<ViewEntryDto<SimulationView>> Simulations)
{
    public static UserStateDto Of(UserState state)
    {
        return new UserStateDto(
            ViewStateDto.Entries(state.Docks), ViewStateDto.Entries(state.Rooms), ViewStateDto.Entries(state.Screens),
            ViewStateDto.Entries(state.Canvases), ViewStateDto.Entries(state.Simulations));
    }
}

public sealed class GetUserStateHandler(IUserStateStore store)
    : IJsonRpcRequestHandler<GetUserStateParams, UserStateDto>
{
    public Task<UserStateDto> Handle(GetUserStateParams request, CancellationToken ct)
    {
        return Task.FromResult(UserStateDto.Of(store.Get()));
    }
}

public sealed class SetUserEntryHandler(IUserStateStore store)
    : IJsonRpcRequestHandler<SetUserEntryParams, UserStateDto>
{
    public Task<UserStateDto> Handle(SetUserEntryParams request, CancellationToken ct)
    {
        ViewEntries.RequirePath(request.Path);
        ViewEntries.RequireAtMostOne(request.Dock, request.Room, request.Screen, request.Canvas,
            request.Simulation);

        var path = request.Path;
        var updated = store.Update(current => current with
        {
            Docks = ViewEntries.Put(current.Docks, path, request.Dock),
            Rooms = ViewEntries.Put(current.Rooms, path, request.Room),
            Screens = ViewEntries.Put(current.Screens, path, request.Screen),
            Canvases = ViewEntries.Put(current.Canvases, path, request.Canvas),
            Simulations = ViewEntries.Put(current.Simulations, path, request.Simulation)
        });
        return Task.FromResult(UserStateDto.Of(updated));
    }
}