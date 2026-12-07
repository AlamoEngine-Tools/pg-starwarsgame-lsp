// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     The campaign tuple readers take a fixed number of tokens per tag and drop the rest.
/// </summary>
/// <remarks>
///     Measured in the 2018 build: the game's XML reader takes two tokens for a per-faction value or
///     planet and three for a force deployment, and ignores anything after them. So <c>Rebel, 1000, Empire, 2000</c> sets
///     Rebel's credits and
///     silently loses Empire's - repeating the tag is the only way to give a second entry.
/// </remarks>
internal static class OneEntryPerTag
{
    /// <summary>
    ///     A warning when <paramref name="parts" /> holds more non-empty tokens than the engine reads,
    ///     or null when it does not.
    /// </summary>
    public static XmlDiagnosticResult? ExtraTokens(string tag, IReadOnlyList<string> parts, int read,
        IMessageCatalog messages)
    {
        var dropped = parts.Skip(read).Where(p => p.Length > 0).ToList();
        if (dropped.Count == 0) return null;

        var kept = string.Join(", ", parts.Take(read));
        return new XmlDiagnosticResult(
            messages.Format("OneEntryPerTag_OnlyIsReadIsDropped", kept, string.Join(", ", dropped), tag),
            // The entry the engine reads is intact; only the surplus is lost, so less than the
            // calling handler's Error for an entry it cannot read.
            Level: DiagnosticLevel.Warning);
    }
}