// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Assets.Models;
using PG.StarWarsGame.LSP.Core.Assets;

namespace PG.StarWarsGame.LSP.Server.Preview;

/// <summary>The parsed model the inspector reads: what is inside it, and every page of its tables.</summary>
public interface IInspectedModels
{
    /// <summary>The model of <paramref name="reference" />, parsed whole; null when it resolves nowhere.</summary>
    /// <exception cref="AloFormatException">The file is no model the reader takes.</exception>
    AlamoModelContent? Read(string reference);
}

/// <summary>
///     Keeps the model the inspector asked about last, parsed, for as long as it goes on asking.
/// </summary>
/// <remarks>
///     <para>
///         A table is asked for page by page, and every page read and parsed the whole file again.
///         MEASURED on a large mod of 7,934 models: a 5 MB model, the 90th percentile, reads in 4 ms and
///         parses in 3 ms; the largest, 81 MB, reads in 56 ms and parses in 85 ms, and its parsed form
///         holds 63 MB.
///     </para>
///     <para>
///         So one model is kept and no more, and it is let go once nothing has asked for it for
///         <see cref="DefaultHold" />: paging through a table parses once, and an inspector left open
///         does not hold a model for the session. A model is the same while its bytes hash the same,
///         by <see cref="IPreviewAssetFingerprints" />: a loose file that was not written since is not
///         read again, an archive's entry is read for its hash and not parsed again.
///     </para>
/// </remarks>
public sealed class InspectedModels : IInspectedModels, IDisposable
{
    /// <summary>How long the last model is kept after the last request for it.</summary>
    public static readonly TimeSpan DefaultHold = TimeSpan.FromSeconds(30);

    private readonly IGameAssetResolver _assets;
    private readonly IPreviewAssetFingerprints _fingerprints;
    private readonly Lock _gate = new();
    private readonly TimeSpan _hold;
    private readonly Timer _letGo;
    private readonly Func<byte[], AlamoModelContent> _parse;
    private Kept? _kept;

    public InspectedModels(IGameAssetResolver assets, IPreviewAssetFingerprints fingerprints)
        : this(assets, fingerprints, DefaultHold, bytes => AloModelReader.Read(bytes))
    {
    }

    /// <param name="assets">Where a model's name resolves.</param>
    /// <param name="fingerprints">What says whether a file is still the one that was parsed.</param>
    /// <param name="hold">How long the last model is kept after the last request for it.</param>
    /// <param name="parse">
    ///     The parse, geometry included: the mesh panel reports vertex and triangle counts per mesh, and
    ///     a parse without geometry leaves every one of them at zero.
    /// </param>
    internal InspectedModels(IGameAssetResolver assets, IPreviewAssetFingerprints fingerprints, TimeSpan hold,
        Func<byte[], AlamoModelContent> parse)
    {
        _assets = assets;
        _fingerprints = fingerprints;
        _hold = hold;
        _parse = parse;
        _letGo = new Timer(_ =>
        {
            lock (_gate)
            {
                _kept = null;
            }
        }, null, Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
    }

    /// <summary>Whether a parsed model is kept right now.</summary>
    internal bool Holds
    {
        get
        {
            lock (_gate)
            {
                return _kept is not null;
            }
        }
    }

    public void Dispose()
    {
        _letGo.Dispose();
    }

    public AlamoModelContent? Read(string reference)
    {
        // One at a time: the detail and the first page of a table are asked for together, and the
        // second of them takes what the first parsed.
        lock (_gate)
        {
            var identity = _fingerprints.Identify(_assets.ModelPath(reference));
            if (identity is null)
                return null;

            var path = identity.Location.ResolvedPath;
            if (_kept is { } kept && kept.Hash == identity.Hash
                                  && string.Equals(kept.Path, path, StringComparison.OrdinalIgnoreCase))
            {
                _letGo.Change(_hold, Timeout.InfiniteTimeSpan);
                return kept.Model;
            }

            var bytes = identity.Bytes();
            if (bytes is null)
                return null;

            var model = _parse(bytes);
            _kept = new Kept(path, identity.Hash, model);
            _letGo.Change(_hold, Timeout.InfiniteTimeSpan);
            return model;
        }
    }

    private sealed record Kept(string Path, string Hash, AlamoModelContent Model);
}
