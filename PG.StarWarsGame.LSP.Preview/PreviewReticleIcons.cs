// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Assets.Icons;
using PG.StarWarsGame.LSP.Core.Assets;

namespace PG.StarWarsGame.LSP.Preview;

/// <summary>
///     Turns the reticle names <c>GameConstants</c> gives into the images the client draws.
/// </summary>
/// <remarks>
///     <para>
///         Through the GAME ASSET resolver, not the icon catalog. That was the mistake chunk R1
///         shipped and a live server exposed: the icon catalog scans a project's own
///         <c>SourceRoots</c>, which are empty unless a <c>pgproj</c> declares them, and it exists
///         for art a modder is drawing rather than for the game's own textures. A reticle is a
///         texture like any other, so it resolves out of <c>Data/Art/Textures/</c> through the tier
///         chain - the workspace shadowing the expansion shadowing the base game - exactly as
///         <c>GetModelTextureHandler</c> on the server has always done.
///     </para>
///     <para>
///         Decoded server-side to PNG rather than shipped raw. The client already decodes textures
///         for materials, but a reticle is chrome: it is wanted the moment the scene arrives, it is
///         64x64, and five of them cover a whole capital ship. Inlining them costs one small string
///         and saves a round trip per family before anything can be drawn.
///     </para>
/// </remarks>
public static class PreviewReticleIcons
{
    // What a PNG file starts with.
    private static ReadOnlySpan<byte> PngSignature => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    /// <summary>
    ///     Resolves each distinct name to a <c>data:image/png;base64,...</c> URI.
    /// </summary>
    /// <remarks>
    ///     A name that resolves nowhere, or resolves to something that will not decode, is left OUT
    ///     of the result rather than raising anything. A scene reads perfectly well without
    ///     reticles - a workspace with no game directory configured has no textures at all - and the
    ///     DTO documents the absence as a quiet omission.
    /// </remarks>
    public static IReadOnlyDictionary<string, string> Resolve(
        IGameAssetResolver assets, IEnumerable<string> names)
    {
        ArgumentNullException.ThrowIfNull(assets);
        ArgumentNullException.ThrowIfNull(names);

        var resolved = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        foreach (var name in names)
        {
            if (string.IsNullOrWhiteSpace(name) || resolved.ContainsKey(name))
                continue;

            // Case-insensitively keyed, so the same family named twice with different casing - which
            // the XML does - is read once.
            var png = Decode(assets, name.Trim());
            if (png is not null)
                resolved[name.Trim()] = "data:image/png;base64," + Convert.ToBase64String(png);
        }

        return resolved;
    }

    private static byte[]? Decode(IGameAssetResolver assets, string name)
    {
        // The game's texture lookup (#420): GameConstants writes the name with no suffix, so it is the
        // name's .dds that is opened, and a .tga or .png alone is not found.
        if (assets.LocateTexture(GameTextureName.Directory + name) is not { } found
            || assets.Read(found.RequestedPath) is not { } bytes)
            return null;

        // Decoded by content, as the game does. A PNG is already what the client wants; anything else
        // goes through the surface reader that the loose icon sources use, and the same writer.
        if (bytes.AsSpan().StartsWith(PngSignature))
            return bytes;

        try
        {
            using var stream = new MemoryStream(bytes);
            var surface = ImageSurface.Load(stream);

            return PngWriter.Write(surface.Width, surface.Height,
                surface.Crop(0, 0, surface.Width, surface.Height));
        }
        catch
        {
            // A file that will not decode is the same to the reader as one that is not there: no reticle.
            return null;
        }
    }
}