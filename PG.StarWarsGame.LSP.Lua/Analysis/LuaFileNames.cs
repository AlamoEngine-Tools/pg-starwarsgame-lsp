// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Runtime.CompilerServices;
using Loretta.CodeAnalysis;
using Loretta.CodeAnalysis.Lua;
using Loretta.CodeAnalysis.Lua.Syntax;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Lua.Analysis;

/// <summary>
///     What a file shares with the scripts of its Lua state: the globals it takes from the state and
///     the ones it gives to it. A table's member is a name too, <c>Table.Member</c>, one level deep,
///     since a file may add to a table another file defines.
/// </summary>
internal sealed class LuaFileNames
{
    // The member of a write by a computed key: any use of the table may read it.
    private const string AnyMember = "[]";

    private readonly HashSet<string> _gives = new(StringComparer.Ordinal);
    private readonly HashSet<string> _members = new(StringComparer.Ordinal);
    private readonly HashSet<string> _names = new(StringComparer.Ordinal);

    // Names used at a place that does not first check whether they are there.
    private readonly HashSet<string> _needed = new(StringComparer.Ordinal);
    private readonly HashSet<string> _texts = new(StringComparer.Ordinal);

    // Tables used other than by a member's name: handed on, walked, read by a computed key.
    private readonly HashSet<string> _wholeTables = new(StringComparer.Ordinal);

    private LuaFileNames()
    {
    }

    /// <summary>
    ///     The global functions the file declares, the globals it assigns at file level or in a
    ///     function, and the members it writes into a global table.
    /// </summary>
    public IReadOnlySet<string> Gives => _gives;

    /// <summary>The globals the file fails without, as <see cref="Needs" /> reads them, no member among them.</summary>
    public IReadOnlySet<string> Needed => _needed;

    /// <summary>The names of a file; a local or a parameter is none.</summary>
    public static LuaFileNames Of(SyntaxTree tree)
    {
        var file = new LuaFileNames();
        var script = new Script([tree]);
        foreach (var node in tree.GetRoot().DescendantNodes())
            switch (node)
            {
                // The engine's own: what loads a file is no name a file gives.
                case IdentifierNameSyntax { Name: "require" }:
                    break;
                case IdentifierNameSyntax identifier when IsGlobal(script, identifier):
                    file._names.Add(identifier.Name);
                    if (!file._needed.Contains(identifier.Name) && !IsCheckedFor(identifier))
                        file._needed.Add(identifier.Name);
                    if (MemberOf(identifier) is { } member) file._members.Add(Member(identifier.Name, member));
                    // Writing AetUtil = {} reads no member of it.
                    else if (identifier.Parent is not AssignmentStatementSyntax)
                        file._wholeTables.Add(identifier.Name);
                    break;
                case FunctionDeclarationStatementSyntax { Name: SimpleFunctionNameSyntax name }:
                    file._gives.Add(name.Name.Text);
                    break;
                case FunctionDeclarationStatementSyntax function
                    when TableOf(function) is { } table && IsGlobal(script, table):
                    file._names.Add(table.Name.Text);
                    file._needed.Add(table.Name.Text);
                    file._gives.Add(Member(table.Name.Text, MemberOf(table) ?? AnyMember));
                    break;
                case AssignmentStatementSyntax assignment:
                    foreach (var target in assignment.Variables)
                        if (AssignedName(target) is { } written && IsGlobal(script, written))
                            file._gives.Add(written == target
                                ? written.Name
                                : Member(written.Name, MemberOf(written) ?? AnyMember));
                    break;
                case LiteralExpressionSyntax { Token.Value: string text } literal when !NamesAModule(literal):
                    file._texts.Add(text);
                    break;
            }

        return file;
    }

    /// <summary>
    ///     Whether the file takes this name from its state: it reads or calls it, or a string names it
    ///     for the game to call, as <c>Create_Thread("Name")</c> does. A member counts as taken when its
    ///     table is used as a whole.
    /// </summary>
    public bool Takes(string name)
    {
        var dot = name.IndexOf('.');
        if (dot < 0) return Uses(name, _names);

        var table = name[..dot];
        return _members.Contains(name) || _wholeTables.Contains(table) ||
               (name.AsSpan(dot + 1).SequenceEqual(AnyMember) && _names.Contains(table));
    }

    /// <summary>
    ///     Whether the file fails without a name it takes: not one it only uses under an <c>if</c> that
    ///     checks for it, as the state machine library uses <c>PG_Story_Mode_Init</c>.
    /// </summary>
    public bool Needs(string name)
    {
        return name.Contains('.') ? Takes(name) : Uses(name, _needed);
    }

    private bool Uses(string name, HashSet<string> names)
    {
        return names.Contains(name) || _texts.Contains(name);
    }

    /// <summary>
    ///     The table a function is written into, <c>AetUtil</c> of <c>AetUtil.Inner.Run</c>; null for a
    ///     function that is a global of its own.
    /// </summary>
    public static SimpleFunctionNameSyntax? TableOf(FunctionDeclarationStatementSyntax function)
    {
        var name = function.Name;
        while (true)
            switch (name)
            {
                case MemberFunctionNameSyntax member:
                    name = member.BaseName;
                    break;
                case MethodFunctionNameSyntax method:
                    name = method.BaseName;
                    break;
                default:
                    return name == function.Name ? null : name as SimpleFunctionNameSyntax;
            }
    }

    // The global or table an assignment writes: AetUtil of AetUtil, AetUtil.Count and AetUtil[1].Count.
    private static IdentifierNameSyntax? AssignedName(ExpressionSyntax target)
    {
        while (true)
            switch (target)
            {
                case IdentifierNameSyntax name:
                    return name;
                case MemberAccessExpressionSyntax access:
                    target = access.Expression;
                    break;
                case ElementAccessExpressionSyntax access:
                    target = access.Expression;
                    break;
                default:
                    return null;
            }
    }

    /// <summary>The member the table is named with; null when it is used in any other way.</summary>
    private static string? MemberOf(SyntaxNode table)
    {
        return table.Parent switch
        {
            MemberAccessExpressionSyntax access when access.Expression == table => access.MemberName.Text,
            MethodCallExpressionSyntax call when call.Expression == table => call.Identifier.Text,
            ElementAccessExpressionSyntax
            {
                KeyExpression: LiteralExpressionSyntax { Token.Value: string key }
            } access when access.Expression == table => key,
            MemberFunctionNameSyntax function => function.Name.Text,
            MethodFunctionNameSyntax function => function.Name.Text,
            _ => null
        };
    }

    /// <summary>
    ///     Whether the name stands under an <c>if</c> or <c>elseif</c> that checks whether it is there,
    ///     the condition itself included: the script works without it.
    /// </summary>
    public static bool IsCheckedFor(IdentifierNameSyntax identifier)
    {
        return identifier.Ancestors().Any(node => node switch
        {
            IfStatementSyntax branch => Checks(branch.Condition),
            ElseIfClauseSyntax branch => Checks(branch.Condition),
            _ => false
        });

        // The bare name, its negation or a comparison with nil, alone or among and and or.
        bool Checks(ExpressionSyntax condition)
        {
            return condition switch
            {
                IdentifierNameSyntax name => name.Name == identifier.Name,
                ParenthesizedExpressionSyntax inner => Checks(inner.Expression),
                UnaryExpressionSyntax { OperatorToken.Text: "not" } negated => Checks(negated.Operand),
                BinaryExpressionSyntax { OperatorToken.Text: "and" or "or" } both =>
                    Checks(both.Left) || Checks(both.Right),
                BinaryExpressionSyntax { OperatorToken.Text: "==" or "~=" } compared =>
                    (IsNil(compared.Left) && Checks(compared.Right)) ||
                    (IsNil(compared.Right) && Checks(compared.Left)),
                _ => false
            };
        }
    }

    private static bool IsNil(ExpressionSyntax expression)
    {
        return expression is LiteralExpressionSyntax { Token.Text: "nil" };
    }

    private static bool IsGlobal(Script script, SyntaxNode name)
    {
        return script.GetVariable(name) is null or { Kind: VariableKind.Global };
    }

    private static bool NamesAModule(LiteralExpressionSyntax literal)
    {
        return literal.Parent?.Parent is FunctionCallExpressionSyntax
        {
            Expression: IdentifierNameSyntax { Name: "require" }
        };
    }

    private static string Member(string table, string member)
    {
        return $"{table}.{member}";
    }
}

/// <summary>
///     The <see cref="LuaFileNames" /> of the indexed files, read off a file's parse the first time a
///     rule asks and kept as long as the index holds that version of the file.
/// </summary>
/// <param name="treeOf">The parse of an indexed file by its URI, null when it cannot be read.</param>
internal sealed class LuaIndexedFileNames(
    IReadOnlyDictionary<string, DocumentIndex> documents,
    Func<string, SyntaxTree?> treeOf)
{
    private static readonly ConditionalWeakTable<DocumentIndex, LuaFileNames> s_known = new();

    private const string UnreadMark = "?";

    /// <summary>The names of an indexed file, null when it cannot be read.</summary>
    public LuaFileNames? Of(string uri)
    {
        if (!documents.TryGetValue(uri, out var document)) return null;
        if (s_known.TryGetValue(document, out var known)) return known;
        if (treeOf(uri) is not { } tree) return null;

        var names = LuaFileNames.Of(tree);
        s_known.AddOrUpdate(document, names);
        return names;
    }

    /// <summary>
    ///     What a file gives to its state, its task forces included, which the engine creates from a
    ///     table and only the index names, and the <see cref="Unread" /> modules it loads.
    /// </summary>
    public IEnumerable<string> GivenBy(string uri)
    {
        return DefinedIn(uri).Concat(Of(uri)?.Gives ?? Enumerable.Empty<string>())
            .Concat(UnreadModulesOf(uri).Select(Unread));
    }

    /// <summary>The part of <see cref="GivenBy" /> the index holds.</summary>
    public IEnumerable<string> DefinedIn(string uri)
    {
        return documents.TryGetValue(uri, out var document)
            ? document.Symbols.Where(s => s.Kind.IsLuaName()).Select(s => s.Id)
            : [];
    }

    /// <summary>
    ///     A module no indexed file answers for, such as a library only the game holds, written as a
    ///     name no Lua global has: what it defines is not known.
    /// </summary>
    public static string Unread(string module)
    {
        return UnreadMark + module.Replace('\\', '/').ToLowerInvariant();
    }

    /// <summary>Whether the name is an <see cref="Unread" /> module.</summary>
    public static bool IsUnread(string name)
    {
        return name.StartsWith(UnreadMark, StringComparison.Ordinal);
    }

    /// <summary>The modules an indexed file requires that no indexed file answers for, as written.</summary>
    public IEnumerable<string> UnreadModulesOf(string uri)
    {
        return documents.TryGetValue(uri, out var document) && !document.RequireArgs.IsDefaultOrEmpty
            ? document.RequireArgs.Where(module => LuaRequireResolver.Resolve(module, documents) is null)
            : [];
    }
}
