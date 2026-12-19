// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Loretta.CodeAnalysis;
using Loretta.CodeAnalysis.Lua.Syntax;

namespace PG.StarWarsGame.LSP.Lua.Analysis;

/// <summary>
///     The <c>require</c> calls of a script and the module each names: the one reading for the parser, the
///     analyzers and the locator. A module named by anything but a literal - a variable, a concatenation - is
///     no require anyone can follow, and is left out.
/// </summary>
internal static class LuaRequireCalls
{
    /// <summary>Every require call in written order, with the module's name and the literal that writes it.</summary>
    public static IEnumerable<(FunctionCallExpressionSyntax Call, string Module, SyntaxToken Literal)> In(
        SyntaxNode root)
    {
        foreach (var call in root.DescendantNodes().OfType<FunctionCallExpressionSyntax>())
            if (Of(call) is { } literal)
                yield return (call, literal.ValueText, literal);
    }

    /// <summary>The literal naming the module a call requires; null for any other call.</summary>
    private static SyntaxToken? Of(FunctionCallExpressionSyntax call)
    {
        if (call.Expression is not IdentifierNameSyntax { Name: "require" }) return null;

        return call.Argument switch
        {
            StringFunctionArgumentSyntax text => text.Expression.Token,
            ExpressionListFunctionArgumentSyntax list when list.Expressions.FirstOrDefault() is
                LiteralExpressionSyntax literal => literal.Token,
            _ => null
        };
    }
}