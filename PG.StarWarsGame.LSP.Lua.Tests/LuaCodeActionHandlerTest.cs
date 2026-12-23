// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using Newtonsoft.Json.Linq;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using LspRange = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Lua.Tests;

public sealed class LuaCodeActionHandlerTest
{
    private static LuaCodeActionHandler MakeSut(IGameWorkspaceHost? host = null, IFileHelper? fileHelper = null,
        ILspConfigurationProvider? config = null)
    {
        return new LuaCodeActionHandler(
            host ?? new FakeGameWorkspaceHost(),
            fileHelper ?? new FileHelper(new MockFileSystem()),
            TestCatalogues.English);
    }

    private static CodeActionParams ParamsWithDiagnostics(string uri, params Diagnostic[] diagnostics)
    {
        return new CodeActionParams
        {
            TextDocument = new TextDocumentIdentifier { Uri = DocumentUri.From(uri) },
            Range = new LspRange(new Position(0, 0), new Position(0, 0)),
            Context = new CodeActionContext { Diagnostics = new Container<Diagnostic>(diagnostics) }
        };
    }

    private static Diagnostic DuplicateRequireDiag(int line, int startChar, int endChar)
    {
        return new Diagnostic
        {
            Code = new DiagnosticCode(DiagnosticIds.LuaDuplicateRequire.ToString()),
            Range = new LspRange(new Position(line, startChar), new Position(line, endChar)),
            Severity = DiagnosticSeverity.Warning,
            Message = "require(\"x\") is a duplicate.",
            Source = AppProperties.LspServerId
        };
    }

    private static Diagnostic RedundantRequireDiag(int line, int startChar, int endChar)
    {
        return new Diagnostic
        {
            Code = new DiagnosticCode(DiagnosticIds.LuaRedundantRequire.ToString()),
            Range = new LspRange(new Position(line, startChar), new Position(line, endChar)),
            Severity = DiagnosticSeverity.Warning,
            Message = "require(\"x\") is redundant.",
            Source = AppProperties.LspServerId
        };
    }

    // ── suppression quick fixes ──────────────────────────────────────────────

    // ReSharper disable once UnusedTupleComponentInReturnValue - the helper returns everything a test might need; some tests ignore a part
    private static (LuaCodeActionHandler Sut, FakeGameWorkspaceHost Host) SutWithDocument(string text)
    {
        var host = new FakeGameWorkspaceHost();
        host.With("file:///s.lua", text);
        return (MakeSut(host), host);
    }

    private static async Task<IReadOnlyList<CodeAction>> SuppressionActionsAsync(string text, int line)
    {
        var (sut, _) = SutWithDocument(text);
        var request = ParamsWithDiagnostics("file:///s.lua", RedundantRequireDiag(line, 0, 12));
        var result = await sut.Handle(request, CancellationToken.None);

        return result!
            .Select(a => a.CodeAction!)
            .Where(a => a.Title.StartsWith("Suppress aetswg-", StringComparison.Ordinal))
            .ToList();
    }

    [Fact]
    public async Task Handle_InsideAFunction_OffersAllFourScopes()
    {
        var titles = (await SuppressionActionsAsync("function Foo()\n  require(\"x\")\nend\n", 1))
            .Select(a => a.Title).ToList();

        Assert.Equal(4, titles.Count);
        Assert.Contains(titles, t => t.Contains("this line"));
        Assert.Contains(titles, t => t.Contains("this function"));
        Assert.Contains(titles, t => t.Contains("this file"));
        Assert.Contains(titles, t => t.Contains("across the project"));
    }

    // No enclosing function means no function scope to offer - three actions, not a bogus fourth.
    [Fact]
    public async Task Handle_AtFileLevel_OmitsTheFunctionScope()
    {
        var titles = (await SuppressionActionsAsync("require(\"x\")\n", 0)).Select(a => a.Title).ToList();

        Assert.Equal(3, titles.Count);
        Assert.DoesNotContain(titles, t => t.Contains("this function"));
    }

    [Fact]
    public async Task Handle_LineScopedAction_InsertsALuaCommentAboveTheDiagnostic()
    {
        var action = (await SuppressionActionsAsync("function Foo()\n  require(\"x\")\nend\n", 1))
            .First(a => a.Title.Contains("this line"));
        var edit = action.Edit!.Changes![DocumentUri.From("file:///s.lua")].Single();

        Assert.Equal(1, edit.Range.Start.Line);
        // Indented to match the line it guards, and in Lua's comment syntax rather than XML's.
        Assert.Equal($"  -- aetswg:suppress {DiagnosticIds.LuaRedundantRequire}\n", edit.NewText);
    }

    [Fact]
    public async Task Handle_ProjectScopedAction_IsACommandCarryingTheId()
    {
        var action = (await SuppressionActionsAsync("require(\"x\")\n", 0))
            .First(a => a.Title.Contains("across the project"));

        Assert.Null(action.Edit);
        Assert.Equal(DiagnosticIds.LuaRedundantRequire.ToString(),
            action.Command!.Arguments!.Single().ToString());
    }

    // Silencing is never the fix to reach for by reflex.
    [Fact]
    public async Task Handle_NoSuppressionIsMarkedPreferred()
    {
        var actions = await SuppressionActionsAsync("function Foo()\n  require(\"x\")\nend\n", 1);

        Assert.DoesNotContain(actions, a => a.IsPreferred);
    }

    // Loretta's parse errors carry ids too, so they get the same scopes as anything else.
    [Fact]
    public async Task Handle_ASyntaxErrorDiagnostic_AlsoOffersSuppression()
    {
        var (sut, _) = SutWithDocument("function Foo(\n");
        var diag = new Diagnostic
        {
            Code = new DiagnosticCode(new DiagnosticId(DiagnosticGroup.Syntax, 1003).ToString()),
            Range = new LspRange(new Position(0, 0), new Position(0, 5)),
            Severity = DiagnosticSeverity.Error,
            Message = "token expected",
            Source = AppProperties.LspServerId
        };

        var result = await sut.Handle(ParamsWithDiagnostics("file:///s.lua", diag), CancellationToken.None);

        Assert.Contains(result!, a => a.CodeAction!.Title.Contains("across the project"));
    }

    // ── basic dispatch ───────────────────────────────────────────────────────

    [Fact]
    public async Task Handle_RedundantRequireDiagnostic_ReturnsOneQuickFix()
    {
        var diag = RedundantRequireDiag(3, 0, 12);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut().Handle(request, CancellationToken.None);

        var action = Assert.Single(result!).CodeAction;
        Assert.NotNull(action);
        Assert.Equal(CodeActionKind.QuickFix, action.Kind);
    }

    [Fact]
    public async Task Handle_OtherDiagnostic_ReturnsNoActions()
    {
        var otherDiag = new Diagnostic
        {
            Code = new DiagnosticCode("some-other-code"),
            Range = new LspRange(new Position(0, 0), new Position(0, 5)),
            Message = "some other problem"
        };
        var request = ParamsWithDiagnostics("file:///s.lua", otherDiag);

        var result = await MakeSut().Handle(request, CancellationToken.None);

        Assert.Empty(result!);
    }

    [Fact]
    public async Task Handle_NoDiagnostics_ReturnsEmpty()
    {
        var request = ParamsWithDiagnostics("file:///s.lua");

        var result = await MakeSut().Handle(request, CancellationToken.None);

        Assert.Empty(result!);
    }

    // ── edit content ─────────────────────────────────────────────────────────

    [Fact]
    public async Task Handle_RedundantDiagnostic_EditDeletesEntireLine()
    {
        // Diagnostic is on line 5 - edit must cover (5,0)..(6,0) to delete the full line.
        var diag = RedundantRequireDiag(5, 0, 14);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut().Handle(request, CancellationToken.None);

        var edit = result!.Single().CodeAction!.Edit!
            .Changes![DocumentUri.From("file:///s.lua")].Single();

        Assert.Equal(5, edit.Range.Start.Line);
        Assert.Equal(0, edit.Range.Start.Character);
        Assert.Equal(6, edit.Range.End.Line);
        Assert.Equal(0, edit.Range.End.Character);
        Assert.Equal("", edit.NewText);
    }

    [Fact]
    public async Task Handle_RedundantDiagnostic_TitleIsRemoveRedundantRequire()
    {
        var diag = RedundantRequireDiag(0, 0, 12);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut().Handle(request, CancellationToken.None);

        Assert.Equal("Remove redundant require", result!.Single().CodeAction!.Title);
    }

    [Fact]
    public async Task Handle_RedundantDiagnostic_IsPreferred()
    {
        var diag = RedundantRequireDiag(0, 0, 12);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut().Handle(request, CancellationToken.None);

        Assert.True(result!.Single().CodeAction!.IsPreferred);
    }

    [Fact]
    public async Task Handle_MixedDiagnostics_OnlyRedundantGetsAction()
    {
        var redundant = RedundantRequireDiag(2, 0, 12);
        var other = new Diagnostic
        {
            Code = new DiagnosticCode("something-else"),
            Range = new LspRange(new Position(3, 0), new Position(3, 5)),
            Message = "unrelated"
        };
        var request = ParamsWithDiagnostics("file:///s.lua", redundant, other);

        var result = await MakeSut().Handle(request, CancellationToken.None);

        Assert.Single(result!);
    }

    // ── duplicate require quick-fix ──────────────────────────────────────────

    [Fact]
    public async Task Handle_DuplicateRequireDiagnostic_ReturnsOneQuickFix()
    {
        var diag = DuplicateRequireDiag(2, 0, 12);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut().Handle(request, CancellationToken.None);

        var action = Assert.Single(result!).CodeAction;
        Assert.NotNull(action);
        Assert.Equal(CodeActionKind.QuickFix, action.Kind);
    }

    [Fact]
    public async Task Handle_DuplicateRequireDiagnostic_EditDeletesEntireLine()
    {
        var diag = DuplicateRequireDiag(3, 0, 12);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut().Handle(request, CancellationToken.None);

        var edit = result!.Single().CodeAction!.Edit!
            .Changes![DocumentUri.From("file:///s.lua")].Single();

        Assert.Equal(3, edit.Range.Start.Line);
        Assert.Equal(0, edit.Range.Start.Character);
        Assert.Equal(4, edit.Range.End.Line);
        Assert.Equal(0, edit.Range.End.Character);
        Assert.Equal("", edit.NewText);
    }

    [Fact]
    public async Task Handle_DuplicateRequireDiagnostic_TitleIsRemoveDuplicateRequire()
    {
        var diag = DuplicateRequireDiag(0, 0, 12);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut().Handle(request, CancellationToken.None);

        Assert.Equal("Remove duplicate require", result!.Single().CodeAction!.Title);
    }

    [Fact]
    public async Task Handle_DuplicateRequireDiagnostic_IsPreferred()
    {
        var diag = DuplicateRequireDiag(0, 0, 12);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut().Handle(request, CancellationToken.None);

        Assert.True(result!.Single().CodeAction!.IsPreferred);
    }

    // ── upvalue quick fixes ──────────────────────────────────────────────────

    // "local x = 1" on line 0, "function Foo()" on line 1, "    return x" on line 2
    private static Diagnostic EngineUpvalueDiag(
        int useLine, int useChar, int useEnd,
        int declLine, int funcDeclLine,
        string docUri = "file:///s.lua",
        string localMessage = "local declaration",
        string functionMessage = "function declaration")
    {
        return new Diagnostic
        {
            Code = new DiagnosticCode(DiagnosticIds.LuaEngineUpvalue.ToString()),
            Range = new LspRange(new Position(useLine, useChar), new Position(useLine, useEnd)),
            Severity = DiagnosticSeverity.Warning,
            Message = "File-level local 'x' is captured as an upvalue by 'Foo'.",
            Source = AppProperties.LspServerId,
            RelatedInformation = new Container<DiagnosticRelatedInformation>(
                new DiagnosticRelatedInformation
                {
                    Location = new Location
                    {
                        Uri = DocumentUri.From(docUri),
                        Range = new LspRange(new Position(declLine, 0), new Position(declLine, 12))
                    },
                    Message = localMessage
                },
                new DiagnosticRelatedInformation
                {
                    Location = new Location
                    {
                        Uri = DocumentUri.From(docUri),
                        Range = new LspRange(new Position(funcDeclLine, 0), new Position(funcDeclLine, 14))
                    },
                    Message = functionMessage
                })
        };
    }

    // The two entries' texts come from the catalogue and are translated. Found by the English words
    // "local" and "function" in them, both quick fixes were gone on a server in another language.
    [Fact]
    public async Task Handle_EngineUpvalueDiagnostic_EntriesInAnotherLanguage_StillOfferBothActions()
    {
        const string docText = "local x = 1\nfunction Foo()\n    return x\nend";
        var host = new FakeGameWorkspaceHost();
        host.With("file:///s.lua", docText);
        var diag = EngineUpvalueDiag(2, 11, 12, 0, 1,
            localMessage: "Deklaration der Variablen", functionMessage: "Erfassende Funktion");
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut(host).Handle(request, CancellationToken.None);

        Assert.Contains(result!, a => a.CodeAction?.Title.Contains("upvalue-ok") == true);
        Assert.Contains(result!, a => a.CodeAction?.Title.Contains("inside") == true);
    }

    [Fact]
    public async Task Handle_EngineUpvalueDiagnostic_ReturnsSuppressAnnotationAction()
    {
        var diag = EngineUpvalueDiag(2, 11, 12, 0, 1);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut().Handle(request, CancellationToken.None);

        Assert.Contains(result!, a => a.CodeAction?.Title.Contains("upvalue-ok") == true);
    }

    [Fact]
    public async Task Handle_EngineUpvalueDiagnostic_SuppressAction_InsertsAnnotationAboveDeclaration()
    {
        // local is on line 0 -> annotation insert is (0,0)-(0,0) with "---@upvalue-ok\n"
        var diag = EngineUpvalueDiag(2, 11, 12, 0, 1);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut().Handle(request, CancellationToken.None);

        var action = result!.First(a => a.CodeAction?.Title.Contains("upvalue-ok") == true).CodeAction!;
        var edit = action.Edit!.Changes![DocumentUri.From("file:///s.lua")].Single();
        Assert.Equal(0, edit.Range.Start.Line);
        Assert.Equal(0, edit.Range.Start.Character);
        Assert.Equal(0, edit.Range.End.Line);
        Assert.Equal(0, edit.Range.End.Character);
        Assert.Equal("---@upvalue-ok\n", edit.NewText);
    }

    [Fact]
    public async Task Handle_EngineUpvalueDiagnostic_OnlyOneCapturingFunction_ReturnsMoveLocalAction()
    {
        const string docText = "local x = 1\nfunction Foo()\n    return x\nend";
        var host = new FakeGameWorkspaceHost();
        host.With("file:///s.lua", docText);
        var diag = EngineUpvalueDiag(2, 11, 12, 0, 1);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut(host).Handle(request, CancellationToken.None);

        Assert.Contains(result!, a => a.CodeAction?.Title.Contains("Move") == true ||
                                      a.CodeAction?.Title.Contains("move") == true ||
                                      a.CodeAction?.Title.Contains("inside") == true);
    }

    [Fact]
    public async Task Handle_EngineUpvalueDiagnostic_TwoCapturingFunctions_NoMoveLocalAction()
    {
        // Two separate diagnostics reference the same local (declLine 0) -> captured by 2 functions
        var diag1 = EngineUpvalueDiag(2, 11, 12, 0, 1);
        var diag2 = EngineUpvalueDiag(5, 11, 12, 0, 4);
        var request = ParamsWithDiagnostics("file:///s.lua", diag1, diag2);

        var result = await MakeSut().Handle(request, CancellationToken.None);

        Assert.DoesNotContain(result!, a => a.CodeAction?.Title.Contains("inside") == true);
    }

    [Fact]
    public async Task Handle_EngineUpvalueDiagnostic_MoveAction_IsPreferred()
    {
        const string docText = "local x = 1\nfunction Foo()\n    return x\nend";
        var host = new FakeGameWorkspaceHost();
        host.With("file:///s.lua", docText);
        var diag = EngineUpvalueDiag(2, 11, 12, 0, 1);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut(host).Handle(request, CancellationToken.None);

        var moveAction = result!.First(a => a.CodeAction?.Title.Contains("inside") == true).CodeAction!;
        Assert.True(moveAction.IsPreferred);
    }

    [Fact]
    public async Task Handle_EngineUpvalueDiagnostic_MoveAction_DeletesDeclarationLine()
    {
        // local on line 0 -> delete (0,0)-(1,0)
        const string docText = "local x = 1\nfunction Foo()\n    return x\nend";
        var host = new FakeGameWorkspaceHost();
        host.With("file:///s.lua", docText);
        var diag = EngineUpvalueDiag(2, 11, 12, 0, 1);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut(host).Handle(request, CancellationToken.None);

        var edits = result!.First(a => a.CodeAction?.Title.Contains("inside") == true)
            .CodeAction!.Edit!.Changes![DocumentUri.From("file:///s.lua")].ToList();
        Assert.Contains(edits, e =>
            e.Range.Start.Line == 0 && e.Range.Start.Character == 0 &&
            e.Range.End.Line == 1 && e.Range.End.Character == 0 &&
            e.NewText == "");
    }

    [Fact]
    public async Task Handle_EngineUpvalueDiagnostic_MoveAction_InsertsDeclarationAtFunctionBodyStart()
    {
        // function on line 1 -> body starts at line 2 -> insert at (2,0)
        const string docText = "local x = 1\nfunction Foo()\n    return x\nend";
        var host = new FakeGameWorkspaceHost();
        host.With("file:///s.lua", docText);
        var diag = EngineUpvalueDiag(2, 11, 12, 0, 1);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut(host).Handle(request, CancellationToken.None);

        var edits = result!.First(a => a.CodeAction?.Title.Contains("inside") == true)
            .CodeAction!.Edit!.Changes![DocumentUri.From("file:///s.lua")].ToList();
        Assert.Contains(edits, e =>
            e.Range.Start.Line == 2 && e.Range.Start.Character == 0 &&
            e.Range.End.Line == 2 && e.Range.End.Character == 0 &&
            e.NewText == "    local x = 1\n");
    }

    // The move carries one line, so a declaration over several lines - a local function, a table -
    // would be cut in half. Only the annotation is offered there.
    [Theory]
    [InlineData("local function Helper()\n    return 1\nend\nfunction Foo()\n    return Helper()\nend", 3)]
    [InlineData("local t = {\n    1\n}\nfunction Foo()\n    return t\nend", 3)]
    public async Task Handle_EngineUpvalueDiagnostic_DeclarationOverSeveralLines_NoMoveLocalAction(
        string docText, int funcDeclLine)
    {
        var host = new FakeGameWorkspaceHost();
        host.With("file:///s.lua", docText);
        var diag = EngineUpvalueDiag(funcDeclLine + 1, 11, 17, 0, funcDeclLine);
        var request = ParamsWithDiagnostics("file:///s.lua", diag);

        var result = await MakeSut(host).Handle(request, CancellationToken.None);

        Assert.DoesNotContain(result!, a => a.CodeAction?.Title.Contains("inside") == true);
        Assert.Contains(result!, a => a.CodeAction?.Title.Contains("upvalue-ok") == true);
    }

    // ── disk fallback (vscode restore race) ──────────────────────────────────

    [Fact]
    public async Task Handle_EngineUpvalue_FileOnDiskNotInHost_MoveActionProduced()
    {
        // Simulates the vscode-languageclient restored-tab race: file on disk, no didOpen sent yet.
        const string docText = "local x = 1\nfunction Foo()\n    return x\nend";
        var path = Path.Combine(Path.GetPathRoot(Path.GetFullPath("."))!, "scripts", "s.lua");
        var fileSystem = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [path] = new(docText)
        });
        var fileHelper = new FileHelper(fileSystem);
        var uri = fileHelper.PathToFileUri(path);

        // No document in workspace host
        var diag = EngineUpvalueDiag(2, 11, 12, 0, 1, uri);
        var request = new CodeActionParams
        {
            TextDocument = new TextDocumentIdentifier { Uri = DocumentUri.From(uri) },
            Range = new LspRange(new Position(0, 0), new Position(0, 0)),
            Context = new CodeActionContext { Diagnostics = new Container<Diagnostic>(diag) }
        };

        var result = await MakeSut(fileHelper: fileHelper).Handle(request, CancellationToken.None);

        Assert.Contains(result!, a => a.CodeAction?.Title.Contains("inside") == true);
    }

    // ── unused require quick-fix (#557) ──────────────────────────────────────

    [Fact]
    public async Task Handle_UnusedRequire_RemovesTheLine()
    {
        var diag = new Diagnostic
        {
            Code = new DiagnosticCode(DiagnosticIds.LuaUnusedRequire.ToString()),
            Range = new LspRange(new Position(3, 0), new Position(3, 14)),
            Severity = DiagnosticSeverity.Hint,
            Message = "require(\"x\") is unused.",
            Source = AppProperties.LspServerId
        };

        var result = await MakeSut().Handle(ParamsWithDiagnostics("file:///s.lua", diag), CancellationToken.None);

        var action = result!.Single().CodeAction!;
        Assert.Equal("Remove unused require", action.Title);
        Assert.True(action.IsPreferred);
        var edit = action.Edit!.Changes![DocumentUri.From("file:///s.lua")].Single();
        Assert.Equal(new LspRange(new Position(3, 0), new Position(4, 0)), edit.Range);
        Assert.Equal("", edit.NewText);
    }

    // Another statement of the line stays: only the call goes, with the separator behind it.
    [Theory]
    [InlineData("require(\"x\")", 0, 0, 1, 0)]
    [InlineData("  require(\"x\"); -- the base", 2, 0, 1, 0)]
    [InlineData("require(\"x\") require(\"y\")", 0, 0, 0, 13)]
    [InlineData("require(\"x\"); Run()", 0, 0, 0, 14)]
    [InlineData("require(\"x\") --[[ the base ]] Run()", 0, 0, 0, 13)]
    [InlineData("if Ready then require(\"x\") end", 14, 14, 0, 27)]
    public async Task Handle_UnusedRequire_KeepsTheOtherStatementsOfItsLine(string text, int at, int start,
        int endLine, int end)
    {
        var (sut, _) = SutWithDocument(text + "\nRun()");
        var diag = new Diagnostic
        {
            Code = new DiagnosticCode(DiagnosticIds.LuaUnusedRequire.ToString()),
            Range = new LspRange(new Position(0, at), new Position(0, at + "require(\"x\")".Length)),
            Severity = DiagnosticSeverity.Hint,
            Message = "require(\"x\") is unused.",
            Source = AppProperties.LspServerId
        };

        var result = await sut.Handle(ParamsWithDiagnostics("file:///s.lua", diag), CancellationToken.None);

        var action = result!.Single(a => a.CodeAction!.Title == "Remove unused require").CodeAction!;
        var edit = action.Edit!.Changes![DocumentUri.From("file:///s.lua")].Single();
        Assert.Equal(new LspRange(new Position(0, start), new Position(endLine, end)), edit.Range);
    }

    // The finding may be older than the text: a range past a line's end takes the call's lines whole.
    [Theory]
    [InlineData("require(\"x\")\r\nRun()", 0, 0, 12, 0, 1)]
    [InlineData("require(\n\"x\")\nRun()", 0, 1, 4, 0, 2)]
    [InlineData("Run() require(\n\"x\") Run()", 6, 1, 4, 6, 1)]
    [InlineData("x\nRun()", 5, 1, 2, 0, 2)]
    public async Task Handle_UnusedRequire_RemovesTheCallOverItsLines(string text, int at, int toLine, int to,
        int start, int endLine)
    {
        var (sut, _) = SutWithDocument(text);
        var diag = new Diagnostic
        {
            Code = new DiagnosticCode(DiagnosticIds.LuaUnusedRequire.ToString()),
            Range = new LspRange(new Position(0, at), new Position(toLine, to)),
            Severity = DiagnosticSeverity.Hint,
            Message = "require(\"x\") is unused.",
            Source = AppProperties.LspServerId
        };

        var result = await sut.Handle(ParamsWithDiagnostics("file:///s.lua", diag), CancellationToken.None);

        var edit = result!.Single(a => a.CodeAction!.Title == "Remove unused require").CodeAction!.Edit!
            .Changes![DocumentUri.From("file:///s.lua")].Single();
        Assert.Equal(new Position(0, start), edit.Range.Start);
        Assert.Equal(endLine, edit.Range.End.Line);
    }

    // ── missing require quick-fix (#556) ─────────────────────────────────────

    private static Diagnostic NotRequiredDiag(int line, int character, string prefix, params string[] names)
    {
        return new Diagnostic
        {
            Code = new DiagnosticCode(DiagnosticIds.LuaGlobalNotRequired.ToString()),
            Range = new LspRange(new Position(7, 4), new Position(7, 11)),
            Severity = DiagnosticSeverity.Warning,
            Message = "Global 'AetUtil' is defined in 'aetutil' which is not required.",
            Source = AppProperties.LspServerId,
            Data = new JObject
            {
                ["addRequire"] = new JObject
                {
                    ["line"] = line, ["character"] = character, ["prefix"] = prefix,
                    ["names"] = new JArray(names.Cast<object>().ToArray())
                }
            }
        };
    }

    [Fact]
    public async Task Handle_NotRequired_AddsTheRequire()
    {
        var diag = NotRequiredDiag(2, 0, "", "util/aetutil");

        var result = await MakeSut().Handle(ParamsWithDiagnostics("file:///s.lua", diag), CancellationToken.None);

        var action = result!.Single().CodeAction!;
        Assert.Equal("Add require(\"util/aetutil\")", action.Title);
        Assert.True(action.IsPreferred);
        var edit = action.Edit!.Changes![DocumentUri.From("file:///s.lua")].Single();
        Assert.Equal(new LspRange(new Position(2, 0), new Position(2, 0)), edit.Range);
        Assert.Equal("require(\"util/aetutil\")\n", edit.NewText);
    }

    [Fact]
    public async Task Handle_NotRequired_AfterTheLastLine_StartsANewLine()
    {
        var diag = NotRequiredDiag(4, 18, "\n", "util/aetutil");

        var result = await MakeSut().Handle(ParamsWithDiagnostics("file:///s.lua", diag), CancellationToken.None);

        var edit = result!.Single().CodeAction!.Edit!.Changes![DocumentUri.From("file:///s.lua")].Single();
        Assert.Equal(new LspRange(new Position(4, 18), new Position(4, 18)), edit.Range);
        Assert.Equal("\nrequire(\"util/aetutil\")", edit.NewText);
    }

    [Fact]
    public async Task Handle_NotRequired_DefinedInTwoFiles_OffersBothAndPrefersNeither()
    {
        var diag = NotRequiredDiag(0, 0, "", "util/aetutil", "other/aetutil");

        var result = await MakeSut().Handle(ParamsWithDiagnostics("file:///s.lua", diag), CancellationToken.None);

        Assert.Equal(["Add require(\"util/aetutil\")", "Add require(\"other/aetutil\")"],
            result!.Select(a => a.CodeAction!.Title));
        Assert.All(result!, a => Assert.False(a.CodeAction!.IsPreferred));
    }

    // The name is the one the call passes: scripts writing "util\\aetutil" pass util\aetutil, and a plain
    // copy of that between quotes would be read as another name.
    [Fact]
    public async Task Handle_NotRequired_WritesABackslashAsLuaReadsIt()
    {
        var diag = NotRequiredDiag(0, 0, "", @"util\aetutil");

        var result = await MakeSut().Handle(ParamsWithDiagnostics("file:///s.lua", diag), CancellationToken.None);

        var action = result!.Single().CodeAction!;
        Assert.Equal("require(\"util\\\\aetutil\")\n",
            action.Edit!.Changes![DocumentUri.From("file:///s.lua")].Single().NewText);
        Assert.Equal("Add require(\"util\\\\aetutil\")", action.Title);
    }

    [Fact]
    public async Task Handle_NotRequired_WithoutData_OffersNoAdd()
    {
        var diag = NotRequiredDiag(0, 0, "", "x") with { Data = null };

        var result = await MakeSut().Handle(ParamsWithDiagnostics("file:///s.lua", diag), CancellationToken.None);

        Assert.Empty(result!);
    }

    // ── fakes ────────────────────────────────────────────────────────────────
}
