// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Schema.Yaml;

namespace PG.StarWarsGame.LSP.Schema.Cache;

public sealed class SchemaHttpCache
{
    private readonly string _dir;
    private readonly IFileHelper _fileHelper;
    private readonly ICrossProcessLock _lock;
    private readonly ILogger<SchemaHttpCache> _logger;

    public SchemaHttpCache(IFileHelper fileHelper, ICrossProcessLock processLock, ILogger<SchemaHttpCache> logger)
    {
        _fileHelper = fileHelper;
        // The mirror under ~/.aetswg/schema is shared by every server process on the machine -
        // one per open project - and several start at the same moment. Every write here runs
        // under the lock, and each file is written atomically.
        _lock = processLock;
        _logger = logger;
        _dir = _fileHelper.FileSystem.Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            ".aetswg", "schema");
    }

    private string ChecksumPath => _fileHelper.FileSystem.Path.Combine(_dir, "_index.sha256");

    private string IndexPath => _fileHelper.FileSystem.Path.Combine(_dir, "_index.json");

    private string TagPath => _fileHelper.FileSystem.Path.Combine(_dir, "_release");

    /// <summary>
    ///     The release tag the cached schema was downloaded from, or null when it came from a branch
    ///     or an explicit URL, or nothing is cached. A tag never moves, so a cache holding the
    ///     resolved tag IS that release and needs no request.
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
    ///     Returns true and populates <paramref name="index" /> when the stored checksum matches
    ///     the manifest's <see cref="SchemaManifest.BaselineHash" /> (fast path) or the
    ///     SHA-256 of every file listed in the manifest (slow path).
    /// </summary>
    public bool TryLoad(string indexJson, SchemaManifest manifest, out SchemaIndex index)
    {
        index = SchemaIndex.Empty;
        try
        {
            if (!_fileHelper.FileSystem.File.Exists(ChecksumPath))
                return false;

            var stored = _fileHelper.FileSystem.File.ReadAllText(ChecksumPath).Trim();

            var allRels = manifest.Tags
                .Concat(manifest.Types)
                .Concat(manifest.Kinds)
                .Concat(manifest.Enums)
                .Concat(manifest.Hardcoded)
                .Concat(manifest.Meta)
                .Concat(manifest.References)
                .ToList();

            foreach (var rel in allRels)
                if (!_fileHelper.FileSystem.File.Exists(_fileHelper.FileSystem.Path.Combine(_dir, rel)))
                    return false;

            if (manifest.BaselineHash is not null)
            {
                // Fast path: the manifest carries a pre-computed hash - compare directly.
                if (!string.Equals(stored, manifest.BaselineHash, StringComparison.OrdinalIgnoreCase))
                    return false;
            }
            else
            {
                // Slow path: re-hash every file from disk.
                var contents = allRels
                    .Select(rel =>
                        _fileHelper.FileSystem.File.ReadAllText(_fileHelper.FileSystem.Path.Combine(_dir, rel)))
                    .ToList();
                if (!string.Equals(stored, ComputeYamlHash(contents), StringComparison.OrdinalIgnoreCase))
                    return false;
            }

            // Parse every category from disk.
            var tagsByType = new List<(string, IReadOnlyList<RawTagDefinition>)>();
            var types = new List<GameObjectTypeDefinition>();
            var enums = new List<RawEnumDefinition>();
            var hardcodedSets = new List<HardcodedReferenceSet>();
            var metafiles = new List<MetafileDefinition>();
            var kinds = new List<ObjectKindDefinition>();

            foreach (var rel in manifest.Tags)
            {
                var typeName = _fileHelper.FileSystem.Path.GetFileNameWithoutExtension(rel);
                var content = _fileHelper.FileSystem.File.ReadAllText(_fileHelper.FileSystem.Path.Combine(_dir, rel));
                tagsByType.Add((typeName, YamlSchemaParser.ParseTagFile(content)));
            }

            foreach (var rel in manifest.Types)
                types.AddRange(YamlSchemaParser.ParseTypeFile(
                    _fileHelper.FileSystem.File.ReadAllText(_fileHelper.FileSystem.Path.Combine(_dir, rel))));
            foreach (var rel in manifest.Kinds)
                kinds.AddRange(YamlSchemaParser.ParseKindFile(
                    _fileHelper.FileSystem.File.ReadAllText(_fileHelper.FileSystem.Path.Combine(_dir, rel))));
            foreach (var rel in manifest.Enums)
                enums.Add(YamlSchemaParser.ParseEnumFile(
                    _fileHelper.FileSystem.File.ReadAllText(_fileHelper.FileSystem.Path.Combine(_dir, rel))));
            foreach (var rel in manifest.Hardcoded)
                hardcodedSets.Add(
                    YamlSchemaParser.ParseHardcodedSetFile(
                        _fileHelper.FileSystem.File.ReadAllText(_fileHelper.FileSystem.Path.Combine(_dir, rel))));
            var scannedDirectories = new List<ScannedDirectoryDefinition>();
            foreach (var rel in manifest.Meta)
            {
                var metaYaml =
                    _fileHelper.FileSystem.File.ReadAllText(_fileHelper.FileSystem.Path.Combine(_dir, rel));
                metafiles.AddRange(YamlSchemaParser.ParseMetafileFile(metaYaml));
                scannedDirectories.AddRange(YamlSchemaParser.ParseScannedDirectories(metaYaml));
            }

            var referenceTypes = new List<ReferenceTypeDefinition>();
            foreach (var rel in manifest.References)
                referenceTypes.AddRange(YamlSchemaParser.ParseReferenceTypeFile(
                    _fileHelper.FileSystem.File.ReadAllText(_fileHelper.FileSystem.Path.Combine(_dir, rel))));

            index = new SchemaIndex(tagsByType, types, enums, hardcodedSets, metafiles, kinds, scannedDirectories,
                referenceTypes);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to load schema from local cache; will fetch from remote");
            return false;
        }
    }

    /// <summary>
    ///     Writes <paramref name="indexJson" />, all YAML files, and the checksum to disk.
    ///     When <paramref name="baselineHash" /> is supplied it is stored directly; otherwise
    ///     the checksum is computed as SHA-256 of all YAML file contents in order.
    ///     <paramref name="tag" /> records the release the files came from; null clears an earlier
    ///     one, so content from a branch or an explicit URL is never taken for a release.
    /// </summary>
    public void Update(string indexJson, IReadOnlyList<(string relativePath, string content)> yamlFiles,
        string? baselineHash = null, string? tag = null)
    {
        var fs = _fileHelper.FileSystem;
        fs.Directory.CreateDirectory(_dir);

        using (_lock.Acquire(_dir))
        {
            // The tag goes first and is only written back once everything else is on disk: a
            // write that dies half-way leaves no tag, and an untagged cache is never trusted
            // without a fetch.
            if (fs.File.Exists(TagPath))
                fs.File.Delete(TagPath);
            AtomicFile.WriteAllText(fs, IndexPath, indexJson);

            foreach (var (rel, content) in yamlFiles)
                AtomicFile.WriteAllText(fs, fs.Path.Combine(_dir, rel), content);

            var hash = baselineHash ?? ComputeYamlHash(yamlFiles.Select(f => f.content));
            AtomicFile.WriteAllText(fs, ChecksumPath, hash);

            if (tag is not null)
                AtomicFile.WriteAllText(fs, TagPath, tag);
        }
    }

    /// <summary>
    ///     Re-labels a cache whose files are already current: writes the manifest that was just
    ///     fetched and the tag it came from (null clears it). Two releases can share every YAML
    ///     file, and the cached manifest and tag must still name the one actually in use.
    /// </summary>
    public void RecordRelease(string indexJson, string? tag)
    {
        var fs = _fileHelper.FileSystem;
        fs.Directory.CreateDirectory(_dir);
        using (_lock.Acquire(_dir))
        {
            AtomicFile.WriteAllText(fs, IndexPath, indexJson);
            if (tag is null)
            {
                if (fs.File.Exists(TagPath))
                    fs.File.Delete(TagPath);
            }
            else
            {
                AtomicFile.WriteAllText(fs, TagPath, tag);
            }
        }
    }

    /// <summary>Where <paramref name="relativePath" /> is kept on disk, whether or not it is cached yet.</summary>
    public string PathOf(string relativePath)
    {
        return _fileHelper.FileSystem.Path.Combine(_dir, relativePath);
    }

    public bool TryLoadText(string relativePath, out string content)
    {
        content = "";
        var fullPath = _fileHelper.FileSystem.Path.Combine(_dir, relativePath);
        if (!_fileHelper.FileSystem.File.Exists(fullPath))
            return false;
        content = _fileHelper.FileSystem.File.ReadAllText(fullPath);
        return true;
    }

    /// <summary>
    ///     Writes <paramref name="content" /> to <paramref name="relativePath" /> inside
    ///     the cache directory, creating any intermediate directories as needed.
    /// </summary>
    public void UpdateText(string relativePath, string content)
    {
        var fs = _fileHelper.FileSystem;
        fs.Directory.CreateDirectory(_dir);
        using (_lock.Acquire(_dir))
        {
            AtomicFile.WriteAllText(fs, fs.Path.Combine(_dir, relativePath), content);
        }
    }

    // Hashes each YAML file's content in manifest order - indexJson is excluded so
    // the formula is compatible with the pre-computed baselineHash in _index.json.
    private static string ComputeYamlHash(IEnumerable<string> fileContents)
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var content in fileContents)
            hash.AppendData(Encoding.UTF8.GetBytes(content));
        return Convert.ToHexString(hash.GetHashAndReset()).ToLowerInvariant();
    }
}