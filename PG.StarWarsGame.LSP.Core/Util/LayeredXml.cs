// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Util;

/// <summary>One file a layered project names by its path under the XML folder.</summary>
/// <remarks>
///     The XML folders arrive dependencies first and the project last, so the search runs from the
///     end: the highest layer's copy shadows the others rather than extending them, as the engine
///     resolves the name to one file. A copy whose text cannot be read gives way to the layer below.
/// </remarks>
public static class LayeredXml
{
    /// <summary>
    ///     The highest layer's copy of <paramref name="xmlRelativePath" /> that
    ///     <paramref name="textOf" /> can read, given the copy's path and normalized address; null when
    ///     no layer has a readable one.
    /// </summary>
    public static (string Path, string Uri, string Text)? Read(IFileHelper fileHelper, IReadOnlyList<string> xmlRoots,
        string xmlRelativePath, Func<string, string, string?> textOf)
    {
        for (var i = xmlRoots.Count - 1; i >= 0; i--)
        {
            var path = fileHelper.FindInWorkspace([xmlRoots[i]], xmlRelativePath);
            if (path is null) continue;

            var uri = fileHelper.NormalizeUri(path);
            if (textOf(path, uri) is { } text)
                return (path, uri, text);
        }

        return null;
    }
}