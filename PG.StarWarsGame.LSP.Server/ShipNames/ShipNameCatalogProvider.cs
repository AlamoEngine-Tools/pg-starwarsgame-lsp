// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Assets.ShipNames;

namespace PG.StarWarsGame.LSP.Server.ShipNames;

/// <summary>
///     Supplies the ship-name pools for a project, caching them against the wiring they were built
///     from.
/// </summary>
public interface IShipNameCatalogProvider
{
    /// <summary>
    ///     The catalog for <paramref name="rawTagValue" /> - GameConstants' <c>ShipNameTextFiles</c>
    ///     value - with paths resolved against <paramref name="projectRoot" />.
    /// </summary>
    ShipNameCatalog Get(string projectRoot, string? rawTagValue);
}

/// <inheritdoc />
public sealed class ShipNameCatalogProvider : IShipNameCatalogProvider
{
    private readonly IFileSystem _fileSystem;
    private readonly Lock _gate = new();
    private readonly ILogger<ShipNameCatalogProvider> _logger;

    private ShipNameCatalog? _cached;
    private string? _cachedKey;

    public ShipNameCatalogProvider(IFileSystem fileSystem, ILogger<ShipNameCatalogProvider> logger)
    {
        _fileSystem = fileSystem;
        _logger = logger;
    }

    /// <inheritdoc />
    public ShipNameCatalog Get(string projectRoot, string? rawTagValue)
    {
        if (string.IsNullOrWhiteSpace(rawTagValue) || string.IsNullOrEmpty(projectRoot))
            return ShipNameCatalog.Empty;

        // Keyed on the wiring itself, not just the root: diagnostics and previews run per keystroke,
        // and re-reading a dozen name files each time would be indefensible. Editing the tag
        // changes the key, so a stale catalog cannot survive an edit.
        var key = projectRoot + "\u0000" + rawTagValue;

        lock (_gate)
        {
            if (_cachedKey == key && _cached is not null)
                return _cached;

            var catalog = ShipNameCatalog.Build(rawTagValue, path => ReadFile(projectRoot, path));
            _cachedKey = key;
            _cached = catalog;
            return catalog;
        }
    }

    /// <summary>
    ///     Reads one name file, or <see langword="null" /> when it cannot be read.
    /// </summary>
    /// <remarks>
    ///     Paths are written game-root-relative with backslashes (<c>Data\Star_Destroyer.txt</c>),
    ///     so they are normalised to the running platform's separator before use. A missing file is
    ///     reported as such rather than thrown: the pool still exists, and saying "wired up but the
    ///     file is not there" is more useful than failing the whole preview.
    /// </remarks>
    private byte[]? ReadFile(string projectRoot, string path)
    {
        try
        {
            var relative = path
                .Replace('\\', _fileSystem.Path.DirectorySeparatorChar)
                .Replace('/', _fileSystem.Path.DirectorySeparatorChar);

            var full = _fileSystem.Path.Combine(projectRoot, relative);
            return _fileSystem.File.Exists(full) ? _fileSystem.File.ReadAllBytes(full) : null;
        }
        catch (Exception ex)
        {
            _logger.LogDebug("Could not read ship name file '{Path}': {Message}", path, ex.Message);
            return null;
        }
    }
}