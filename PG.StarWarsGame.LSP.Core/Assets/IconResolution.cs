// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Assets;

/// <summary>
///     Resolves an icon name to its pixels across the layers a project can supply icons from: the resolver hands
///     one out (<see cref="IGameAssetResolver.IconsAsync" />), and its mega texture tier reads the same one, so an
///     icon drawn and an icon located cannot disagree (#498).
/// </summary>
public interface IIconLookup
{
    /// <summary>
    ///     Resolves <paramref name="iconName" />, written with or without the <c>.TGA</c> suffix; null when no
    ///     layer supplies it.
    /// </summary>
    IconResolution? Resolve(string iconName);
}

/// <summary>Where a resolved icon's pixels came from.</summary>
public enum IconSource
{
    /// <summary>The workspace's own packed mega texture - what the game actually reads.</summary>
    WorkspaceMegaTexture,

    /// <summary>A raw source image in one of the project's configured icon folders.</summary>
    LooseSource,

    /// <summary>The base game's icons, baked into the baseline sidecar.</summary>
    Baseline
}

/// <summary>A resolved icon, and the story of how it resolved.</summary>
/// <param name="Png">PNG-encoded pixels.</param>
/// <param name="Source">Which layer supplied them.</param>
/// <param name="IsMegaTextureStale">
///     True when the workspace ships a mega texture that does NOT contain this icon while a raw
///     source for it does exist - i.e. the icon was drawn but never repacked. The preview still
///     renders (showing the author what they drew) but the game would not, which is precisely the
///     discrepancy worth warning about.
/// </param>
public sealed record IconResolution(byte[] Png, IconSource Source, bool IsMegaTextureStale = false)
{
    private readonly (int Width, int Height) _size =
        PngHeader.TryRead(Png, out var width, out var height) ? (width, height) : default;

    /// <summary>
    ///     The icon's natural width in pixels, or 0 when <see cref="Png" /> could not be read.
    /// </summary>
    /// <remarks>
    ///     Read from the PNG header rather than carried alongside the bytes, so it works the same
    ///     for every layer without changing how any of them are stored - notably without a baseline
    ///     sidecar format bump. Callers need it because the card sizes artwork by its natural
    ///     dimensions; a mod reskinning the chrome at a different size renders wrong otherwise.
    ///     Zero means "unknown, use a nominal size" - never a reason to fail the request.
    /// </remarks>
    public int Width => _size.Width;

    /// <inheritdoc cref="Width" />
    public int Height => _size.Height;
}