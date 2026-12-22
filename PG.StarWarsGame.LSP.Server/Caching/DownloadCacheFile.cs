// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using System.Security.Cryptography;
using System.Text;

namespace PG.StarWarsGame.LSP.Server.Caching;

/// <summary>
///     The name of a downloaded file's copy in a shared cache folder: the file name of its address
///     with a key before the extension. The key is eight hex digits of the address's hash, and for a
///     file of a release the release tag before them.
///     <para>
///         The copy was once named by the address's last segment alone, so two releases, the
///         default branch and an address a setting names all shared one file, and whichever was
///         read last answered for the others. The tag is in the name so that a start which cannot
///         list the releases still finds the ones it has.
///     </para>
/// </summary>
public static class DownloadCacheFile
{
    /// <param name="url">The address the file is downloaded from.</param>
    /// <param name="release">The tag of the release the address belongs to, or null for any other address.</param>
    public static string NameFor(string url, string? release)
    {
        var name = UnkeyedNameFor(url);
        var extension = Path.GetExtension(name);
        var stem = name[..^extension.Length];
        var key = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(url)).AsSpan(0, 4));
        return release is null ? $"{stem}.{key}{extension}" : $"{stem}.{Safe(release)}.{key}{extension}";
    }

    /// <summary>The name the copy had before the key: the last segment of the address.</summary>
    public static string UnkeyedNameFor(string url)
    {
        var path = Uri.TryCreate(url, UriKind.Absolute, out var uri) ? uri.AbsolutePath : url;
        return Path.GetFileName(path);
    }

    /// <summary>
    ///     The release tags a cache folder holds a copy of a file for, as the names say it. A tag is
    ///     only a candidate: whether the copy is the one of a given address is
    ///     <see cref="NameFor" />'s to answer, since the name also carries the address's hash.
    /// </summary>
    /// <param name="fileSystem">The file system the folder is read from.</param>
    /// <param name="cacheDir">The shared cache folder.</param>
    /// <param name="fileName">The file's name without a key, as its address ends.</param>
    public static IReadOnlyList<string> ReleasesOf(IFileSystem fileSystem, string cacheDir, string fileName)
    {
        if (!fileSystem.Directory.Exists(cacheDir))
            return [];

        var extension = Path.GetExtension(fileName);
        var stem = fileName[..^extension.Length];
        var tags = new List<string>();
        foreach (var file in fileSystem.Directory.EnumerateFiles(cacheDir, $"{stem}.*{extension}"))
        {
            // "<stem>.<tag>.<eight hex digits><extension>"; without a tag the middle has no dot.
            var name = fileSystem.Path.GetFileName(file);
            if (name.Length <= stem.Length + 1 + extension.Length)
                continue;
            var middle = name[(stem.Length + 1)..^extension.Length];
            var lastDot = middle.LastIndexOf('.');
            if (lastDot > 0)
                tags.Add(middle[..lastDot]);
        }

        return tags;
    }

    /// <summary>A tag as part of a file name: anything but a letter, a digit, a dot, a hyphen or an underscore becomes an underscore.</summary>
    private static string Safe(string release)
    {
        return string.Concat(release.Select(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-' or '_' ? c : '_'));
    }
}