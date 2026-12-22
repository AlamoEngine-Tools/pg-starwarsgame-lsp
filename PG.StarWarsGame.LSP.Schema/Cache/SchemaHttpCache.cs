// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Schema.Yaml;

namespace PG.StarWarsGame.LSP.Schema.Cache;

/// <summary>
///     The files of one schema source on disk: a release, a branch or an address of the user's. Opened
///     through <see cref="SchemaCacheStore.For" />, which gives every source a folder of its own.
/// </summary>
/// <remarks>
///     The files are kept as the source served them, byte for byte, because those bytes are what the
///     manifest's hash covers. Every load hashes them again, so a file changed after the download is
///     found. No name from outside is joined to the folder unchecked: see <see cref="PathOf" />.
/// </remarks>
public sealed class SchemaHttpCache
{
    /// <summary>The file that names the release a folder holds whole.</summary>
    internal const string ReleaseMarker = "_release";

    private readonly string _dir;
    private readonly IFileHelper _fileHelper;
    private readonly ICrossProcessLock _lock;
    private readonly ILogger _logger;

    internal SchemaHttpCache(string dir, string? tag, IFileHelper fileHelper, ICrossProcessLock processLock,
        ILogger logger)
    {
        _fileHelper = fileHelper;
        // The folder is shared by every server process on the machine that reads this source - one
        // per open project - and several start at the same moment. Every write here runs under the
        // lock, and each file is written atomically.
        _lock = processLock;
        _logger = logger;
        _dir = dir;
        Tag = tag;
    }

    /// <summary>The release this folder is for, or null for a branch or an address of the user's.</summary>
    public string? Tag { get; }

    private string ChecksumPath => _fileHelper.FileSystem.Path.Combine(_dir, "_index.sha256");

    private string IndexPath => _fileHelper.FileSystem.Path.Combine(_dir, "_index.json");

    private string TagPath => _fileHelper.FileSystem.Path.Combine(_dir, ReleaseMarker);

    /// <summary>
    ///     The release tag the folder holds whole, or null: a branch or an explicit URL, nothing cached,
    ///     or a write that ended half-way. A tag never moves, so a folder holding its tag IS that release
    ///     and needs no request.
    /// </summary>
    public string? CachedTag
    {
        get
        {
            try
            {
                if (!_fileHelper.FileSystem.File.Exists(TagPath)) return null;
                var tag = _fileHelper.FileSystem.File.ReadAllText(TagPath).Trim();
                return tag.Length == 0 ? null : tag;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Cached schema release tag unreadable");
                return null;
            }
        }
    }

    /// <summary>The cached <c>_index.json</c>, for a load that needs no network.</summary>
    public bool TryLoadIndexJson(out string indexJson)
    {
        indexJson = "";
        try
        {
            if (!_fileHelper.FileSystem.File.Exists(IndexPath)) return false;
            indexJson = _fileHelper.FileSystem.File.ReadAllText(IndexPath);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Cached schema manifest unreadable");
            return false;
        }
    }

    /// <summary>
    ///     Returns true and populates <paramref name="index" /> when every listed file is here and their
    ///     bytes hash to the manifest's <see cref="SchemaManifest.BaselineHash" />, or, for a manifest
    ///     without one, to the hash kept when they were written. The files are hashed on every load: they
    ///     are read for the index anyway, and a comparison of two stored hashes would trust a file
    ///     changed since.
    /// </summary>
    /// <param name="manifest">The manifest the cached files must match.</param>
    /// <param name="logger">Where a problem in a cached file is reported.</param>
    /// <param name="index">The schema built from the cached files.</param>
    public bool TryLoad(SchemaManifest manifest, ILogger logger, out SchemaIndex index)
    {
        index = SchemaIndex.Empty;
        try
        {
            var fs = _fileHelper.FileSystem;
            var stored = fs.File.Exists(ChecksumPath) ? fs.File.ReadAllText(ChecksumPath).Trim() : null;
            var expected = manifest.BaselineHash ?? stored;
            if (expected is null)
                return false;

            var listed = manifest.ListedFiles();
            var contents = new Dictionary<string, byte[]>(listed.Count, StringComparer.Ordinal);
            foreach (var rel in listed)
            {
                var path = PathOf(rel);
                if (!fs.File.Exists(path))
                    return false;
                contents[rel] = fs.File.ReadAllBytes(path);
            }

            var found = SchemaContent.Hash(listed.Select(rel => contents[rel]));
            if (!string.Equals(found, expected, StringComparison.OrdinalIgnoreCase))
            {
                // Files that still hash to what was kept at their download are whole and belong to
                // another state of the source, which is the usual end of a branch's cache. Anything
                // else was changed here.
                if (!string.Equals(found, stored, StringComparison.OrdinalIgnoreCase))
                    _logger.LogWarning(
                        "Cached schema files in {Folder} were changed after their download (expected {Expected}, found {Found}); fetching them again",
                        _dir, expected, found);
                return false;
            }

            index = SchemaBuilder.Build(manifest, rel => SchemaContent.Text(contents[rel]), logger);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to load schema from local cache; will fetch from remote");
            return false;
        }
    }

    /// <summary>
    ///     Writes <paramref name="indexJson" />, the files as they were downloaded and their hash to
    ///     disk, and for a release its tag. <paramref name="files" /> are in manifest order, the order
    ///     the hash covers. A name that leads out of the folder fails the whole call before the first
    ///     write.
    /// </summary>
    /// <exception cref="SchemaCachePathException">A file's name leads out of the folder.</exception>
    public void Update(string indexJson, IReadOnlyList<(string relativePath, byte[] content)> files)
    {
        var fs = _fileHelper.FileSystem;
        var targets = files.Select(file => PathOf(file.relativePath)).ToList();
        fs.Directory.CreateDirectory(_dir);

        using (_lock.Acquire(_dir))
        {
            // The tag goes first and is only written back once everything else is on disk: a
            // write that dies half-way leaves no tag, and an untagged cache is never trusted
            // without a fetch.
            if (fs.File.Exists(TagPath))
                fs.File.Delete(TagPath);
            AtomicFile.WriteAllText(fs, IndexPath, indexJson);

            for (var i = 0; i < files.Count; i++)
                AtomicFile.WriteAllBytes(fs, targets[i], files[i].content);

            AtomicFile.WriteAllText(fs, ChecksumPath, SchemaContent.Hash(files.Select(file => file.content)));

            if (Tag is not null)
                AtomicFile.WriteAllText(fs, TagPath, Tag);
        }
    }

    /// <summary>
    ///     Labels a folder whose files are already current: writes the manifest that was just fetched
    ///     and, for a release, its tag. Two states of a branch can share every YAML file, and the cached
    ///     manifest must still be the one in use; a release's folder gets its tag back after a write
    ///     that ended before it.
    /// </summary>
    public void RecordRelease(string indexJson)
    {
        var fs = _fileHelper.FileSystem;
        fs.Directory.CreateDirectory(_dir);
        using (_lock.Acquire(_dir))
        {
            AtomicFile.WriteAllText(fs, IndexPath, indexJson);
            if (Tag is not null)
                AtomicFile.WriteAllText(fs, TagPath, Tag);
        }
    }

    /// <summary>
    ///     Where <paramref name="relativePath" /> is kept on disk, whether or not it is cached yet. Every
    ///     read and write of this class goes through here, so none reaches a file outside the folder.
    /// </summary>
    /// <exception cref="SchemaCachePathException">The name is rooted or leads out of the folder.</exception>
    public string PathOf(string relativePath)
    {
        var path = _fileHelper.FileSystem.Path;
        var full = path.GetFullPath(path.Combine(_dir, relativePath));
        var below = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
        return full.StartsWith(_dir + path.DirectorySeparatorChar, below)
            ? full
            : throw new SchemaCachePathException(relativePath);
    }

    /// <summary>The text of a cached file. False when it is not cached, or its name leads out of the folder.</summary>
    public bool TryLoadText(string relativePath, out string content)
    {
        content = "";
        string fullPath;
        try
        {
            fullPath = PathOf(relativePath);
        }
        catch (SchemaCachePathException ex)
        {
            _logger.LogWarning(ex, "Not read from the schema cache");
            return false;
        }

        if (!_fileHelper.FileSystem.File.Exists(fullPath))
            return false;
        content = _fileHelper.FileSystem.File.ReadAllText(fullPath);
        return true;
    }

    /// <summary>
    ///     Writes <paramref name="content" /> to <paramref name="relativePath" /> inside
    ///     the cache directory, creating any intermediate directories as needed.
    /// </summary>
    /// <exception cref="SchemaCachePathException">The name leads out of the folder.</exception>
    public void UpdateText(string relativePath, string content)
    {
        var fs = _fileHelper.FileSystem;
        var target = PathOf(relativePath);
        fs.Directory.CreateDirectory(_dir);
        using (_lock.Acquire(_dir))
        {
            AtomicFile.WriteAllText(fs, target, content);
        }
    }
}

/// <summary>A file name that leads out of the schema cache's folder.</summary>
public sealed class SchemaCachePathException(string relativePath)
    : IOException($"'{relativePath}' is not a file of the schema cache.");
