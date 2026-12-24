// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Loretta.CodeAnalysis.Lua.Syntax;
using Newtonsoft.Json.Linq;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Client.Capabilities;
using OmniSharp.Extensions.LanguageServer.Protocol.Document;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Diagnostics.Suppression;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Lua.Parsing;
using LspRange = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Lua;

public sealed class LuaCodeActionHandler : CodeActionHandlerBase
{
    private readonly IMessageCatalog _messages;
    private readonly IFileHelper _fileHelper;
    private readonly IGameWorkspaceHost _workspaceHost;

    public LuaCodeActionHandler(IGameWorkspaceHost workspaceHost, IFileHelper fileHelper,
        IMessageCatalog messages)
    {
        _workspaceHost = workspaceHost;
        _fileHelper = fileHelper;
        _messages = messages;
    }

    public override Task<CommandOrCodeActionContainer?> Handle(CodeActionParams request, CancellationToken ct)
    {
        var uri = request.TextDocument.Uri;

        var actions = request.Context.Diagnostics
            .Where(d => d.Code?.IsString == true)
            .SelectMany(d => BuildActionsForDiagnostic(uri, d, request.Context.Diagnostics))
            .Where(a => a is not null)
            .Cast<CommandOrCodeAction>();

        return Task.FromResult<CommandOrCodeActionContainer?>(new CommandOrCodeActionContainer(actions));
    }

    public override Task<CodeAction> Handle(CodeAction request, CancellationToken ct)
    {
        return Task.FromResult(request);
    }

    protected override CodeActionRegistrationOptions CreateRegistrationOptions(
        CodeActionCapability capability, ClientCapabilities clientCapabilities)
    {
        return new CodeActionRegistrationOptions
        {
            DocumentSelector = TextDocumentSelector.ForLanguage("lua"),
            CodeActionKinds = new Container<CodeActionKind>(CodeActionKind.QuickFix),
            ResolveProvider = false
        };
    }

    private IEnumerable<CommandOrCodeAction?> BuildActionsForDiagnostic(
        DocumentUri docUri, Diagnostic d, Container<Diagnostic> allDiagnostics)
    {
        // if/else rather than a switch: diagnostic ids are values from the catalogue, not compile-
        // time constants, which is the price of having one place that assigns them.
        if (!DiagnosticId.TryParse(d.Code?.String, out var id)) yield break;

        // Offered on everything with an id, including Loretta's syntax errors - anything reportable
        // is something a user may have a reason to silence.
        foreach (var a in BuildSuppressionActions(docUri, d, id))
            yield return a;

        if (id == DiagnosticIds.LuaRedundantRequire)
            yield return BuildRemoveCallAction(docUri, d,
                _messages.Format("LuaCodeAction_RemoveRedundantRequire"));
        else if (id == DiagnosticIds.LuaDuplicateRequire)
            yield return BuildRemoveCallAction(docUri, d,
                _messages.Format("LuaCodeAction_RemoveDuplicateRequire"));
        else if (id == DiagnosticIds.LuaUnusedRequire)
            yield return BuildRemoveCallAction(docUri, d,
                _messages.Format("LuaCodeAction_RemoveUnusedRequire"));
        else if (id == DiagnosticIds.LuaGlobalNotRequired)
            foreach (var a in BuildAddRequireActions(docUri, d))
                yield return a;
        else if (id == DiagnosticIds.LuaEngineUpvalue)
            foreach (var a in BuildUpvalueActions(docUri, d, allDiagnostics))
                yield return a;
    }

    /// <summary>
    ///     The suppression scopes, anchored to Lua: the reported line, the function enclosing it,
    ///     and the top of the file.
    /// </summary>
    private IEnumerable<CommandOrCodeAction> BuildSuppressionActions(
        DocumentUri docUri, Diagnostic d, DiagnosticId id)
    {
        var uriString = _fileHelper.NormalizeUri(docUri.ToString());
        if (!_workspaceHost.TryGetOrReadFromDisk(_fileHelper, uriString, out var doc))
            return [];

        var lines = doc.Text.Split('\n');
        var line = d.Range.Start.Line;
        var points = new List<SuppressionInsertionPoint> { new(SuppressionScope.Node, line) };

        if (EnclosingFunctionLine(doc.Text, line) is { } functionLine)
            points.Add(new SuppressionInsertionPoint(
                SuppressionScope.Object, functionLine + 1,
                _messages.Format("LuaCodeAction_FunctionTarget")));

        points.Add(new SuppressionInsertionPoint(SuppressionScope.File, 0));

        return SuppressionCodeActionBuilder.Build(
            docUri, d, id, SuppressionCommentFormat.Lua, lines, points, _messages);
    }

    /// <summary>
    ///     Declaration line of the innermost function containing <paramref name="line" />, or null
    ///     when the diagnostic sits at file level and there is no function scope to offer.
    /// </summary>
    private static int? EnclosingFunctionLine(string text, int line)
    {
        var parsed = ParsedLuaDocument.Parse(text);
        var sourceText = parsed.Tree.GetText();
        if (line < 0 || line >= sourceText.Lines.Count) return null;

        var position = sourceText.Lines[line].Start;
        var token = parsed.Tree.GetRoot().FindToken(position, true);

        for (var n = token.Parent; n is not null; n = n.Parent)
            if (n is FunctionDeclarationStatementSyntax
                or LocalFunctionDeclarationStatementSyntax
                or AnonymousFunctionExpressionSyntax)
                return sourceText.Lines.GetLinePosition(n.SpanStart).Line;

        return null;
    }

    private IEnumerable<CommandOrCodeAction> BuildUpvalueActions(
        DocumentUri docUri, Diagnostic d, Container<Diagnostic> allDiagnostics)
    {
        if (d.RelatedInformation is null || d.RelatedInformation.Count() < 2)
            yield break;

        // The upvalue check sends the local's declaration first and the capturing function second;
        // a layer's stamp may follow them. They are taken by place, never by their text, which is
        // the catalogue's and translated.
        var relInfoList = d.RelatedInformation.ToList();
        var declLine = relInfoList[0].Location.Range.Start.Line;
        var funcDeclLine = relInfoList[1].Location.Range.Start.Line;

        // "Suppress with ---@upvalue-ok" - always available
        yield return BuildSuppressUpvalueAction(docUri, d, declLine);

        // "Move local inside function" - only when exactly one function captures this local
        var upvalueCode = DiagnosticIds.LuaEngineUpvalue.ToString();
        var sameDeclCount = allDiagnostics.Count(other =>
            other.Code?.String == upvalueCode &&
            other.RelatedInformation?.FirstOrDefault() is { } otherLocal &&
            otherLocal.Location.Range.Start.Line == declLine);

        if (sameDeclCount == 1)
        {
            var moveAction = BuildMoveLocalIntoFunctionAction(docUri, d, declLine, funcDeclLine);
            if (moveAction is not null)
                yield return moveAction;
        }
    }

    private CommandOrCodeAction BuildSuppressUpvalueAction(
        DocumentUri docUri, Diagnostic d, int declLine)
    {
        var insertRange = new LspRange(new Position(declLine, 0), new Position(declLine, 0));

        return new CommandOrCodeAction(new CodeAction
        {
            Title = _messages.Format("LuaCodeAction_SuppressUpvalueOk"),
            Kind = CodeActionKind.QuickFix,
            Diagnostics = new Container<Diagnostic>(d),
            IsPreferred = false,
            Edit = new WorkspaceEdit
            {
                Changes = new Dictionary<DocumentUri, IEnumerable<TextEdit>>
                {
                    [docUri] = [new TextEdit { Range = insertRange, NewText = "---@upvalue-ok\n" }]
                }
            }
        });
    }

    private CommandOrCodeAction? BuildMoveLocalIntoFunctionAction(
        DocumentUri docUri, Diagnostic d, int declLine, int funcDeclLine)
    {
        var uriString = _fileHelper.NormalizeUri(docUri.ToString());
        if (!_workspaceHost.TryGetOrReadFromDisk(_fileHelper, uriString, out var doc))
            return null;

        var lines = doc.Text.Split('\n');
        if (declLine >= lines.Length)
            return null;

        // The move carries one line: a local function, or a declaration running over several lines,
        // would be cut in half.
        if (!IsOneLineLocalVariable(doc.Text, declLine))
            return null;

        var declText = lines[declLine].TrimEnd('\r').TrimStart();
        var funcBodyLine = funcDeclLine + 1;

        var deleteRange = new LspRange(new Position(declLine, 0), new Position(declLine + 1, 0));
        var insertRange = new LspRange(new Position(funcBodyLine, 0), new Position(funcBodyLine, 0));

        return new CommandOrCodeAction(new CodeAction
        {
            Title = _messages.Format("LuaCodeAction_MoveLocalInsideFunction"),
            Kind = CodeActionKind.QuickFix,
            Diagnostics = new Container<Diagnostic>(d),
            IsPreferred = true,
            Edit = new WorkspaceEdit
            {
                Changes = new Dictionary<DocumentUri, IEnumerable<TextEdit>>
                {
                    [docUri] =
                    [
                        new TextEdit { Range = deleteRange, NewText = "" },
                        new TextEdit { Range = insertRange, NewText = "    " + declText + "\n" }
                    ]
                }
            }
        });
    }

    private static bool IsOneLineLocalVariable(string text, int line)
    {
        var tree = ParsedLuaDocument.Parse(text).Tree;
        return tree.GetRoot().DescendantNodes().OfType<LocalVariableDeclarationStatementSyntax>()
            .Select(s => s.GetLocation().GetLineSpan())
            .Any(span => span.StartLinePosition.Line == line && span.EndLinePosition.Line == line);
    }

    /// <summary>
    ///     One action per file defining the global, each adding the <c>require</c> the analyzer put in
    ///     the diagnostic's data. None is preferred when the global is defined in more than one file.
    /// </summary>
    private IEnumerable<CodeAction> BuildAddRequireActions(DocumentUri docUri, Diagnostic d)
    {
        if (d.Data?["addRequire"] is not JObject add || add["names"] is not JArray names) yield break;
        var at = new Position((int)add["line"]!, (int)add["character"]!);
        var prefix = (string?)add["prefix"] ?? "";

        foreach (var name in names.Select(n => (string?)n).OfType<string>())
        {
            // The name is the string a call passes, so it is written with its backslashes escaped.
            var written = name.Replace("\\", "\\\\").Replace("\"", "\\\"");
            var require = $"require(\"{written}\")";
            yield return new CodeAction
            {
                Title = _messages.Format("LuaCodeAction_AddRequire", written),
                Kind = CodeActionKind.QuickFix,
                Diagnostics = new Container<Diagnostic>(d),
                IsPreferred = names.Count == 1,
                Edit = new WorkspaceEdit
                {
                    Changes = new Dictionary<DocumentUri, IEnumerable<TextEdit>>
                    {
                        [docUri] =
                        [
                            new TextEdit
                            {
                                Range = new LspRange(at, at),
                                NewText = prefix.Length == 0 ? require + "\n" : prefix + require
                            }
                        ]
                    }
                }
            };
        }
    }

    /// <summary>
    ///     What goes with a removed call: its whole line, or only the call and the separator behind it
    ///     when the line holds another statement.
    /// </summary>
    private LspRange RemovalOf(DocumentUri docUri, LspRange call)
    {
        var wholeLine = new LspRange(new Position(call.Start.Line, 0), new Position(call.End.Line + 1, 0));
        if (!_workspaceHost.TryGetOrReadFromDisk(_fileHelper, _fileHelper.NormalizeUri(docUri.ToString()), out var doc))
            return wholeLine;
        var lines = doc.Text.Split('\n');
        // The finding may be older than the text.
        if (call.End.Line >= lines.Length || call.Start.Character > lines[call.Start.Line].Length ||
            call.End.Character > lines[call.End.Line].Length)
            return wholeLine;

        var last = lines[call.End.Line];
        var after = last[call.End.Character..].TrimStart();
        if (after.StartsWith(';')) after = after[1..].TrimStart();
        var alone = string.IsNullOrWhiteSpace(lines[call.Start.Line][..call.Start.Character]) &&
                    (after.Length == 0 ||
                     (after.StartsWith("--", StringComparison.Ordinal) &&
                      !after.StartsWith("--[", StringComparison.Ordinal)));
        return alone
            ? wholeLine
            : new LspRange(call.Start, new Position(call.End.Line, last.Length - after.Length));
    }

    private CodeAction BuildRemoveCallAction(DocumentUri docUri, Diagnostic d, string title)
    {
        return new CodeAction
        {
            Title = title,
            Kind = CodeActionKind.QuickFix,
            Diagnostics = new Container<Diagnostic>(d),
            IsPreferred = true,
            Edit = new WorkspaceEdit
            {
                Changes = new Dictionary<DocumentUri, IEnumerable<TextEdit>>
                {
                    [docUri] = [new TextEdit { Range = RemovalOf(docUri, d.Range), NewText = "" }]
                }
            }
        };
    }
}
