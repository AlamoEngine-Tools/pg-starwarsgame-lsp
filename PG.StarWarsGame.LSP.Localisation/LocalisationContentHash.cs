// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Localisation;

/// <summary>
///     A localisation file's version for the concurrency guard: the shared <see cref="ContentHasher" />,
///     written as the 16 hexadecimal digits the file's version travels as.
/// </summary>
public static class LocalisationContentHash
{
    public static string Compute(string text)
    {
        return unchecked((ulong)ContentHasher.Hash(text)).ToString("x16");
    }
}