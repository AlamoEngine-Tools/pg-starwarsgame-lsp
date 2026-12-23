// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Loretta.CodeAnalysis;

namespace PG.StarWarsGame.LSP.Lua.Analysis;

internal static class LuaRequireCallLocator
{
    /// <summary>
    ///     Finds the <c>require(...)</c> call whose string-argument span contains
    ///     <paramref name="line" />/<paramref name="character" />, if any.
    /// </summary>
    public static (string ArgText, int StartLine, int StartChar, int EndLine, int EndChar)? TryFindAt(
        SyntaxNode root, int line, int character)
    {
        foreach (var (_, module, literal) in LuaRequireCalls.In(root))
        {
            var span = literal.GetLocation().GetLineSpan();
            var (startLine, startChar) = (span.StartLinePosition.Line, span.StartLinePosition.Character);
            var (endLine, endChar) = (span.EndLinePosition.Line, span.EndLinePosition.Character);
            if (line < startLine || line > endLine) continue;
            if (line == startLine && character < startChar) continue;
            if (line == endLine && character > endChar) continue;

            return (module, startLine, startChar, endLine, endChar);
        }

        return null;
    }
}