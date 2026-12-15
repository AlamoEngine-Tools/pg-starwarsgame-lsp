// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Schema.Versioning;
using PG.StarWarsGame.LSP.Schema.Yaml;

namespace PG.StarWarsGame.LSP.Schema.Providers;

/// <summary>
///     Loads the schema from a local directory and hot-reloads on file changes.
///     Expects YAML files matching the same layout as the remote schema repository:
///     <c>tags/*.yaml</c>, <c>types.yaml</c>, <c>kinds.yaml</c>, <c>references.yaml</c>, <c>enums/*.yaml</c>,
///     <c>meta/metafiles.yaml</c>.
/// </summary>
public sealed class LocalFileSchemaProvider : SchemaIndexProviderBase, IVersionedSchemaProvider, IDisposable
{
    private readonly IFileSystem _fileSystem;
    private readonly ILogger<LocalFileSchemaProvider> _logger;
    private readonly string _rootPath;
    private readonly IFileSystemWatcher _watcher;

    public LocalFileSchemaProvider(string rootPath, IFileSystem fileSystem,
        ILogger<LocalFileSchemaProvider> logger)
    {
        _rootPath = rootPath;
        _fileSystem = fileSystem;
        _logger = logger;
        _watcher = _fileSystem.FileSystemWatcher.New(rootPath, "*.yaml");
        _watcher.IncludeSubdirectories = true;
        _watcher.NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.FileName;
        _watcher.EnableRaisingEvents = true;
        _watcher.Changed += OnFileChanged;
        _watcher.Created += OnFileChanged;
        _watcher.Deleted += OnFileChanged;
        _watcher.Renamed += (_, _) => Reload();
        Load();
    }

    public void Dispose()
    {
        _watcher.EnableRaisingEvents = false;
        _watcher.Dispose();
    }

    /// <inheritdoc />
    public SchemaVersionCheck? LastVersionCheck { get; private set; }

    public void Load()
    {
        _logger.LogDebug("Loading schema from {Path}", _rootPath);

        // Files come from the directory walk below, not from _index.json - but the manifest is
        // still where the contract version lives, so read it for that alone. An incompatible
        // schema leaves the previous index untouched rather than half-replacing it.
        LastVersionCheck = ReadVersion();
        if (!LastVersionCheck.CanLoad)
        {
            _logger.LogError("Schema rejected: {Message}", LastVersionCheck.Message);
            return;
        }

        if (LastVersionCheck.Message.Length > 0)
            _logger.LogWarning("{Message}", LastVersionCheck.Message);

        Publish(SchemaBuilder.Build(WalkFolder(),
            relativePath => _fileSystem.File.ReadAllText(_fileSystem.Path.Combine(_rootPath, relativePath)),
            _logger));

        _logger.LogInformation(
            "Schema loaded: {TagCount} tags across {TypeCount} types, {KindCount} kinds, {EnumCount} enums, {ScannedCount} scanned director(ies) from {Path}",
            Current.AllTags.Count, Current.AllObjectTypes.Count, Current.AllKinds.Count, Current.AllEnums.Count,
            Current.AllScannedDirectories.Count, _rootPath);
    }

    /// <summary>
    ///     The schema files the folder holds, by category. A file counts whether or not the manifest lists
    ///     it, so a new file is read before the manifest names it.
    /// </summary>
    private SchemaManifest WalkFolder()
    {
        var found = new SchemaManifest();
        foreach (var file in _fileSystem.Directory.EnumerateFiles(_rootPath, "*.yaml", SearchOption.AllDirectories))
        {
            var relativePath = _fileSystem.Path.GetRelativePath(_rootPath, file);
            var parts = relativePath.Split(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            var category = parts switch
            {
                [var folder, _] when Is(folder, "tags") => found.Tags,
                [var folder, _] when Is(folder, "enums") => found.Enums,
                [var folder, var name] when Is(folder, "meta") && Is(name, "metafiles.yaml") => found.Meta,
                [var name] when Is(name, "types.yaml") => found.Types,
                [var name] when Is(name, "kinds.yaml") => found.Kinds,
                [var name] when Is(name, "references.yaml") => found.References,
                _ => null
            };
            category?.Add(relativePath);
        }

        return found;

        static bool Is(string part, string expected)
        {
            return part.Equals(expected, StringComparison.OrdinalIgnoreCase);
        }
    }

    /// <summary>
    ///     Reads <c>_index.json</c> for its declared contract version. A schema directory with no
    ///     manifest at all is a legitimate local layout (the walk finds the YAML regardless), so
    ///     that reads as unversioned - but a manifest that is present and unreadable is refused,
    ///     since treating corruption as "no version declared" would wave the schema through.
    /// </summary>
    private SchemaVersionCheck ReadVersion()
    {
        var manifestPath = _fileSystem.Path.Combine(_rootPath, "_index.json");
        if (!_fileSystem.File.Exists(manifestPath))
            return SchemaVersionGate.Check(null);

        try
        {
            return SchemaVersionGate.Check(SchemaManifest.Parse(_fileSystem.File.ReadAllText(manifestPath))
                ?.SchemaVersion);
        }
        catch (JsonException ex)
        {
            _logger.LogError(ex, "Could not read schema manifest '{Path}'", manifestPath);
            return new SchemaVersionCheck(
                SchemaVersionCompatibility.Malformed, null, SchemaVersionGate.SupportedRange,
                $"The game schema manifest at '{manifestPath}' could not be read, so the schema " +
                "cannot be checked for compatibility. XML support is disabled.");
        }
    }

    private void OnFileChanged(object _, FileSystemEventArgs __)
    {
        Reload();
    }

    private void Reload()
    {
        _logger.LogDebug("Hot-reloading schema from {Path}", _rootPath);
        try
        {
            Load();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Schema hot-reload failed; retaining previous index");
        }
    }
}
