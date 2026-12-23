// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Schema.Cache;

/// <summary>
///     The downloaded schemas under <c>~/.aetswg/schema</c>: one folder per source, so that two servers
///     reading two releases - a stable and a pre-release extension, two editors - each keep theirs.
/// </summary>
/// <remarks>
///     A release's folder is named by its tag and a hash of its address; anything else by the hash of its
///     address alone. The address is part of the name because a fork can carry the same tag. Files of an
///     older server, which kept one schema directly in the folder, are left where they are: that server
///     may still be installed. Nothing is removed: a release is about 1.3 MB.
/// </remarks>
public sealed class SchemaCacheStore
{
    private const string ReleaseFolders = "release-";
    private const string OtherFolders = "source-";
    private readonly IFileHelper _fileHelper;
    private readonly ICrossProcessLock _lock;
    private readonly ILogger<SchemaCacheStore> _logger;
    private readonly string _root;

    public SchemaCacheStore(IFileHelper fileHelper, ICrossProcessLock processLock, ILogger<SchemaCacheStore> logger)
    {
        _fileHelper = fileHelper;
        _lock = processLock;
        _logger = logger;
        _root = fileHelper.FileSystem.Path.GetFullPath(UserHome.SharedCache("schema"));
    }

    /// <summary>The cache of one source.</summary>
    /// <param name="tag">The release <paramref name="baseUrl" /> points into, or null for a branch or an address of the user's.</param>
    /// <param name="baseUrl">The address the source's files are fetched under.</param>
    public SchemaHttpCache For(string? tag, string baseUrl)
    {
        return new SchemaHttpCache(_fileHelper.FileSystem.Path.Combine(_root, FolderName(tag, baseUrl)), tag,
            _fileHelper, _lock, _logger);
    }

    /// <summary>
    ///     The releases held whole, by tag. <paramref name="addressOfTag" /> gives the address a tag is
    ///     fetched under; a folder counts only when it is the one that tag and address name, so a fork's
    ///     release is never taken for the repository's.
    /// </summary>
    public IReadOnlyList<string> CachedTags(Func<string, string> addressOfTag)
    {
        var fs = _fileHelper.FileSystem;
        var tags = new List<string>();
        try
        {
            if (!fs.Directory.Exists(_root))
                return tags;

            foreach (var folder in fs.Directory.EnumerateDirectories(_root, ReleaseFolders + "*"))
            {
                var marker = fs.Path.Combine(folder, SchemaHttpCache.ReleaseMarker);
                if (!fs.File.Exists(marker))
                    continue;
                var tag = fs.File.ReadAllText(marker).Trim();
                if (tag.Length > 0 && string.Equals(fs.Path.GetFileName(folder), FolderName(tag, addressOfTag(tag)),
                        StringComparison.Ordinal))
                    tags.Add(tag);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Cached schema releases unreadable");
        }

        return tags;
    }

    /// <summary>
    ///     The folder of a source. A tag is from a listing of releases, so only letters, digits, dots,
    ///     dashes and underscores of it reach the name; the hash keeps two sources apart whatever the tag
    ///     turned into.
    /// </summary>
    private static string FolderName(string? tag, string baseUrl)
    {
        var address = SHA256.HashData(Encoding.UTF8.GetBytes(baseUrl.TrimEnd('/') + '/'));
        var hash = Convert.ToHexString(address, 0, 6).ToLowerInvariant();
        if (tag is null)
            return OtherFolders + hash;

        var readable = new string(tag.Take(40)
            .Select(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-' or '_' ? c : '_').ToArray());
        return $"{ReleaseFolders}{readable}-{hash}";
    }
}
