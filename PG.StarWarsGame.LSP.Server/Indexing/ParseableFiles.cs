// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Server.Indexing;

/// <summary>
///     Which files the document parsers take, and which parser takes a file: XML under the declared
///     XML directories when the EaW XML context recognises it, everything else under the script roots
///     by extension.
/// </summary>
public sealed class ParseableFiles(
    IFileHelper fileHelper,
    IEnumerable<IGameDocumentParser> parsers,
    IEaWXmlContext eaWXmlContext)
{
    /// <summary>Every parseable file under <paramref name="xmlDirectories" /> and <paramref name="scriptRoots" />.</summary>
    public List<string> Collect(IEnumerable<string> xmlDirectories, IEnumerable<string> scriptRoots)
    {
        return
        [
            .. EnumerateFiles(xmlDirectories).Where(IsXmlDocument)
                .Concat(EnumerateFiles(scriptRoots).Where(IsScriptDocument))
                .Distinct()
        ];
    }

    /// <summary>
    ///     Whether the scan would take <paramref name="path" />: the question
    ///     <see cref="Collect" /> asks of every file below the roots, for one file.
    /// </summary>
    /// <remarks>
    ///     A file changed on disk is asked this before it is indexed. The client watches every XML and
    ///     script file of the folder, so without it a saved file that a fresh start would not read -
    ///     an editor's own, a build's, a backup copy - entered the index for the rest of the session.
    /// </remarks>
    public bool Takes(string path, IEnumerable<string> xmlDirectories, IEnumerable<string> scriptRoots)
    {
        return (IsXmlDocument(path) && xmlDirectories.Any(root => GamePaths.Under(path, root)))
               || (IsScriptDocument(path) && scriptRoots.Any(root => GamePaths.Under(path, root)));
    }

    /// <summary>The parser that takes <paramref name="path" />, by its extension; null when none does.</summary>
    public IGameDocumentParser? ParserFor(string path)
    {
        var ext = fileHelper.FileSystem.Path.GetExtension(path);
        return parsers.FirstOrDefault(p => p.CanParse(ext));
    }

    // XML is read below the XML directories, where the EaW XML context recognises it.
    private bool IsXmlDocument(string file)
    {
        var ext = fileHelper.FileSystem.Path.GetExtension(file);
        return ext.Equals(".xml", StringComparison.OrdinalIgnoreCase)
               && parsers.Any(p => p.CanParse(ext))
               && eaWXmlContext.IsEaWXmlFile(fileHelper.PathToFileUri(file));
    }

    // Everything else a parser takes is read below the script roots.
    private bool IsScriptDocument(string file)
    {
        var ext = fileHelper.FileSystem.Path.GetExtension(file);
        return !ext.Equals(".xml", StringComparison.OrdinalIgnoreCase)
               && parsers.Any(p => p.CanParse(ext));
    }

    private IEnumerable<string> EnumerateFiles(IEnumerable<string> roots)
    {
        return roots
            .Where(fileHelper.FileSystem.Directory.Exists)
            .SelectMany(folder =>
                fileHelper.FileSystem.Directory.EnumerateFiles(folder, "*", SearchOption.AllDirectories));
    }
}