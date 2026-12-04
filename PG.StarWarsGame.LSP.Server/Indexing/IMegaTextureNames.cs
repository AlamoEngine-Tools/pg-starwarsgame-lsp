// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.Files.MTD.Services;

namespace PG.StarWarsGame.LSP.Server.Indexing;

/// <summary>
///     The icon names a mega texture's <c>.mtd</c> lists, as it records them: what the asset listing names a
///     project's own icons by (#498). Names only - the atlas is not read.
/// </summary>
public interface IMegaTextureNames
{
    /// <summary>The names <paramref name="mtdPath" /> lists, or none when it cannot be read.</summary>
    IReadOnlyList<string> NamesIn(string mtdPath);
}

/// <summary>The names of a real <c>.mtd</c>, through the library's reader.</summary>
public sealed class MtdMegaTextureNames(IMtdService mtd, ILogger<MtdMegaTextureNames> logger) : IMegaTextureNames
{
    public IReadOnlyList<string> NamesIn(string mtdPath)
    {
        try
        {
            return [.. mtd.LoadFile(mtdPath).Content.Select(entry => entry.FileName)];
        }
        catch (Exception e)
        {
            // An unreadable index lists nothing; the icon catalog reports the same file when it is built.
            logger.LogWarning(e, "Could not read the icon names of {Mtd}", mtdPath);
            return [];
        }
    }
}

/// <summary>No mega texture: a workspace whose icons are of no interest, and tests.</summary>
public sealed class NoMegaTextureNames : IMegaTextureNames
{
    public static readonly NoMegaTextureNames Instance = new();

    public IReadOnlyList<string> NamesIn(string mtdPath)
    {
        return [];
    }
}