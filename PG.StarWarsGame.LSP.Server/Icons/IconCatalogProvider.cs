// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Frozen;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.Files.MTD.Services;
using PG.StarWarsGame.LSP.Assets.Icons;
using PG.StarWarsGame.LSP.Assets.Serialization;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Project;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Startup;

namespace PG.StarWarsGame.LSP.Server.Icons;

public interface IIconCatalogProvider : IIconRepackStatusProvider
{
    /// <summary>
    ///     The icon catalog for <paramref name="layers" />, highest precedence first, built on first
    ///     use and cached against the whole layer set.
    /// </summary>
    Task<IconCatalog> GetAsync(IReadOnlyList<IconLayer> layers, CancellationToken ct);

    /// <summary>Drops every cached catalog, so the next request re-reads from disk.</summary>
    void Invalidate();
}

/// <summary>
///     Builds and caches one <see cref="IconCatalog" /> per project root.
/// </summary>
/// <remarks>
///     <para>
///         Everything here is lazy on purpose. Assembling a catalog means decoding a 2048x2048 atlas
///         and every raw source image the project ships, and most editing sessions never open a
///         preview - so nothing is read until the first request asks for an icon. The baked baseline
///         sidecar is fetched once per game and shared across project roots, since it varies by the
///         game the project targets and by nothing else.
///     </para>
///     <para>
///         Keyed by project root rather than held as a single instance because one server hosts N
///         workspaces, each with its own mega texture and source folders.
///     </para>
/// </remarks>
public sealed class IconCatalogProvider : IIconCatalogProvider, ICacheStatisticsSource
{
    private static readonly FrozenSet<string> NoIcons = FrozenSet<string>.Empty;

    private readonly Dictionary<string, IconCatalog> _catalogs = new(StringComparer.OrdinalIgnoreCase);
    private readonly ILspConfigurationProvider _config;
    private readonly IFileHelper _fileHelper;

    // Held while a catalogue is built, which starts with the icon pack of the project's game: a
    // download. What only reads (the list of icons awaiting a repack) or only resets (Invalidate)
    // never takes it, or the diagnostics and every load of the project wait for that download.
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly ILogger<IconCatalogProvider> _logger;
    private readonly IMtdService _mtdFileService;
    private readonly IconPackLoader _packLoader;
    private readonly IBaselineBootstrapper _baselines;

    // The union of every built catalogue's icons awaiting a repack: one immutable set, replaced when a
    // catalogue is built and when the catalogues are dropped, and read without the gate.
    private FrozenSet<string> _awaitingRepack = NoIcons;
    private IconPack? _baseline;
    private TargetGame _baselineGame;

    // Raised by Invalidate. The catalogues belong to the generation in _held; a build that finds the
    // two apart drops what is held before it reads, and one that finds them apart when it is done
    // does not keep its catalogue.
    private int _generation;
    private int _held;

    public IconCatalogProvider(
        IconPackLoader packLoader,
        IMtdService mtdFileService,
        IFileHelper fileHelper,
        ILspConfigurationProvider config,
        ILogger<IconCatalogProvider> logger,
        IBaselineBootstrapper baselines)
    {
        _packLoader = packLoader;
        _mtdFileService = mtdFileService;
        _fileHelper = fileHelper;
        _config = config;
        _logger = logger;
        _baselines = baselines;
    }

    /// <summary>Catalogs built, one per layer set seen; each holds decoded icon bytes.</summary>
    public CacheStatistics Snapshot()
    {
        // Dropped by an Invalidate that could not take the gate: they go with the next build.
        var dropped = Volatile.Read(ref _generation) != Volatile.Read(ref _held);
        return new CacheStatistics("icon-catalogs", dropped ? 0 : _catalogs.Count);
    }

    public async Task<IconCatalog> GetAsync(IReadOnlyList<IconLayer> layers, CancellationToken ct)
    {
        // Every layer's root, in order: two workspaces that share a dependency still differ by
        // their leaf, and the same leaf with a reference added is a different catalog.
        var key = string.Join('|', layers.Select(l => l.RootPath));

        await _gate.WaitAsync(ct);
        try
        {
            var generation = DropIfInvalidated();
            if (_catalogs.TryGetValue(key, out var cached))
                return cached;

            // The pack sits beside the baseline of the project's game, so a project switched to the
            // other game reads the other pack.
            var game = _baselines.LoadedGame ?? TargetGame.FOC;
            if (_baseline is null || _baselineGame != game)
            {
                _baseline = await _packLoader.LoadAsync(_config.Current.BaselineSource.ForGame(game), ct);
                _baselineGame = game;
            }

            var catalog = IconCatalogLoader.Load(
                _fileHelper.FileSystem,
                _mtdFileService,
                layers,
                _baseline,
                _logger);

            // Dropped while it was built: the catalogue answers this request and is not kept, so the
            // next one reads the disk again.
            if (Volatile.Read(ref _generation) != generation)
                return catalog;

            _catalogs[key] = catalog;
            Volatile.Write(ref _awaitingRepack, AwaitingRepack(_catalogs.Values));
            // An Invalidate between the check and the write emptied the list first: empty it again.
            if (Volatile.Read(ref _generation) != generation)
                Volatile.Write(ref _awaitingRepack, NoIcons);
            return catalog;
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>
    ///     The union of every built catalog's stale icons.
    /// </summary>
    /// <remarks>
    ///     Reads only what has ALREADY been built - it never triggers a catalog build. Diagnostics
    ///     run on every keystroke, and decoding a mega texture on that path would be indefensible, so
    ///     the repack warning appears once something else (a preview) has warmed the catalog. That is
    ///     a deliberate trade: a late warning beats a stalled editor.
    ///     <para>
    ///         It does not wait for a build either. The set is built when a catalogue is and read
    ///         as it stands: taken under the gate, it waited for whatever build was in flight, and
    ///         that build starts with a download.
    ///     </para>
    /// </remarks>
    public IReadOnlySet<string> IconsAwaitingRepack => Volatile.Read(ref _awaitingRepack);

    /// <remarks>
    ///     Never waits: every load of the project calls it. With a build in flight the catalogues are
    ///     dropped by the next one, and the build in flight does not keep its own.
    /// </remarks>
    public void Invalidate()
    {
        Interlocked.Increment(ref _generation);
        Volatile.Write(ref _awaitingRepack, NoIcons);

        // The sidecar is deliberately KEPT: it tracks the baseline's game, which GetAsync checks
        // on every build, so a reload that leaves the game alone does not fetch it again.
        if (!_gate.Wait(0)) return;
        try
        {
            DropIfInvalidated();
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Under the gate: drops the catalogues of an older generation. Returns the generation now held.</summary>
    private int DropIfInvalidated()
    {
        var generation = Volatile.Read(ref _generation);
        if (_held == generation) return generation;

        _catalogs.Clear();
        Volatile.Write(ref _held, generation);
        return generation;
    }

    private static FrozenSet<string> AwaitingRepack(IEnumerable<IconCatalog> catalogs)
    {
        return catalogs.SelectMany(catalog => catalog.IconsAwaitingRepack)
            .ToFrozenSet(StringComparer.OrdinalIgnoreCase);
    }
}
