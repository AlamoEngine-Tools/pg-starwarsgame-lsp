// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;

namespace PG.StarWarsGame.LSP.Testing;

/// <summary>
///     The bodies of the <c>new T { ... }</c> object initialisers in a C# source text, for the
///     source-level checks that every diagnostic built by hand sets a code.
/// </summary>
/// <remarks>
///     A body ends at the brace that closes its opening one, counted, not at the next <c>};</c>: an
///     initialiser passed as an argument ends in <c>});</c>, and a scan for <c>};</c> skipped every
///     one of those without checking it. Braces in string literals are not told apart; an
///     interpolation's braces balance, and that is all these sources hold.
/// </remarks>
public static class ObjectInitialisers
{
    /// <summary>Each initialiser body of <paramref name="typeName" />, without its outer braces.</summary>
    public static IReadOnlyList<string> Bodies(string source, string typeName)
    {
        ArgumentNullException.ThrowIfNull(source);
        ArgumentException.ThrowIfNullOrEmpty(typeName);

        // The brace anchors the type name: `new DiagnosticRelatedInformation` shares the prefix.
        var opener = new Regex($@"\bnew {Regex.Escape(typeName)}\s*\{{");
        var bodies = new List<string>();

        foreach (Match match in opener.Matches(source))
        {
            var start = match.Index + match.Length;
            var depth = 1;
            var i = start;
            for (; i < source.Length && depth > 0; i++)
            {
                if (source[i] == '{') depth++;
                else if (source[i] == '}') depth--;
            }

            if (depth != 0)
                throw new InvalidOperationException(
                    $"The initialiser of {typeName} at offset {match.Index} never closes.");
            bodies.Add(source[start..(i - 1)]);
        }

        return bodies;
    }
}
