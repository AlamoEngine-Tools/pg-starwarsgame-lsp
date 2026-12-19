// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Core.Symbols;

/// <summary>What the index keeps of a document once its editor closes.</summary>
public static class ClosedDocuments
{
    /// <summary>
    ///     Puts the saved file back in the index, or forgets the document when its file is gone. The
    ///     workspace host tracks open documents only, so workspace-wide answers - cross-file go to
    ///     definition, unresolved references - read a closed one from the index.
    /// </summary>
    /// <remarks>
    ///     Never remove and then add again: the removal is applied by the bulk merge while the new
    ///     parse runs asynchronously, and whichever lands last wins - a removal landing last deleted the
    ///     document's symbols from the index. The update alone skips the parse when the buffer already
    ///     matched the disk, the usual case for a file viewed and not edited, and carries the current
    ///     version so a reverted unsaved edit is not dropped as stale.
    /// </remarks>
    public static async Task RestoreFromDiskAsync(this IGameIndexService index, IFileHelper fileHelper, string uri,
        CancellationToken ct)
    {
        var localPath = fileHelper.FileUriToPath(fileHelper.NormalizeUri(uri));
        if (localPath is not null && fileHelper.FileSystem.File.Exists(localPath))
        {
            var version = index.Current.Documents.GetValueOrDefault(uri)?.Version ?? 0;
            var text = await fileHelper.FileSystem.File.ReadAllTextAsync(localPath, ct);
            await index.UpdateDocumentAsync(uri, text, version, ct);
        }
        else
        {
            index.RemoveDocument(uri);
        }
    }
}