// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Core.Diagnostics;

/// <summary>
///     The tags the engine matches byte for byte, and what it does when the spelling differs.
/// </summary>
/// <remarks>
///     <para>
///         The general rule is the opposite: the engine's tag tables upper-case a tag's name when they
///         are built and upper-case the element's name before each lookup, so casing is free for
///         everything they parse. The exceptions have a PARSER OF THEIR OWN that compares the name
///         exactly, and the schema marks them <see cref="XmlTagDefinition.CaseSensitive" /> (#458). This
///         class holds no list of them; it only words what a mis-cased one does where that is worth
///         more than the general sentence.
///     </para>
///     <para>
///         Measured in the 2024 x64 build: the plot manifest's child loop compares <c>Lua_Script</c>
///         with <c>_stricmp</c> and <c>Active_Plot</c> byte for byte, and that comparison alone makes
///         the plot active. Every other child, whatever its name, loads as a suspended plot - so the
///         engine never reads the name <c>Suspended_Plot</c>, and it is not case-sensitive.
///     </para>
/// </remarks>
public static class CaseSensitiveTags
{
    /// <summary>The consequence a tag-specific wording does not cover: the name is simply not this tag.</summary>
    private const string GeneralConsequenceKey = "CaseSensitiveTags_NotThisTag";

    /// <summary>What a mis-cased spelling does, by tag, where the engine does something specific.</summary>
    private static readonly Dictionary<string, string> Consequences = new(StringComparer.Ordinal)
    {
        // The comparison's result alone becomes the plot's active flag: any other spelling loads it suspended.
        ["Active_Plot"] = "CaseSensitiveTags_ActivePlot"
    };

    /// <summary>The tags with a wording of their own; each must be one the schema marks case-sensitive.</summary>
    public static IEnumerable<string> WordedTags => Consequences.Keys;

    /// <summary>
    ///     Whether this name is one of the few worth reading back out of the document text.
    /// </summary>
    /// <remarks>
    ///     Takes the name HAP already lower-cased, so the caller can skip the expensive part for the
    ///     overwhelming majority of elements. Without this the casing check reads the authored
    ///     spelling of EVERY tag in every file to answer "no" almost every time.
    /// </remarks>
    public static bool IsCandidate(ISchemaProvider schema, string lowerCasedName)
    {
        return CaseSensitiveDefinition(schema, lowerCasedName) is not null;
    }

    /// <summary>
    ///     The rule for a tag whose spelling the engine fixes and which is spelled otherwise, or null when
    ///     the spelling is right or casing is free - which it is for all but a handful.
    /// </summary>
    public static Rule? For(ISchemaProvider schema, string authoredName, out string expected)
    {
        var definition = CaseSensitiveDefinition(schema, authoredName);
        expected = definition?.Tag ?? string.Empty;
        if (definition is null || definition.Tag.Equals(authoredName, StringComparison.Ordinal)) return null;

        return new Rule(Consequences.GetValueOrDefault(definition.Tag, GeneralConsequenceKey));
    }

    private static XmlTagDefinition? CaseSensitiveDefinition(ISchemaProvider schema, string name)
    {
        return schema.GetAllTagDefinitions(name).FirstOrDefault(definition => definition.CaseSensitive);
    }

    /// <summary>What the engine does with a mis-spelled tag.</summary>
    /// <param name="ConsequenceKey">The catalogue key of the engine's behaviour, stated as behaviour, not as advice.</param>
    public sealed record Rule(string ConsequenceKey);
}