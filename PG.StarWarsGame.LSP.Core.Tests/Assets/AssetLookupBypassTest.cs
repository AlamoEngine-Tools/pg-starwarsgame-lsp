// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;

namespace PG.StarWarsGame.LSP.Core.Tests.Assets;

/// <summary>
///     <c>IGameAssetResolver</c> is the single source of truth for an asset name (#498): whether it
///     exists, where it resolves, which layer it comes from, what its bytes are. This finds the code
///     that answers one of those past it - through the asset listing, the archives or the icon catalog
///     directly - because a second lookup is a second answer, and the two drift: the asset listing
///     named the A-wing's button, the resolver located it nowhere, and its page opened empty.
/// </summary>
/// <remarks>
///     The resolver and what it is built from use these primitives by right; <see cref="BuildingBlocks" />
///     names those files and why. Everything else asks the resolver.
/// </remarks>
public sealed partial class AssetLookupBypassTest
{
    /// <summary>The primitives that answer an asset question without the resolver.</summary>
    private const string Primitive =
        @"\bAssetFileLookup\.|\.AssetFiles\b|\bIAssetFileIndex\b|\bIMegArchiveSet\b|\bIMegEntryReader\b" +
        @"|\bIWorkspaceIconCatalog\b|\bIIconCatalogProvider\b|\bIIconNameIndex\b|\.IconNames\?\." +
        @"|\bIconCatalog\b";

    /// <summary>
    ///     The files that make up the resolver or build what it reads, by repository-relative path, with
    ///     why each may use the primitives.
    /// </summary>
    private static readonly Dictionary<string, string> BuildingBlocks = new(StringComparer.OrdinalIgnoreCase)
    {
        // The resolver itself.
        ["PG.StarWarsGame.LSP.Core/Assets/GameAssetResolution.cs"] =
            "the resolver's interface and its empty archive set",
        ["PG.StarWarsGame.LSP.Server/Assets/GameAssetResolver.cs"] = "the resolver",
        ["PG.StarWarsGame.LSP.Core/Assets/AssetNameTable.cs"] = "the resolver's name table",
        // The asset listing the resolver reads.
        ["PG.StarWarsGame.LSP.Core/Assets/IAssetFileIndex.cs"] = "defines the asset listing",
        ["PG.StarWarsGame.LSP.Core/Assets/EmptyAssetFileIndex.cs"] = "the empty asset listing",
        ["PG.StarWarsGame.LSP.Core/Assets/MergedAssetFileIndex.cs"] = "merges the asset listing's layers",
        ["PG.StarWarsGame.LSP.Core/Symbols/GameIndex.cs"] = "holds the asset listing",
        ["PG.StarWarsGame.LSP.Core/Symbols/IGameIndexService.cs"] = "publishes the asset listing",
        ["PG.StarWarsGame.LSP.Core/Symbols/GameIndexService.cs"] = "publishes the asset listing",
        ["PG.StarWarsGame.LSP.Server/Indexing/AssetCatalogBuilder.cs"] = "builds the asset listing",
        ["PG.StarWarsGame.LSP.Assets/Serialization/BaselineSerializer.cs"] = "reads the shipped game's listing",
        ["PG.StarWarsGame.LSP.Server/GameDidChangeWatchedFilesHandler.cs"] =
            "rebuilds the listing and the archives on a change",
        ["PG.StarWarsGame.LSP.Core/Diagnostics/DiagnosticsPublisherBase.cs"] =
            "revalidates when the listing changes: compares it, asks it nothing",
        // The archives the resolver reads.
        ["PG.StarWarsGame.LSP.Server/Assets/IMegEntryReader.cs"] = "defines the archive listing",
        ["PG.StarWarsGame.LSP.Server/Assets/MegArchiveSet.cs"] = "the archives",
        // The icons the resolver's mega texture tier reads.
        ["PG.StarWarsGame.LSP.Core/Assets/IIconNameIndex.cs"] = "defines the icon names",
        ["PG.StarWarsGame.LSP.Assets/Icons/IconCatalog.cs"] = "the icon catalog",
        ["PG.StarWarsGame.LSP.Assets/Icons/IconCatalogLoader.cs"] = "builds the icon catalog",
        ["PG.StarWarsGame.LSP.Server/Icons/IconCatalogProvider.cs"] = "caches the icon catalog",
        ["PG.StarWarsGame.LSP.Server/Icons/WorkspaceIconCatalog.cs"] = "the workspace's icon catalog",
        ["PG.StarWarsGame.LSP.Server/Icons/IconCatalogNameIndex.cs"] = "the icon names over the catalog",
        ["PG.StarWarsGame.LSP.Server/Project/ModProjectReloadService.cs"] = "drops the icon catalog on a reload",
        // The registrations.
        ["PG.StarWarsGame.LSP.Server/ServerConfigurator.cs"] = "registers the services"
    };

    [GeneratedRegex(Primitive)]
    private static partial Regex PrimitiveUse();

    private static string RepositoryRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !dir.EnumerateFiles("*.slnx").Any())
            dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("No solution above the test binaries.");
    }

    private static IEnumerable<string> ServerSources(string root)
    {
        return Directory.EnumerateDirectories(root, "PG.StarWarsGame.LSP.*")
            .Where(d => !d.EndsWith(".Tests") && !d.Contains("Client") && !d.Contains("BaselineBuilder")
                        && !d.EndsWith(".Testing"))
            .SelectMany(d => Directory.EnumerateFiles(d, "*.cs", SearchOption.AllDirectories))
            .Where(f => !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}")
                        && !f.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}"));
    }

    /// <summary>Each use of a primitive in one file, as <c>file:line code</c>; comments do not count.</summary>
    private static IEnumerable<string> Uses(string root, string file)
    {
        var relative = Path.GetRelativePath(root, file).Replace('\\', '/');
        if (BuildingBlocks.ContainsKey(relative))
            return [];

        var lines = File.ReadAllLines(file);
        return lines
            .Select((line, number) => (line, number))
            .Where(l => !l.line.TrimStart().StartsWith("//", StringComparison.Ordinal))
            .Where(l => !l.line.TrimStart().StartsWith("using ", StringComparison.Ordinal))
            .Where(l => PrimitiveUse().IsMatch(l.line))
            .Select(l => $"{relative}:{l.number + 1} {l.line.Trim()}");
    }

    [Fact]
    public void NoCodeAnswersAnAssetQuestionPastTheResolver()
    {
        var root = RepositoryRoot();
        var uses = ServerSources(root).SelectMany(file => Uses(root, file)).ToList();
        // Every use, one a line: the list is the work left.
        Assert.True(uses.Count == 0,
            $"{uses.Count} lookups past the resolver:\n" + string.Join("\n", uses));
    }
}