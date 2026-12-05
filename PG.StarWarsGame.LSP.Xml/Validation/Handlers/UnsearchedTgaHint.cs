// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     The sentence a missing texture's warning ends with when it is named as a <c>.dds</c> and its
///     <c>.tga</c> is listed: the game does not look for that <c>.tga</c> (#420, FR-5).
/// </summary>
internal static class UnsearchedTgaHint
{
    /// <summary>The sentence with a leading space, or empty when there is no such <c>.tga</c>.</summary>
    public static string Of(DiagnosticsContext ctx, string reference, IReadOnlyList<string> extensions)
    {
        return ctx.Names.UnsearchedTga(reference, extensions) is { } tga
            ? " " + ctx.Messages.Format("AssetFileExistence_GameDoesNotLookForTga", tga)
            : string.Empty;
    }
}