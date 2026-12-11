// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Xml;
using PG.StarWarsGame.LSP.Xml.Util;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     The asset names an asset tag's value holds, each with where it sits in the value: what the
///     existence and the format checks both read, so they cannot disagree about what a name is.
/// </summary>
internal static class AssetValueNames
{
    /// <summary>
    ///     Vanilla's "this slot carries no art" filler. <c>&lt;Icon_Alternate_Texture_Name&gt;</c>
    ///     is indexed BY ABILITY SLOT, so a slot with no icon still needs a word in it, and vanilla
    ///     writes this one - 23 occurrences in <c>commandbarcomponents.xml</c>, in both corpora. The
    ///     engine has no such string in it and simply fails to load the texture, which is what the
    ///     author meant to happen.
    /// </summary>
    private const string UnusedSlotMarker = "NOT_USED";

    /// <summary>Whether the tag's type lets its value hold several names.</summary>
    public static bool IsListValued(XmlValueType valueType)
    {
        return valueType is XmlValueType.NameReferenceList or XmlValueType.TypeReferenceList
            or XmlValueType.GameObjectTypeReferenceList;
    }

    /// <summary>
    ///     The names in <paramref name="raw" /> with where each one sits in it: several for a
    ///     list-typed tag, and exactly ONE otherwise - spaces included. A list's unused-slot filler is
    ///     no name and is left out.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Splitting every asset value on space is what made a model called
    ///         <c>CIS_Vazus Mandrake.alo</c> read as two missing files (issue #124). A space is not a
    ///         separator in an asset name: <c>Mt_commandbar.mtd</c> ships
    ///         <c>I_BUTTON_EV_MDU_GRENADE MORTAR.TGA</c>, and four vanilla <c>Icon_Name</c> values
    ///         carry one. The tag's own type is what says whether several names are allowed, so that
    ///         is what decides.
    ///     </para>
    ///     <para>
    ///         The offsets are into the UNTRIMMED raw value, so they stay valid against the fact's
    ///         own position even where the list runs across several lines. Tokenising the raw value
    ///         rather than the whitespace-collapsed one is what makes that possible; the tokens
    ///         themselves are identical either way, because collapsing runs of whitespace and then
    ///         splitting on space selects the same words.
    ///     </para>
    /// </remarks>
    public static IEnumerable<(string Name, int Offset, int Length)> Of(string raw, XmlValueType valueType)
    {
        if (!IsListValued(valueType))
        {
            var prepared = ListValueConstants.PrepareValueForSplit(raw);
            if (prepared.Length == 0)
                yield break;

            var start = 0;
            while (start < raw.Length && char.IsWhiteSpace(raw[start])) start++;
            var end = raw.Length;
            while (end > start && char.IsWhiteSpace(raw[end - 1])) end--;
            yield return (prepared, start, end - start);
            yield break;
        }

        var separators = ListValueConstants.GetListSeparators();
        var i = 0;
        while (i < raw.Length)
        {
            while (i < raw.Length && IsSeparator(raw[i])) i++;
            if (i >= raw.Length) yield break;

            var tokenStart = i;
            while (i < raw.Length && !IsSeparator(raw[i])) i++;
            var token = raw[tokenStart..i];
            // A slot filler, not a name. Only inside a list, where slots are what the value IS.
            if (!token.Equals(UnusedSlotMarker, StringComparison.OrdinalIgnoreCase))
                yield return (token, tokenStart, i - tokenStart);
        }

        bool IsSeparator(char c)
        {
            return char.IsWhiteSpace(c) || Array.IndexOf(separators, c) >= 0;
        }
    }

    /// <summary>
    ///     Each name in a list carries its own squiggle. A single value already covers exactly the span the
    ///     fact does, so it is left alone.
    /// </summary>
    public static XmlDiagnosticResult AtItem(XmlDiagnosticResult result, XmlTagValueFact fact, int offset,
        int length)
    {
        if (!IsListValued(fact.Tag.ValueType))
            return result;

        var (line, column) = XmlUtility.AdvancePosition(fact.Line, fact.Column, fact.RawValue, offset);
        return result with { OverrideLine = line, OverrideColumn = column, OverrideLength = length };
    }
}
