// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Compression;
using MessagePack;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Core.Caching;

public static class ProjectIndexSerializer
{
    /// <summary>
    ///     The most a snapshot may inflate to. Measured on 2026-12-22: the largest snapshot of a large mod
    ///     inflates to 117 MB from 8.7 MB on disk, the game's to 20 MB. The cap is four times the largest,
    ///     rounded up.
    /// </summary>
    public const int InflatedCap = 512 * 1024 * 1024;

    public static byte[] Serialize(ProjectIndexSnapshot snapshot)
    {
        var msgpack = MessagePackSerializer.Serialize(snapshot);
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.Optimal))
        {
            gz.Write(msgpack);
        }

        return ms.ToArray();
    }

    /// <summary>
    ///     Returns the snapshot, or <see langword="null" /> when it cannot be read or is of another
    ///     version. The file lies in the project's folder, so it is read as untrusted: see
    ///     <see cref="UntrustedSnapshot" />.
    /// </summary>
    /// <exception cref="SnapshotTooLargeException">
    ///     The file inflates past <paramref name="cap" />. Thrown where every other damage is a quiet miss:
    ///     no file this server wrote comes near the cap, so <c>ProjectIndexCache</c> logs it as a warning.
    /// </exception>
    public static ProjectIndexSnapshot? Deserialize(byte[] data, int cap = InflatedCap)
    {
        try
        {
            var snapshot = UntrustedSnapshot.Read<ProjectIndexSnapshot>(data, cap);
            return snapshot.SchemaVersion != ProjectIndexSnapshot.CurrentSchemaVersion ? null : snapshot;
        }
        catch (Exception ex) when (ex is not SnapshotTooLargeException)
        {
            // A damaged snapshot is a miss: ProjectIndexCache logs it with its path and the project is indexed again.
            return null;
        }
    }

    public static ProjectFileEntry ToEntry(
        string relativePath, string contentHash, DocumentIndex doc, byte[]? parserState = null)
    {
        return new ProjectFileEntry
        {
            RelativePath = relativePath,
            ContentHash = contentHash,
            Document = new SerializedDocument
            {
                Symbols = doc.Symbols.ToArray(),
                References = doc.References.Select(SerializedReference.FromRuntime).ToArray(),
                RequireArgs = doc.RequireArgs.IsDefaultOrEmpty ? [] : doc.RequireArgs.ToArray(),
                GroupMemberships = doc.GroupMemberships.IsDefaultOrEmpty
                    ? []
                    : doc.GroupMemberships.Select(SerializedDocumentGroupMembership.FromRuntime).ToArray(),
                LayerRank = doc.LayerRank,
                LayerName = doc.LayerName,
                ParserState = parserState ?? [],
                ComputedRequires = [.. doc.ComputedRequires]
            }
        };
    }

    /// <remarks>
    ///     The entry is matched by relative path and hash, so it outlives the absolute path it was
    ///     written under - a moved project, or a directory now spelled as the disk spells it (#291).
    ///     Its own symbols, references and group memberships are put under
    ///     <paramref name="absoluteUri" />: a URI that names the entry's relative path, in any case, is
    ///     this document's. A symbol or a group member from another file keeps its origin. A membership
    ///     left under the old spelling matches no definition, and a campaign is then in no set.
    /// </remarks>
    public static DocumentIndex FromEntry(ProjectFileEntry entry, string absoluteUri)
    {
        var d = entry.Document;
        var suffix = "/" + GamePaths.Normalize(entry.RelativePath);

        string Here(string uri)
        {
            return uri.EndsWith(suffix, StringComparison.OrdinalIgnoreCase) ? absoluteUri : uri;
        }

        return new DocumentIndex(
            absoluteUri,
            0,
            d.Symbols
                .Select(s => s.Origin is FileOrigin origin && Here(origin.Uri) is var uri && uri != origin.Uri
                    ? s with { Origin = origin with { Uri = uri } }
                    : s)
                .ToImmutableArray(),
            d.References.Select(r => r.ToRuntime()).Select(r => r with { DocumentUri = Here(r.DocumentUri) })
                .ToImmutableArray(),
            d.RequireArgs.ToImmutableArray(),
            d.GroupMemberships.Select(gm => gm.ToRuntime())
                .Select(gm => gm.Membership.MemberOrigin is FileOrigin origin && Here(origin.Uri) is var uri
                                                                              && uri != origin.Uri
                    ? gm with { Membership = gm.Membership with { MemberOrigin = origin with { Uri = uri } } }
                    : gm)
                .ToImmutableArray(),
            d.LayerRank,
            d.LayerName
        ) { ComputedRequires = [.. d.ComputedRequires] };
    }
}