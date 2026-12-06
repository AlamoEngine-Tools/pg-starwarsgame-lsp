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
///     What the panels keep for a project between sessions (#381, #505), each by the UI path of the
///     element it belongs to, so two elements never share one entry.
///     <para>
///         One shape for both project tiers: the shared document in <c>settings/</c>, part of the
///         mod's version control, and the personal one in <c>local/</c>, which the generated
///         <c>.gitignore</c> keeps out of it. Which tier an element's state goes to is the client's
///         call, made once per element.
///     </para>
/// </summary>
public sealed record ViewState
{
    /// <summary>
    ///     Each pinned pick, by the UI path of its pill (<c>modBrowser/searchPlate/origin</c>). The values are
    ///     the client's stable ones: a project layer by its name, never by its rank.
    /// </summary>
    public Dictionary<string, List<string>> Pins { get; init; } = new(StringComparer.Ordinal);

    /// <summary>Where each dialog was last placed, by the UI path of the dialog.</summary>
    public Dictionary<string, DialogPlacement> Dialogs { get; init; } = new(StringComparer.Ordinal);

    /// <summary>The preview's weapon bench, by the UI path of the panel.</summary>
    public Dictionary<string, WeaponBench> WeaponBenches { get; init; } = new(StringComparer.Ordinal);

    /// <summary>The preview's faction or custom colour, by the UI path of its control.</summary>
    public Dictionary<string, PreviewFaction> Factions { get; init; } = new(StringComparer.Ordinal);
}

public static class ViewStateDocument
{
    public const string TypeName = "aetswg.ViewState";

    /// <summary>
    ///     1.1.0 added the dialogs, weapon benches and factions. A 1.0.0 file holds pins only and has
    ///     the same shape otherwise, so no step reads it: it loads as it is.
    /// </summary>
    public static readonly TypeVersion Version = TypeVersion.Of("aetswg", 1, 1);

    public static readonly DocumentShapePin Shape = new(
        TypeName, Version, "5df324758f64e30b41e3bc000b356e98783ee54bb3174640ef173721b0046189");

    /// <summary>
    ///     The document's type with no steps: it was versioned from its first release, so there is no
    ///     unversioned form to adopt. Registers the data objects it holds, so each is stamped when
    ///     written and placed by its own version when read.
    /// </summary>
    public static readonly MigrationInventory Inventory =
        new([new TypeRegistration(TypeName, Version, typeof(ViewState)), .. ViewDataObjects.All], []);
}

public interface IViewStateStore
{
    /// <summary>The project's view state: the personal document when <paramref name="local" />, else the shared one.</summary>
    ViewState Get(bool local = false);

    /// <summary>
    ///     Applies <paramref name="update" /> to the document as its file holds it now, writes it, and
    ///     returns what it holds afterwards.
    /// </summary>
    /// <exception cref="InvalidOperationException">
    ///     The write was refused - the file is newer than this build - or failed. The client must not
    ///     take a refused write for a kept one: it would stop keeping the value itself.
    /// </exception>
    ViewState Update(bool local, Func<ViewState, ViewState> update);
}

public sealed class ViewStateStore : IViewStateStore
{
    private readonly SidecarStore<ViewState> _local;
    private readonly SidecarStore<ViewState> _shared;

    public ViewStateStore(
        IModProjectReloadService reloadService,
        IFileHelper fileHelper,
        ILogger<ViewStateStore> logger,
        IMessageCatalog messages,
        ICrossProcessLock crossProcessLock)
    {
        var locator = new AetswgSidecarLocator(reloadService);
        _shared = Store("settings/view.state.json");
        _local = Store("local/view.state.json");
        return;

        // Two windows on one project run two servers, so even a project's file has more than one writer.
        SidecarStore<ViewState> Store(string fileName)
        {
            return new SidecarStore<ViewState>(
                fileName, ViewStateDocument.TypeName, ViewStateDocument.Inventory, locator, fileHelper, logger,
                () => new ViewState(), messages, crossProcessLock);
        }
    }

    public ViewState Get(bool local = false)
    {
        return (local ? _local : _shared).Load().Value;
    }

    public ViewState Update(bool local, Func<ViewState, ViewState> update)
    {
        var store = local ? _local : _shared;
        if (!store.Update(update, out var error)) throw new InvalidOperationException(error);
        return store.Load().Value;
    }
}