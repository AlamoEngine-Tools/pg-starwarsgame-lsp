// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Story.Discovery;

/// <summary>
///     Resolves story-chain files against the workspace's declared XML directories. Reads follow
///     the layer override rule: <paramref name="xmlRoots" /> arrives dependencies-first /
///     root-project-last (see <c>ModProjectResolver.Resolve</c>), so roots are searched in reverse
///     and the highest-rank copy wins. Files no layer ships fall back to the shipped baseline's
///     file-type map (registration without content).
/// </summary>
public sealed class WorkspaceStoryChainFileResolver(
    IFileHelper fileHelper,
    IReadOnlyList<string> xmlRoots,
    BaselineIndex baseline) : IStoryChainFileResolver
{
    private readonly XmlFileNameIndex _byName = new(fileHelper, xmlRoots.Reverse().ToList());

    public StoryChainFile? ReadFile(string xmlRelativePath)
    {
        return LayeredXml.Read(fileHelper, xmlRoots, xmlRelativePath, (path, _) => ReadOrNull(path)) is var (_, uri,
            text)
            ? new StoryChainFile(text, uri)
            : null;
    }

    private string? ReadOrNull(string path)
    {
        try
        {
            return fileHelper.FileSystem.File.ReadAllText(path);
        }
        catch (IOException)
        {
            return null;
        }
    }

    public bool IsKnownToBaseline(string xmlRelativePath)
    {
        // Baseline keys are normalized game paths as listed in the shipped registry files -
        // either xml-dir-relative or with the full data/xml prefix.
        var normalized = GamePaths.Key(xmlRelativePath);
        return baseline.FileTypeMap.ContainsKey(normalized)
               || baseline.FileTypeMap.ContainsKey("data/xml/" + normalized);
    }

    public IReadOnlyList<string> FindByFileName(string fileName)
    {
        return _byName.Find(fileName);
    }
}