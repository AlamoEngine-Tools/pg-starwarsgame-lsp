// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Persistence;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Persistence;
using PG.StarWarsGame.LSP.Server.Project;

namespace PG.StarWarsGame.LSP.Server;

/// <summary>
///     What the panels keep for a project between sessions (#381), each by the UI path of the element it
///     belongs to, so two elements never share one entry.
/// </summary>
public sealed record ViewState
{
    /// <summary>
    ///     Each pinned pick, by the UI path of its pill (<c>modBrowser/searchPlate/origin</c>). The values are
    ///     the client's stable ones: a project layer by its name, never by its rank.
    /// </summary>
    public Dictionary<string, List<string>> Pins { get; init; } = new(StringComparer.Ordinal);
}

public static class ViewStateDocument
{
    public const string TypeName = "aetswg.ViewState";

    public static readonly TypeVersion Version = TypeVersion.Of("aetswg", 1);

    public static readonly DocumentShapePin Shape = new(
        TypeName, Version, "a736d8ee780d447efdf6f2024bc9be153831cc8db52bd7ecd0410270d5d74e12");

    /// <summary>
    ///     The document's type with no steps: it was versioned from its first release, so there is no
    ///     unversioned form to adopt.
    /// </summary>
    public static readonly MigrationInventory Inventory = new([new TypeRegistration(TypeName, Version)], []);
}

public interface IViewStateStore
{
    ViewState Get();
    void Set(ViewState state);
}

public sealed class ViewStateStore : IViewStateStore
{
    private readonly SidecarStore<ViewState> _store;

    public ViewStateStore(
        IModProjectReloadService reloadService,
        IFileHelper fileHelper,
        ILogger<ViewStateStore> logger,
        IMessageCatalog messages)
    {
        _store = new SidecarStore<ViewState>(
            "settings/view.state.json", ViewStateDocument.TypeName, ViewStateDocument.Inventory,
            new AetswgSidecarLocator(reloadService), fileHelper, logger,
            () => new ViewState(), messages);
    }

    public ViewState Get()
    {
        return _store.Load().Value;
    }

    public void Set(ViewState state)
    {
        // A refused write is the newer-file case: the state stays in memory rather than overwriting a file
        // this build cannot read.
        _store.TrySave(state, out _);
    }
}