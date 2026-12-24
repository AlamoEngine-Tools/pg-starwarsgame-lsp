// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Loretta.CodeAnalysis;
using Loretta.CodeAnalysis.Lua.Syntax;

namespace PG.StarWarsGame.LSP.Lua.Analysis;

/// <summary>
///     The <c>require</c> calls of a script and the module each names: the one reading for the parser, the
///     analyzers and the locator. A module named by anything but a literal - a variable, a concatenation -
///     names no one file: <see cref="ComputedIn" /> tells what it may load.
/// </summary>
internal static class LuaRequireCalls
{
    private const string AnyText = "*";

    /// <summary>Every require call in written order, with the module's name and the literal that writes it.</summary>
    public static IEnumerable<(FunctionCallExpressionSyntax Call, string Module, SyntaxToken Literal)> In(
        SyntaxNode root)
    {
        foreach (var call in root.DescendantNodes().OfType<FunctionCallExpressionSyntax>())
            if (Of(call) is { } literal)
                yield return (call, literal.ValueText, literal);
    }

    /// <summary>
    ///     What each require with a computed name may load, in written order: the text the script puts the
    ///     name together from, with <c>*</c> for each part only the running script knows.
    /// </summary>
    public static IEnumerable<string> ComputedIn(SyntaxNode root)
    {
        foreach (var call in root.DescendantNodes().OfType<FunctionCallExpressionSyntax>())
            if (IsRequire(call) && Of(call) is null &&
                call.Argument is ExpressionListFunctionArgumentSyntax list &&
                list.Expressions.FirstOrDefault() is { } name)
                yield return TextOf(name);
    }

    private static string TextOf(ExpressionSyntax name)
    {
        switch (name)
        {
            case LiteralExpressionSyntax { Token.Value: string text }:
                return text.Replace('\\', '/');
            case ParenthesizedExpressionSyntax inner:
                return TextOf(inner.Expression);
            case BinaryExpressionSyntax { OperatorToken.Text: ".." } both:
                var (left, right) = (TextOf(both.Left), TextOf(both.Right));
                return left.EndsWith(AnyText, StringComparison.Ordinal) &&
                       right.StartsWith(AnyText, StringComparison.Ordinal)
                    ? left + right[AnyText.Length..]
                    : left + right;
            default:
                return AnyText;
        }
    }

    private static bool IsRequire(FunctionCallExpressionSyntax call)
    {
        return call.Expression is IdentifierNameSyntax { Name: "require" };
    }

    /// <summary>The literal naming the module a call requires; null for any other call.</summary>
    private static SyntaxToken? Of(FunctionCallExpressionSyntax call)
    {
        if (!IsRequire(call)) return null;

        return call.Argument switch
        {
            StringFunctionArgumentSyntax text => text.Expression.Token,
            ExpressionListFunctionArgumentSyntax list when list.Expressions.FirstOrDefault() is
                LiteralExpressionSyntax literal => literal.Token,
            _ => null
        };
    }
}