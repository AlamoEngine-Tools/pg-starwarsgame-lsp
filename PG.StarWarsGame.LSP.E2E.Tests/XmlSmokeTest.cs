// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Document;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using static PG.StarWarsGame.LSP.E2E.Tests.DocumentPositions;

namespace PG.StarWarsGame.LSP.E2E.Tests;

[Trait("Category", "E2E")]
public sealed class XmlSmokeTest : IClassFixture<LspServerFixture>
{
    private readonly LspServerFixture _fixture;

    public XmlSmokeTest(LspServerFixture fixture)
    {
        _fixture = fixture;
    }

    [Fact]
    public void ServerInitialized_ClientHandshakeCompletes_NoException()
    {
        Assert.NotNull(_fixture.Client);
    }

    [Fact]
    public async Task Completion_AfterDidOpen_ReturnsItems()
    {
        RequireWorkspace();

        var filePath = Path.Combine(LspTestEnvironment.WorkspacePath!, "Data", "XML", "CIN_SpaceUnitsFrigates.xml");
        var uri = DocumentUri.FromFileSystemPath(filePath);
        var lines = await File.ReadAllLinesAsync(filePath, TestContext.Current.CancellationToken);

        _fixture.Client.DidOpenTextDocument(new DidOpenTextDocumentParams
        {
            TextDocument = new TextDocumentItem
            {
                Uri = uri,
                LanguageId = "xml",
                Version = 1,
                Text = string.Join(Environment.NewLine, lines)
            }
        });

        var (line, col) = FindFirstGrandchildElementPosition(lines);
        var result = await PollUntilAsync<CompletionList>(
            async ct => await _fixture.Client.RequestCompletion(
                new CompletionParams
                {
                    TextDocument = new TextDocumentIdentifier { Uri = uri },
                    Position = new Position(line, col),
                    Context = new CompletionContext
                    {
                        TriggerKind = CompletionTriggerKind.TriggerCharacter,
                        TriggerCharacter = "<"
                    }
                }, ct),
            r => r is not null && r.Items.Any());

        Assert.NotNull(result);
        Assert.NotEmpty(result.Items);
    }

    [Fact]
    public async Task Hover_OverKnownTag_ReturnsMarkdownContent()
    {
        RequireWorkspace();

        var filePath = Path.Combine(LspTestEnvironment.WorkspacePath!, "Data", "XML", "CIN_SpaceUnitsFrigates.xml");
        var uri = DocumentUri.FromFileSystemPath(filePath);
        var lines = await File.ReadAllLinesAsync(filePath, TestContext.Current.CancellationToken);

        _fixture.Client.DidOpenTextDocument(new DidOpenTextDocumentParams
        {
            TextDocument = new TextDocumentItem
            {
                Uri = uri,
                LanguageId = "xml",
                Version = 1,
                Text = string.Join(Environment.NewLine, lines)
            }
        });

        var (line, col) = FindFirstGrandchildElementPosition(lines);
        var result = await PollUntilAsync<Hover>(
            async ct => await _fixture.Client.RequestHover(
                new HoverParams
                {
                    TextDocument = new TextDocumentIdentifier { Uri = uri },
                    Position = new Position(line, col)
                }, ct),
            r => (r?.Contents.MarkupContent?.Value ?? string.Empty)
                .Contains("Cinematic_Object_Only", StringComparison.OrdinalIgnoreCase));

        Assert.NotNull(result);
        var content = result.Contents.MarkupContent?.Value ?? string.Empty;
        Assert.Contains("Cinematic_Object_Only", content, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Diagnostics_AfterDidOpen_PublishesDiagnosticsForUri()
    {
        RequireWorkspace();

        var filePath = Path.Combine(LspTestEnvironment.WorkspacePath!, "Data", "XML", "CIN_SpaceUnitsFrigates.xml");
        var uri = DocumentUri.FromFileSystemPath(filePath);
        var lines = await File.ReadAllLinesAsync(filePath, TestContext.Current.CancellationToken);

        // The first diagnostics wait for the startup scan, which takes over ten seconds on a busy machine.
        var diagnosticsReceived = WaitForDiagnosticsAsync(uri, TimeSpan.FromSeconds(30));

        _fixture.Client.DidOpenTextDocument(new DidOpenTextDocumentParams
        {
            TextDocument = new TextDocumentItem
            {
                Uri = uri,
                LanguageId = "xml",
                Version = 1,
                Text = string.Join(Environment.NewLine, lines)
            }
        });

        var diags = await diagnosticsReceived;
        Assert.Equal(uri, diags.Uri);
    }

    [Fact]
    public async Task WorkspaceScan_WithConfiguredWorkspacePath_ProducesDiagnosticsNotifications()
    {
        RequireWorkspace();

        var filePath = Path.Combine(LspTestEnvironment.WorkspacePath!, "Data", "XML", "CIN_SpaceUnitsFrigates.xml");
        var uri = DocumentUri.FromFileSystemPath(filePath);
        var lines = await File.ReadAllLinesAsync(filePath, TestContext.Current.CancellationToken);

        var received = WaitForDiagnosticsAsync(uri, TimeSpan.FromSeconds(30));

        _fixture.Client.DidOpenTextDocument(new DidOpenTextDocumentParams
        {
            TextDocument = new TextDocumentItem
            {
                Uri = uri,
                LanguageId = "xml",
                Version = 3,
                Text = string.Join(Environment.NewLine, lines)
            }
        });

        var diags = await received;
        Assert.Equal(uri, diags.Uri);
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    [Fact]
    public async Task Formatting_OnAGameXmlFile_IsAdvertisedAndAnswers()
    {
        RequireWorkspace();
        Assert.True(await AdvertisedMethods.WaitForAsync(_fixture.Client, AdvertisedMethods.Formatting));
        Assert.True(await AdvertisedMethods.WaitForAsync(_fixture.Client, AdvertisedMethods.RangeFormatting));

        var filePath = Path.Combine(LspTestEnvironment.WorkspacePath!, "Data", "XML", "AetFormattingProbe.xml");
        var uri = DocumentUri.FromFileSystemPath(filePath);
        const string text = "<?xml version=\"1.0\"?>\n<Root>\n<A>1</A>\n</Root>";
        _fixture.Client.DidOpenTextDocument(new DidOpenTextDocumentParams
        {
            TextDocument = new TextDocumentItem { Uri = uri, LanguageId = "xml", Version = 1, Text = text }
        });

        var edits = await PollUntilAsync<TextEditContainer>(
            async ct => await _fixture.Client.RequestDocumentFormatting(new DocumentFormattingParams
            {
                TextDocument = new TextDocumentIdentifier { Uri = uri },
                Options = new FormattingOptions { TabSize = 4, InsertSpaces = false }
            }, ct),
            r => r is not null && r.Any());

        var edit = Assert.Single(edits!);
        Assert.Equal(new Position(2, 0), edit.Range.Start);
        Assert.Equal("\t", edit.NewText);
    }

    [Fact]
    public async Task StructureRequests_OnARealFile_FoldSelectAndHighlight()
    {
        RequireWorkspace();

        var filePath = Path.Combine(LspTestEnvironment.WorkspacePath!, "Data", "XML", "CIN_SpaceUnitsFrigates.xml");
        var uri = DocumentUri.FromFileSystemPath(filePath);
        var lines = await File.ReadAllLinesAsync(filePath, TestContext.Current.CancellationToken);

        _fixture.Client.DidOpenTextDocument(new DidOpenTextDocumentParams
        {
            TextDocument = new TextDocumentItem
            {
                Uri = uri, LanguageId = "xml", Version = 1, Text = string.Join(Environment.NewLine, lines)
            }
        });

        var doc = new TextDocumentIdentifier { Uri = uri };
        var (line, col) = FindFirstChildElementPosition(lines);

        var folds = await PollUntilAsync<Container<FoldingRange>>(
            async ct => await _fixture.Client.RequestFoldingRange(new FoldingRangeRequestParam { TextDocument = doc },
                ct),
            r => r is not null && r.Any());
        Assert.Contains(folds!, f => f.StartLine == line);

        var selection = await _fixture.Client.RequestSelectionRange(new SelectionRangeParams
        {
            TextDocument = doc, Positions = new Container<Position>(new Position(line, col))
        }, cancellationToken: TestContext.Current.CancellationToken);
        var name = Assert.Single(selection!);
        Assert.Equal(new Position(line, col), name.Range.Start);
        Assert.NotNull(name.Parent);

        var marks = await _fixture.Client.RequestDocumentHighlight(new DocumentHighlightParams
        {
            TextDocument = doc, Position = new Position(line, col)
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(2, marks!.Count());
    }

    /// <summary>
    ///     Polls an LSP request until it answers with an indexed result, or the timeout expires. The
    ///     server indexes an opened document asynchronously, so the first answer after didOpen is
    ///     legitimately empty - a fixed delay only guesses at how long that takes. On timeout the last
    ///     response is returned, so the caller's own assertion reports the real shortfall.
    /// </summary>
    private static async Task<T?> PollUntilAsync<T>(Func<CancellationToken, Task<T?>> request,
        Func<T?, bool> isReady, TimeSpan? timeout = null)
        where T : class
    {
        var deadline = DateTime.UtcNow + (timeout ?? TimeSpan.FromSeconds(30));
        while (true)
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
            var result = await request(cts.Token);
            if (isReady(result) || DateTime.UtcNow >= deadline) return result;
            await Task.Delay(100);
        }
    }

    private static void RequireWorkspace()
    {
        if (LspTestEnvironment.WorkspacePath is null || LspTestEnvironment.SchemaLocalPath is null)
            throw new Exception("$XunitDynamicSkip$Set LSP_WORKSPACE_PATH and LSP_SCHEMA_LOCAL_PATH to run this test.");
    }

    private Task<PublishDiagnosticsParams> WaitForDiagnosticsAsync(DocumentUri uri, TimeSpan timeout)
    {
        return _fixture.WaitForDiagnosticsAsync(uri, timeout);
    }
}