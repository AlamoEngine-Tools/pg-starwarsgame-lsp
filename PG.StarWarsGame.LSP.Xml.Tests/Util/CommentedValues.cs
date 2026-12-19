// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Xml;

namespace PG.StarWarsGame.LSP.Xml.Tests.Util;

/// <summary>
///     A value with a comment in each of its gaps, and what the file says at a reported position. The
///     game cuts a comment out of a value, so a comment changes where a name is written and nothing else.
/// </summary>
internal static class CommentedValues
{
    private static readonly string[] Comments =
    [
        "<!--Old,-->",
        "<!-- Alpha, Beta, Gamma -->",
        "\r\n\t\t<!--Old,\r\n\t\tBeta, -->\r\n\t\t"
    ];

    /// <summary><paramref name="value" /> with one comment before it, after it, and on both sides of each comma.</summary>
    public static IEnumerable<string> Of(string value)
    {
        var gaps = new SortedSet<int> { 0, value.Length };
        for (var i = 0; i < value.Length; i++)
            if (value[i] == ',')
            {
                gaps.Add(i);
                gaps.Add(i + 1);
            }

        return from gap in gaps from comment in Comments select value.Insert(gap, comment);
    }

    /// <summary>What <paramref name="xml" /> says at a position (0-based).</summary>
    public static string TextAt(string xml, int line, int column, int length)
    {
        var start = XmlUtility.PositionToOffset(xml, line, column);
        return xml.Substring(start, Math.Min(length, xml.Length - start));
    }
}