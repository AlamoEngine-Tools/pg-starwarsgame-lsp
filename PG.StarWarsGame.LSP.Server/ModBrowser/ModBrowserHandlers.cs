// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Concurrent;
using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Assets.Models;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.ModBrowser.Pages;
using PG.StarWarsGame.LSP.Server.Persistence;
using PG.StarWarsGame.LSP.Xml;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     Serves an outline's pages with their counts, the project's layers (#270) and the outlines
///     there are (#383).
/// </summary>
public sealed class GetSymbolOutlineHandler(
    ModBrowserOutlines outlines,
    IProjectLayerMap layers)
    : IJsonRpcRequestHandler<GetSymbolOutlineParams, GetSymbolOutlineResult>
{
    public Task<GetSymbolOutlineResult> Handle(GetSymbolOutlineParams request, CancellationToken cancellationToken)
    {
        return Task.FromResult(new GetSymbolOutlineResult(outlines.Pages(request.Outline),
            [.. layers.Layers.Select(l => new SymbolLayer(l.Rank, l.Name))]) { Outlines = outlines.Keys });
    }
}

/// <summary>Serves one page of entries, or one relation of an entry, filtered and paged (#270).</summary>
public sealed class GetSymbolPageHandler(ModBrowserOutlines outlines)
    : IJsonRpcRequestHandler<GetSymbolPageParams, GetSymbolPageResult>
{
    public Task<GetSymbolPageResult> Handle(GetSymbolPageParams request, CancellationToken cancellationToken)
    {
        return Task.FromResult(outlines.Page(request));
    }
}

/// <summary>Serves one entry, opened: its row and its relations, counted (#270).</summary>
public sealed class GetSymbolNodeHandler(ModBrowserOutlines outlines)
    : IJsonRpcRequestHandler<GetSymbolNodeParams, GetSymbolNodeResult>
{
    public Task<GetSymbolNodeResult> Handle(GetSymbolNodeParams request, CancellationToken cancellationToken)
    {
        return Task.FromResult(outlines.Node(request.Page, request.Id, request.Path));
    }
}

/// <summary>Serves one entry's preview: the tiles its type's adapter lists (#270).</summary>
public sealed class GetSymbolPreviewHandler(
    IGameIndexService index,
    ISchemaProvider schema,
    IVariantTagSource tags,
    IGameAssetResolver assets,
    IFileHelper fileHelper,
    IDocumentTextSource texts,
    IXmlDiagnosticsCollector diagnostics,
    ILspConfigurationProvider config,
    IEnumerable<IScriptLoaders> scriptLoaders,
    ModBrowserOutlines outlines,
    IUserStateStore userState)
    : IJsonRpcRequestHandler<GetSymbolPreviewParams, GetSymbolPreviewResult>
{
    public Task<GetSymbolPreviewResult> Handle(GetSymbolPreviewParams request, CancellationToken cancellationToken)
    {
        // The person's layouts, read once for this preview: another project's server may have saved one since.
        var layouts = userState.Get().Layouts;

        // A source with a page of its own for the entry answers; every other entry is the index's,
        // previewed by the adapter of its type.
        if (outlines.Preview(request.Page, request.Id, Saved) is { } own) return Task.FromResult(own);

        return Task.FromResult(CurrentPreviews.Of(index.Current, schema, tags, assets, fileHelper, texts, diagnostics,
                scriptLoaders, Saved, config.Current.Locale)
            .Preview(request.Page, request.Id));

        TileLayout? Saved(string page)
        {
            return layouts.GetValueOrDefault(TileLayoutKeys.Of(page));
        }
    }
}

/// <summary>Fills one tile of an entry's page that the page answered pending: its problems.</summary>
public sealed class GetSymbolPreviewTileHandler(
    IGameIndexService index,
    ISchemaProvider schema,
    IVariantTagSource tags,
    IGameAssetResolver assets,
    IFileHelper fileHelper,
    IDocumentTextSource texts,
    IXmlDiagnosticsCollector diagnostics,
    ILspConfigurationProvider config,
    IEnumerable<IScriptLoaders> scriptLoaders)
    : IJsonRpcRequestHandler<GetSymbolPreviewTileParams, GetSymbolPreviewTileResult>
{
    public Task<GetSymbolPreviewTileResult> Handle(GetSymbolPreviewTileParams request,
        CancellationToken cancellationToken)
    {
        var previews = CurrentPreviews.Of(index.Current, schema, tags, assets, fileHelper, texts, diagnostics,
            scriptLoaders, null, config.Current.Locale);
        return Task.FromResult(new GetSymbolPreviewTileResult(previews.Tile(request.Page, request.Id, request.Tile)));
    }
}

/// <summary>The entries' pages over the index as it stands: what a page and each of its tiles are built from.</summary>
internal static class CurrentPreviews
{
    public static SymbolPreviews Of(
        GameIndex current,
        ISchemaProvider schema,
        IVariantTagSource tags,
        IGameAssetResolver assets,
        IFileHelper fileHelper,
        IDocumentTextSource texts,
        IXmlDiagnosticsCollector diagnostics,
        IEnumerable<IScriptLoaders> scriptLoaders,
        Func<string, TileLayout?>? saved,
        string locale)
    {
        var catalog = SymbolCatalog.For(current, assets.Names, schema);
        var relations = new SymbolRelations(current, schema, tags, catalog, assets.Names,
            ModelProxies.For(current, assets),
            EntryFiles.For(assets, fileHelper), script => scriptLoaders.SelectMany(l => l.LoadersOf(script)),
            EntryFiles.InMegaTexture(assets));
        return new SymbolPreviews(current, relations, tags, texts, diagnostics, fileHelper.FileSystem,
            ModelProxies.BonesFor(current, assets), schema, saved, locale);
    }
}

/// <summary>Where a preview page's layout is kept in the user state (#347): one per page definition.</summary>
public static class TileLayoutKeys
{
    /// <summary>The UI path of the page <paramref name="page" />'s layout.</summary>
    public static string Of(string page)
    {
        return "modBrowser/preview/" + page;
    }
}

/// <summary>Keeps a person's layout of a preview page, or resets the page to its default (#347).</summary>
public sealed class SetTileLayoutHandler(IUserStateStore userState)
    : IJsonRpcRequestHandler<SetTileLayoutParams, SetTileLayoutResult>
{
    public Task<SetTileLayoutResult> Handle(SetTileLayoutParams request, CancellationToken cancellationToken)
    {
        var page = PreviewPages.ById(request.Page)
                   // l10n-exempt: a protocol misuse read by the maintainers, never by an author.
                   // ReSharper disable once LocalizableElement - a protocol misuse, read by the maintainers
                   ?? throw new ArgumentException($"No preview page is named '{request.Page}'.", nameof(request));
        var key = TileLayoutKeys.Of(page.Id);

        var updated = userState.Update(current =>
        {
            // Checked against what the file holds now, under the write lock: a removed tile the saved
            // layout still holds may stay.
            if (request.Layout is { } layout)
                TileLayouts.Validate(page, current.Layouts.GetValueOrDefault(key), layout);
            return current with { Layouts = ViewEntries.Put(current.Layouts, key, request.Layout) };
        });

        var merged = TileLayouts.Merge(page, updated.Layouts.GetValueOrDefault(key));
        return Task.FromResult(new SetTileLayoutResult(merged.Layout, merged.NewTiles));
    }
}

/// <summary>
///     The file on disk an entry is: a script's document, or an asset where the asset resolver finds
///     it loose - in the project, or in the game's folder. One the resolver finds only inside an
///     archive, in the game's listing alone or in a mega texture has no file of its own.
/// </summary>
internal static class EntryFiles
{
    public static Func<string, string?> For(IGameAssetResolver assets, IFileHelper fileHelper)
    {
        // The resolver joins its roots and their contents with either separator; the path is handed
        // to the host's file manager, so it is made one clean path of the file system's own.
        return id => id.StartsWith("file:", StringComparison.OrdinalIgnoreCase)
            ? fileHelper.FileUriToPath(id)
            : assets.Locate(id) is { IsFile: true } location
                ? fileHelper.FileSystem.Path.GetFullPath(location.ResolvedPath)
                : null;
    }

    /// <summary>
    ///     Whether an entry is an icon a mega texture packs: a bare name, as a <c>.mtd</c> records its icons,
    ///     that the resolver locates as one. A path is a file, whatever it ends in.
    /// </summary>
    public static Func<string, bool> InMegaTexture(IGameAssetResolver assets)
    {
        return id => !id.Contains('/') && assets.LocateIcon(id) is not null;
    }
}

/// <summary>
///     The proxy names inside a model file: from the catalog scan where it saw the model, otherwise
///     read once per model and index, when it is first opened.
/// </summary>
internal static class ModelProxies
{
    public static Func<string, IReadOnlyList<string>> For(GameIndex index, IGameAssetResolver assets)
    {
        var read = Reads(index, assets);
        return path => index.ModelProxies.TryGetValue(ModelBoneKey.From(path), out var scanned)
            ? scanned
            : read(path).Proxies;
    }

    /// <summary>
    ///     The bones of a model's own skeleton, from the same one read as its proxies; null for a
    ///     model that cannot be read.
    /// </summary>
    public static Func<string, int?> BonesFor(GameIndex index, IGameAssetResolver assets)
    {
        var read = Reads(index, assets);
        return path => read(path).Bones;
    }

    private static Func<string, ModelRead> Reads(GameIndex index, IGameAssetResolver assets)
    {
        var read = index.Derived("modelReads", _ => new ConcurrentDictionary<string, ModelRead>(
            StringComparer.OrdinalIgnoreCase));
        return path => read.GetOrAdd(path, p => Read(assets.Read(p)));
    }

    private static ModelRead Read(byte[]? bytes)
    {
        if (bytes is null || AloFile.Classify(bytes) != AloFileKind.Model) return new ModelRead([], null);
        try
        {
            var model = AloModelReader.Read(bytes);
            return new ModelRead([.. model.Proxies.Select(p => p.Name)], model.Bones.Count);
        }
        catch
        {
            // A model that cannot be read names no particle systems that can be shown;
            // ModelFileFormat is the diagnostic that owns "this .alo is not readable".
            return new ModelRead([], null);
        }
    }

    private sealed record ModelRead(IReadOnlyList<string> Proxies, int? Bones);
}