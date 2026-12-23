// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Core.Workspace;

/// <summary>
///     Default <see cref="IProjectLayerMap" />. Builds a list of (directory-URI-prefix, rank) entries
///     from the project layers and classifies a file by longest-prefix match, mirroring the
///     URI-prefix matching in <see cref="EaWXmlContext" />.
/// </summary>
public sealed class ProjectLayerMap : IProjectLayerMap
{
    private readonly IFileHelper _fileHelper;

    // Everything SetLayers derives, in one object replaced by one assignment. A reader takes the
    // reference once and reads the layers, prefixes, names and top rank of one load; held in four
    // fields written one after another, a reader between two of the writes saw new names with old
    // prefixes.
    private State _state = State.Empty;

    public ProjectLayerMap(IFileHelper fileHelper)
    {
        _fileHelper = fileHelper;
    }

    public IReadOnlyList<ProjectLayer> Layers => Volatile.Read(ref _state).Layers;

    public void SetLayers(IReadOnlyList<ProjectLayer> layers)
    {
        var prefixes = ImmutableArray.CreateBuilder<(string, int)>();
        var names = ImmutableDictionary.CreateBuilder<int, string>();
        var top = 0;

        foreach (var layer in layers)
        {
            names[layer.Rank] = layer.Name;
            if (layer.Rank > top) top = layer.Rank;

            foreach (var dir in layer.XmlDirectories
                         .Concat(layer.ScriptRoots)
                         .Concat(layer.TextRoots)
                         .Concat(layer.AssetRoots))
                prefixes.Add((ToPrefix(dir), layer.Rank));
        }

        // Longest prefix first so the first match in GetRank is the most specific.
        prefixes.Sort((a, b) => b.Item1.Length.CompareTo(a.Item1.Length));

        Volatile.Write(ref _state,
            new State([.. layers], prefixes.ToImmutable(), names.ToImmutable(), top));
    }

    public int GetRank(string fileUri)
    {
        return RankIn(Volatile.Read(ref _state), fileUri);
    }

    public string? GetLayerName(int rank)
    {
        return Volatile.Read(ref _state).Names.GetValueOrDefault(rank);
    }

    public (int Rank, string? Name) GetLayer(string fileUri)
    {
        var state = Volatile.Read(ref _state);
        var rank = RankIn(state, fileUri);
        return (rank, state.Names.GetValueOrDefault(rank));
    }

    private int RankIn(State state, string fileUri)
    {
        if (state.Prefixes.IsDefaultOrEmpty)
            return 0;

        // Folded, like every other lookup keyed by a document path: the same file arrives spelled
        // by the file system, by the client, and by the protocol's DocumentUri (which lowercases a
        // drive letter), and the engine calls those one file.
        var normalized = _fileHelper.NormalizeUri(fileUri);
        foreach (var (prefix, rank) in state.Prefixes)
            if (normalized.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                return rank;

        // Not under any known layer: treat as the top layer so ad-hoc opened files win.
        return state.TopRank;
    }

    private string ToPrefix(string directory)
    {
        var uri = directory.StartsWith("file://", StringComparison.OrdinalIgnoreCase)
            ? _fileHelper.NormalizeUri(directory)
            : _fileHelper.PathToFileUri(directory);
        return uri.TrimEnd('/') + '/';
    }

    /// <summary>The layers of one load and what is derived from them.</summary>
    private sealed record State(
        ImmutableArray<ProjectLayer> Layers,
        ImmutableArray<(string Prefix, int Rank)> Prefixes,
        ImmutableDictionary<int, string> Names,
        int TopRank)
    {
        public static readonly State Empty = new([], [], ImmutableDictionary<int, string>.Empty, 0);
    }
}
