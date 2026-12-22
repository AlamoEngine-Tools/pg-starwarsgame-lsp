// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using MediatR;
using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Client.Capabilities;
using OmniSharp.Extensions.LanguageServer.Protocol.Document;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using OmniSharp.Extensions.LanguageServer.Protocol.Server.Capabilities;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Xml;

public sealed class XmlTextDocumentSyncHandler : TextDocumentSyncHandlerBase
{
    private readonly IEaWXmlContext _eaWXmlContext;
    private readonly IFileHelper _fileHelper;
    private readonly IStartupGate _gate;
    private readonly IGameIndexService _indexService;
    private readonly ILogger<XmlTextDocumentSyncHandler> _logger;
    private readonly IGameWorkspaceHost _workspaceHost;

    public XmlTextDocumentSyncHandler(IGameWorkspaceHost workspaceHost, IGameIndexService indexService,
        IFileHelper fileHelper, IEaWXmlContext eaWXmlContext, IStartupGate gate,
        ILogger<XmlTextDocumentSyncHandler> logger)
    {
        _workspaceHost = workspaceHost;
        _indexService = indexService;
        _fileHelper = fileHelper;
        _eaWXmlContext = eaWXmlContext;
        _gate = gate;
        _logger = logger;
    }

    public override async Task<Unit> Handle(DidOpenTextDocumentParams request, CancellationToken ct)
    {
        var uri = _fileHelper.NormalizeUri(request.TextDocument.Uri.ToString());
        var text = request.TextDocument.Text;
        var version = request.TextDocument.Version ?? 0;
        _logger.LogDebug("didOpen {Uri} v{Version}: gate {Gate}", uri, version, _gate.IsOpen ? "open" : "buffering");

        // While the startup pipeline runs, the gate buffers this open and replays it after the
        // index is built and the EaW directories are known. The IsEaWXmlFile gate is evaluated
        // inside the thunk so it sees the populated context at run time.
        await _gate.RunOrBufferAsync(TextDocumentNames.DidOpen, async token =>
        {
            if (!_eaWXmlContext.IsEaWXmlFile(uri))
            {
                _logger.LogDebug("didOpen {Uri} ignored: outside the EaW XML directories", uri);
                return;
            }

            _workspaceHost.AddOrUpdate(uri, text, version);
            // Open (not Update): client versions restart at 1 per open session, while the didClose
            // re-index below preserves the committed version - the open starts a new version epoch.
            await _indexService.OpenDocumentAsync(uri, text, version, token);
        }, ct);
        return Unit.Value;
    }

    public override async Task<Unit> Handle(DidChangeTextDocumentParams request, CancellationToken ct)
    {
        var uri = _fileHelper.NormalizeUri(request.TextDocument.Uri.ToString());
        var text = request.ContentChanges.LastOrDefault()?.Text ?? string.Empty;
        var version = request.TextDocument.Version ?? 0;

        await _gate.RunOrBufferAsync(TextDocumentNames.DidChange, async token =>
        {
            if (!_eaWXmlContext.IsEaWXmlFile(uri)) return;
            _workspaceHost.AddOrUpdate(uri, text, version);
            await _indexService.UpdateDocumentAsync(uri, text, version, token);
        }, ct);
        return Unit.Value;
    }

    public override async Task<Unit> Handle(DidCloseTextDocumentParams request, CancellationToken ct)
    {
        var uri = _fileHelper.NormalizeUri(request.TextDocument.Uri.ToString());

        await _gate.RunOrBufferAsync(TextDocumentNames.DidClose, async token =>
        {
            if (!_eaWXmlContext.IsEaWXmlFile(uri)) return;

            _workspaceHost.Remove(uri);
            await _indexService.RestoreFromDiskAsync(_fileHelper, uri, token);
        }, ct);

        return Unit.Value;
    }

    public override Task<Unit> Handle(DidSaveTextDocumentParams request, CancellationToken ct)
    {
        return Unit.Task;
    }

    // By extension, like every sync handler: OmniSharp routes an open to the handler whose
    // selector matches these attributes, so the three handlers must agree on what a file is.
    public override TextDocumentAttributes GetTextDocumentAttributes(DocumentUri uri)
    {
        return new TextDocumentAttributes(uri, DocumentLanguages.LanguageIdOf(uri.ToString()));
    }

    protected override TextDocumentSyncRegistrationOptions CreateRegistrationOptions(
        TextSynchronizationCapability capability, ClientCapabilities clientCapabilities)
    {
        // Logged because the server sometimes starts without XML document sync reaching this
        // handler at all - didOpen is then routed to nothing, no text ever enters the workspace
        // host, and the session publishes no diagnostics for any file until it is restarted. A
        // debugger breakpoint proves the call happened but suspends the handshake, which makes an
        // intermittent fault impractical to count; this line can be counted over many restarts.
        _logger.LogDebug("XML document sync registered");

        return new TextDocumentSyncRegistrationOptions
        {
            DocumentSelector = TextDocumentSelector.ForLanguage("xml"),
            Change = TextDocumentSyncKind.Full
        };
    }
}