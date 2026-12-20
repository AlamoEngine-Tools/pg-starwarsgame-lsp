// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Xml;

namespace PG.StarWarsGame.LSP.Core.Symbols;

/// <summary>
///     The factions a game object declares in its own <c>Affiliation</c> tags (#286).
/// </summary>
/// <remarks>
///     <para>
///         The schema declares the tag a name list with <c>repeatMode: add</c>, so every occurrence
///         adds its names after the earlier ones; they are kept as written, repeats included, since
///         the engine keeps them too. A blank value or <c>TBD</c> writes nothing.
///     </para>
///     <para>
///         The reader both indexing paths share: the workspace parser reads an element's children,
///         the baseline's facts reader a shipped file's, and neither may disagree with the other.
///         Nothing here resolves variants - that needs the index, so it lives in
///         <c>GameIndex.AffiliationOf</c>.
///     </para>
/// </remarks>
public static class ObjectAffiliation
{
    /// <summary>The tag a game object names its factions in.</summary>
    private const string TagName = "Affiliation";

    /// <summary>
    ///     The faction names of every <c>Affiliation</c> tag among <paramref name="tags" />, in order;
    ///     null when none writes a value.
    /// </summary>
    public static string[]? FromTags(IEnumerable<(string TagName, string Value)> tags)
    {
        List<string>? names = null;
        foreach (var (tagName, value) in tags)
        {
            if (!tagName.Equals(TagName, StringComparison.OrdinalIgnoreCase) || EngineTagValue.IsWithheld(value))
                continue;

            names ??= [];
            names.AddRange(XmlUtility.SplitList(value));
        }

        return names is { Count: > 0 } ? [.. names] : null;
    }
}