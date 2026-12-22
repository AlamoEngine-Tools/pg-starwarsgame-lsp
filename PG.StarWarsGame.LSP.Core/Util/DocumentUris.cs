// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Util;

/// <summary>
///     How two normalized document URIs are compared, and the comparer every collection keyed by one
///     must be built with.
/// </summary>
/// <remarks>
///     <para>
///         The engine is case-insensitive: <c>FOO.xml</c> and <c>foo.xml</c> are the same asset by
///         design, and our idea of "the same document" has to agree with the game rather than with
///         the host filesystem. That much was always true - what changed is WHERE the fold happens.
///     </para>
///     <para>
///         It used to be baked into the value: <see cref="IFileHelper.PathToFileUri" /> lowercased
///         every path, so a URI could never be turned back into a file that opens on a case-sensitive
///         filesystem. Folding is a property of the COMPARISON, not of the data; the value now keeps
///         the case it was given and this comparer supplies the rest.
///     </para>
///     <para>
///         Ordinal-ignore-case is the whole rule, because separators are already unified by
///         <see cref="IFileHelper.NormalizeUri" /> before anything reaches here. Never compare
///         normalized URIs with <c>StringComparison.Ordinal</c>, and never build a dictionary or set
///         of them without this comparer: both are lookups that silently miss rather than fail.
///     </para>
/// </remarks>
public static class DocumentUris
{
    /// <summary>The comparer for normalized document URIs, and for dictionaries keyed by one.</summary>
    public static StringComparer Comparer => StringComparer.OrdinalIgnoreCase;

    /// <summary>Whether two already-normalized URIs name the same document; two nulls do, one null does not.</summary>
    public static bool Same(string? a, string? b)
    {
        return string.Equals(a, b, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>Whether a normalized URI sits under a normalized directory URI or path prefix.</summary>
    /// <remarks>
    ///     Prefix tests over URIs used to work by accident, because both sides were lowercased on the
    ///     way in. They are spelled out here so the fold stays with the comparison.
    /// </remarks>
    public static bool StartsWith(string uri, string prefix)
    {
        return uri.StartsWith(prefix, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>Whether a normalized URI contains a segment - <c>"/data/xml/ai/"</c> and the like.</summary>
    public static bool Contains(string uri, string fragment)
    {
        return uri.Contains(fragment, StringComparison.OrdinalIgnoreCase);
    }

    // ── the form of an address ───────────────────────────────────────────────
    //
    // One form for every address in the server: file:///c:/Mods/a.xml, file:///home/u/a.xml and, for
    // a share, file://server/share/a.xml. It reads like the path, with three characters encoded: % as
    // %25, # as %23 and ? as %3F. Those are an escape, a fragment and a query to whoever reads an
    // address, and a folder can be named with all three.
    //
    // Measured end to end with the address left unencoded: a mod below a folder named #wip had its
    // problems published on an address cut at the #, and a definition led to that address too. The
    // protocol's DocumentUri and the editor's own parser both read the bare # as a fragment. With the
    // three encoded, every reader of an address of ours sees the file it names, whichever conversion
    // it comes through.

    private static readonly char[] ReadAsStructure = ['%', '#', '?'];

    /// <summary>The address of a path: separators unified, case left alone, <c>%</c>, <c>#</c> and <c>?</c> encoded.</summary>
    public static string FromPath(string path)
    {
        var forward = Encode(path.Replace('\\', '/'));
        // A share starts with its server: //server/share/a.xml is file://server/share/a.xml.
        if (forward.StartsWith("//", StringComparison.Ordinal))
            return "file:" + forward;
        return forward.StartsWith('/') ? "file://" + forward : "file:///" + forward;
    }

    /// <summary>
    ///     The one form of an address, from a path or from an address in any spelling: what the editor
    ///     sends, encoded throughout, and what this server made earlier. The same address comes back from
    ///     its own result.
    /// </summary>
    public static string Normalize(string pathOrUri)
    {
        if (!pathOrUri.StartsWith("file://", StringComparison.OrdinalIgnoreCase))
            return FromPath(pathOrUri);

        var rest = Uri.UnescapeDataString(pathOrUri[7..]).Replace('\\', '/');
        if (rest.StartsWith('/'))
        {
            // file:///c:/a.xml and file:///home/u/a.xml name no server. A fourth slash is a share
            // written the long way: file:////server/share/a.xml.
            var local = rest[1..];
            return local.StartsWith('/') ? FromPath("/" + local) : "file:///" + Encode(local);
        }

        // A drive where the server belongs is a path missing a slash: file://c:/a.xml. Anything else
        // there is the server of a share.
        return IsDrive(rest) ? "file:///" + Encode(rest) : "file://" + Encode(rest);
    }

    /// <summary>
    ///     The path of a file address, with <paramref name="separator" /> between its parts; null for
    ///     an address of another scheme. A share comes back with its server: <c>\\server\share\a.xml</c>.
    /// </summary>
    public static string? ToPath(string fileUri, char separator)
    {
        if (string.IsNullOrEmpty(fileUri)) return null;
        if (!fileUri.StartsWith("file://", StringComparison.OrdinalIgnoreCase)) return null;
        var normalized = Normalize(fileUri);
        // "file:///" is dropped whole; of a share only "file:" is, which leaves //server/share.
        var path = normalized.StartsWith("file:///", StringComparison.Ordinal) ? normalized[8..] : normalized[5..];
        return Uri.UnescapeDataString(path).Replace('/', separator);
    }

    private static bool IsDrive(string path)
    {
        return path.Length >= 2 && char.IsAsciiLetter(path[0]) && path[1] == ':';
    }

    // % first, or the escapes written for the other two would be escaped again.
    private static string Encode(string path)
    {
        return path.IndexOfAny(ReadAsStructure) < 0
            ? path
            : path.Replace("%", "%25").Replace("#", "%23").Replace("?", "%3F");
    }
}