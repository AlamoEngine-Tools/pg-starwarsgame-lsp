// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Loretta.CodeAnalysis;
using Loretta.CodeAnalysis.Lua;
using Loretta.CodeAnalysis.Lua.Syntax;
using Loretta.CodeAnalysis.Text;
using PG.StarWarsGame.LSP.Core;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;
using LspDiagnostic = OmniSharp.Extensions.LanguageServer.Protocol.Models.Diagnostic;
using LspDiagnosticCode = OmniSharp.Extensions.LanguageServer.Protocol.Models.DiagnosticCode;
using LspDiagnosticSeverity = OmniSharp.Extensions.LanguageServer.Protocol.Models.DiagnosticSeverity;
using LspPosition = OmniSharp.Extensions.LanguageServer.Protocol.Models.Position;
using LspRange = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Lua.Analysis;

/// <summary>
///     Syntax Lua 5.1 added, which the game's Lua 5.0.2 does not parse (#157). Measured on the game's
///     own lexer and parser: the unary operators are '-' and 'not', the binary ones have no '%', a
///     simple expression is never '...' and a primary one only '(' or a name ("unexpected symbol"
///     otherwise); a long string opens only on "[[", a long comment only on "--[[". A script that
///     fails to parse fails to load, and the game attaches no script. This server's parser and the
///     analyzer both read 5.1, so neither reports any of it. Counted: none in the EaW or FoC
///     scripts; two in about 10,000 files of 13 mods, both in one test file.
///     <para>
///         Also what one of the two parsers accepts and Lua 5.0 does not. A statement after
///         <c>break</c>, which the Lua 5.0 manual allows only as a block's last statement, passes both.
///         A label, which is Lua 5.2 (a statement starts with '(' or a name, so <c>::</c> does not
///         parse), passes the analyzer; a statement after <c>return</c> passes this server's parser.
///         Each of those two is said only while the parser that misses it speaks on syntax. None of
///         the three in the 635 EaW and FoC scripts.
///     </para>
/// </summary>
internal static class LuaVersionSyntaxAnalyzer
{
    public static IReadOnlyList<LspDiagnostic> Analyze(SyntaxTree tree, IMessageCatalog messages)
    {
        var diagnostics = new List<LspDiagnostic>();
        var root = tree.GetRoot();
        foreach (var node in root.DescendantNodes())
            switch (node)
            {
                case UnaryExpressionSyntax length when length.IsKind(SyntaxKind.LengthExpression):
                    diagnostics.Add(Diagnostic(length.OperatorToken.GetLocation(),
                        messages.Format("LuaVersionSyntax_Length")));
                    break;
                case BinaryExpressionSyntax modulo when modulo.IsKind(SyntaxKind.ModuloExpression):
                    diagnostics.Add(Diagnostic(modulo.OperatorToken.GetLocation(),
                        messages.Format("LuaVersionSyntax_Modulo")));
                    break;
                case VarArgExpressionSyntax varargs:
                    diagnostics.Add(Diagnostic(varargs.GetLocation(),
                        messages.Format("LuaVersionSyntax_Vararg")));
                    break;
                case StatementListSyntax block when FollowerOf<BreakStatementSyntax>(block) is { } follower:
                    diagnostics.Add(Diagnostic(follower.GetFirstToken().GetLocation(),
                        messages.Format("LuaVersionSyntax_AfterBreak")));
                    break;
            }

        foreach (var token in root.DescendantTokens())
            if (token.IsKind(SyntaxKind.StringLiteralToken) && token.Text.StartsWith("[=", StringComparison.Ordinal))
                diagnostics.Add(Diagnostic(token.GetLocation(), messages.Format("LuaVersionSyntax_LongString")));

        // The game's lexer opens a long comment only on "--[[": "--[=[" is a line comment there. One
        // line long, nothing changes; longer, every line after the first is read as code.
        foreach (var trivia in root.DescendantTrivia())
            if (trivia.IsKind(SyntaxKind.MultiLineCommentTrivia) &&
                trivia.ToString().StartsWith("--[=", StringComparison.Ordinal) &&
                trivia.GetLocation().GetLineSpan() is var span &&
                span.EndLinePosition.Line > span.StartLinePosition.Line)
                diagnostics.Add(Diagnostic(trivia.GetLocation(),
                    messages.Format("LuaVersionSyntax_LongComment")));

        return diagnostics;
    }

    /// <summary>
    ///     A statement after <c>return</c> in one block. Lua 5.0 and 5.1 alike allow <c>return</c> only
    ///     as a block's last statement; this server's parser accepts one after it, the analyzer reports
    ///     it as a syntax error. So this runs only where this server's parser speaks on syntax.
    /// </summary>
    public static IReadOnlyList<LspDiagnostic> StatementsAfterReturn(SyntaxTree tree, IMessageCatalog messages)
    {
        return
        [
            .. tree.GetRoot().DescendantNodes().OfType<StatementListSyntax>()
                .Select(FollowerOf<ReturnStatementSyntax>)
                .OfType<StatementSyntax>()
                .Select(follower => Diagnostic(follower.GetFirstToken().GetLocation(),
                    messages.Format("LuaVersionSyntax_AfterReturn")))
        ];
    }

    /// <summary>
    ///     A label, <c>::name::</c>. This server's parser reads Lua 5.1 and reports one as a syntax error;
    ///     the analyzer reads it without a word. So this runs only while the analyzer speaks on syntax.
    /// </summary>
    /// <remarks>
    ///     Found by its tokens, since the parse does not hold it: two colons side by side, which Lua 5.0
    ///     never has otherwise - a method call puts a name between them. With a name and a second pair
    ///     after it, the finding covers the whole label.
    /// </remarks>
    public static IReadOnlyList<LspDiagnostic> Labels(SyntaxTree tree, IMessageCatalog messages)
    {
        var tokens = tree.GetRoot().DescendantTokens(descendIntoTrivia: true).Where(t => !t.IsMissing).ToList();
        var diagnostics = new List<LspDiagnostic>();
        for (var i = 0; i + 1 < tokens.Count; i++)
        {
            if (!IsColonPair(tokens, i)) continue;

            var last = i + 1;
            if (i + 4 < tokens.Count && tokens[i + 2].IsKind(SyntaxKind.IdentifierToken) && IsColonPair(tokens, i + 3))
                last = i + 4;
            diagnostics.Add(Diagnostic(
                Location.Create(tree, TextSpan.FromBounds(tokens[i].SpanStart, tokens[last].Span.End)),
                messages.Format("LuaVersionSyntax_Label")));
            i = last;
        }

        return diagnostics;
    }

    private static bool IsColonPair(List<SyntaxToken> tokens, int at)
    {
        return tokens[at].IsKind(SyntaxKind.ColonToken) && tokens[at + 1].IsKind(SyntaxKind.ColonToken) &&
               tokens[at + 1].SpanStart == tokens[at].Span.End;
    }

    // The statement after the first T in the block, if one follows it. One per block: everything
    // after the first follower is past the same mistake.
    private static StatementSyntax? FollowerOf<T>(StatementListSyntax block) where T : StatementSyntax
    {
        var statements = block.Statements;
        for (var i = 0; i < statements.Count - 1; i++)
            if (statements[i] is T)
                return statements[i + 1];
        return null;
    }

    private static LspDiagnostic Diagnostic(Location location, string message)
    {
        var span = location.GetLineSpan();
        return new LspDiagnostic
        {
            Code = new LspDiagnosticCode(DiagnosticIds.LuaSyntaxNotInLua50.ToString()),
            Severity = DiagnosticIds.LuaSyntaxNotInLua50.DeclaredLevel.ToLsp(),
            Message = message,
            Range = new LspRange(
                new LspPosition(span.StartLinePosition.Line, span.StartLinePosition.Character),
                new LspPosition(span.EndLinePosition.Line, span.EndLinePosition.Character)),
            Source = AppProperties.LspServerId
        };
    }
}