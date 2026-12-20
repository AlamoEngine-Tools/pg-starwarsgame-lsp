// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Diagnostics.Suppression;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using Range = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Story.Dialog;

/// <summary>Direct revalidation entry points for the dialog document sync handler.</summary>
public interface IDialogDiagnosticsRevalidator
{
    // ReSharper disable once UnusedParameter.Global - an async member takes its cancellation, used or not.
    Task RevalidateDocumentAsync(string uri, CancellationToken ct);

    /// <summary>Publishes empty diagnostics for a closed document.</summary>
    void ClearDocument(string uri);
}

/// <summary>
///     Diagnostics for story-dialog .txt scripts. Only documents inside the
///     <see cref="IStoryDialogScope" /> registry scope produce diagnostics - anything else
///     publishes empty. Index changes (localisation, symbols) re-run open dialog documents via
///     the shared base; the sync handler drives open/change revalidation directly because dialog
///     files never enter the GameIndex.
/// </summary>
public sealed class DialogDiagnosticsPublisher : DiagnosticsPublisherBase, IDialogDiagnosticsRevalidator
{
    private readonly DialogFactProducer _factProducer;
    private readonly IFileHelper _fileHelper;
    private readonly IGameIndexService _indexService;
    private readonly IMessageCatalog _messages;
    private readonly DialogDiagnosticsHandlerRegistry _registry;
    private readonly IStoryDialogScope _scope;
    private readonly IDocumentTextSource _textSource;

    // Every dependency is REQUIRED and there is one constructor: an optional parameter is the one
    // shape the container is free to skip without a word, and a second constructor is the one it
    // falls back to. The layer map names the project in every diagnostic's source; the text source
    // is the shared one, not a private second copy (#305).
    public DialogDiagnosticsPublisher(
        IDiagnosticsSink sink,
        IGameIndexService indexService,
        IGameWorkspaceHost workspaceHost,
        IStoryDialogScope scope,
        DialogFactProducer factProducer,
        DialogDiagnosticsHandlerRegistry registry,
        IFileHelper fileHelper,
        IDocumentTextSource textSource,
        ILogger<DialogDiagnosticsPublisher> logger,
        IProjectLayerMap layerMap,
        ServerOptions options,
        IGlobalSuppressionStore globalSuppressions,
        IMessageCatalog messages)
        : base(sink, indexService, workspaceHost, options, logger, globalSuppressions, layerMap, messages)
    {
        _indexService = indexService;
        _scope = scope;
        _factProducer = factProducer;
        _registry = registry;
        _fileHelper = fileHelper;
        _messages = messages;
        _textSource = textSource;
    }

    protected override string FileExtension => ".txt";

    protected override bool DiagnosticsEnabled => _scope.Enabled;

    public Task RevalidateDocumentAsync(string uri, CancellationToken ct)
    {
        if (!DiagnosticsEnabled) return Task.CompletedTask;

        var canonicalUri = _fileHelper.NormalizeUri(uri);
        var text = _textSource.GetText(canonicalUri)?.Text;
        if (text is null) return Task.CompletedTask;

        PublishForDocument(uri, text, _indexService.Current);
        return Task.CompletedTask;
    }

    public void ClearDocument(string uri)
    {
        Publish(EmptyParams(_fileHelper.NormalizeUri(uri)));
    }

    protected override void PublishForDocument(string uri, string text, GameIndex index)
    {
        var canonicalUri = _fileHelper.NormalizeUri(uri);
        if (!_scope.IsInScope(canonicalUri))
        {
            // A .txt outside the registry scope is not a dialog script; publishing empty also
            // clears anything stale from a scope change.
            Publish(EmptyParams(canonicalUri));
            return;
        }

        var document = StoryDialogParser.Parse(text);
        var diagnostics = new List<Diagnostic>();

        foreach (var problem in document.Problems)
            diagnostics.Add(ToLspDiagnostic(ToDiagnostic(problem)));

        foreach (var fact in _factProducer.Produce(document, canonicalUri))
        foreach (var diagnostic in _registry.Dispatch(fact, index))
            diagnostics.Add(ToLspDiagnostic(diagnostic));

        // Applied once, on the way out, using the parse already in hand - so every producer above
        // is covered without any of them knowing about scopes.
        var scan = DialogSuppressionCommentParser.Parse(text, document);
        diagnostics.AddRange(scan.ProblemDiagnostics(text.Split('\n'), _messages));

        var kept = FilterSuppressed(diagnostics, scan.Ranges);

        Publish(new PublishDiagnosticsParams
        {
            Uri = DocumentUri.From(canonicalUri),
            Diagnostics = new Container<Diagnostic>(kept)
        });
    }

    /// <summary>A problem of the game's reading, under its id; an argument read from a later line is a warning.</summary>
    internal static DialogDiagnostic ToDiagnostic(StoryDialogParseProblem problem)
    {
        var (id, level) = problem.Kind switch
        {
            StoryDialogProblemKind.NotAChapterHeader => (DiagnosticIds.DialogParseError, (DiagnosticLevel?)null),
            StoryDialogProblemKind.CommandBeforeChapter => (DiagnosticIds.DialogParseError, null),
            StoryDialogProblemKind.UnknownCommand => (DiagnosticIds.DialogUnknownCommand, null),
            StoryDialogProblemKind.ArgumentMissing => (DiagnosticIds.DialogCommandArity, null),
            StoryDialogProblemKind.ArgumentOnLaterLine => (DiagnosticIds.DialogCommandArity, DiagnosticLevel.Warning),
            StoryDialogProblemKind.ChapterNumberRead => (DiagnosticIds.DialogArgValue, null),
            StoryDialogProblemKind.ChapterNeverPlayed => (DiagnosticIds.DialogChapterNeverPlayed, null),
            StoryDialogProblemKind.CommentSwallowsLine => (DiagnosticIds.DialogCommentSwallowsLine, null),
            _ => throw new ArgumentOutOfRangeException(nameof(problem), problem.Kind, null)
        };
        return new DialogDiagnostic(problem.Message, problem.Line, problem.Column, problem.EndColumn, id, level);
    }

    private Diagnostic ToLspDiagnostic(DialogDiagnostic diagnostic)
    {
        return new Diagnostic
        {
            Severity = diagnostic.Severity.ToLsp(),
            Message = _messages.Format(diagnostic.Message),
            Range = new Range(diagnostic.Line, diagnostic.Column, diagnostic.Line, diagnostic.EndColumn),
            Source = AppProperties.LspServerId,
            // Always set in practice: the registry stamps each handler's DefaultId, and the
            // parse-problem path above passes one explicitly. Null stays possible in the type, and
            // an id-less diagnostic is simply unsuppressable rather than dropped.
            Code = diagnostic.Id is { } id ? new DiagnosticCode(id.ToString()) : (DiagnosticCode?)null
        };
    }
}