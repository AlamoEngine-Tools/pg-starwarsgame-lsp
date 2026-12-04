// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Features;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Core.Xml;
using PG.StarWarsGame.LSP.Xml.HoverStrategies;
using PG.StarWarsGame.LSP.Xml.Util;

namespace PG.StarWarsGame.LSP.Xml;

public sealed class XmlHoverHandler : IHoverProvider
{
    private readonly ILspConfigurationProvider _config;
    private readonly IGameAssetResolver _assets;
    private readonly IEaWXmlContext _eaWXmlContext;
    private readonly IFileHelper _fileHelper;
    private readonly IGameIndexService _indexService;
    private readonly ILogger<XmlHoverHandler> _logger;
    private readonly IMessageCatalog _messages;
    private readonly IXmlParseCache _parseCache;
    private readonly ISchemaProvider _schema;
    private readonly IReadOnlyList<IXmlHoverStrategy> _strategies;

    // The strategies answer in registration order; the first with a hover wins.
    public XmlHoverHandler(
        IXmlParseCache parseCache,
        IGameIndexService indexService,
        ISchemaProvider schema,
        ILspConfigurationProvider config,
        ILogger<XmlHoverHandler> logger,
        IFileHelper fileHelper,
        IEaWXmlContext eaWXmlContext,
        IEnumerable<IXmlHoverStrategy> strategies,
        IMessageCatalog messages,
        IGameAssetResolver assets)
    {
        _parseCache = parseCache;
        _indexService = indexService;
        _schema = schema;
        _config = config;
        _logger = logger;
        _fileHelper = fileHelper;
        _eaWXmlContext = eaWXmlContext;
        _strategies = [.. strategies];
        _messages = messages;
        _assets = assets;
    }

    public bool Handles(string documentUri)
    {
        return documentUri.EndsWith(".xml", StringComparison.OrdinalIgnoreCase);
    }

    public Task<Hover?> HoverAsync(HoverParams request, CancellationToken ct)
    {
        _logger.LogDebug("Hover request at {Line}:{Character}",
            request.Position.Line, request.Position.Character);

        var uri = _fileHelper.NormalizeUri(request.TextDocument.Uri.ToString());
        if (!_eaWXmlContext.IsEaWXmlFile(uri))
            return Task.FromResult<Hover?>(null);
        var parsed = _parseCache.GetOrParse(uri);
        if (parsed is null)
            return Task.FromResult<Hover?>(null);
        var hapDoc = parsed.Html;

        var lineIndex = request.Position.Line;
        var charPos = request.Position.Character;

        if (!XmlUtility.TryGetRootNode(hapDoc, out var rootNode))
            return Task.FromResult<Hover?>(null);

        var node = parsed.ElementAt(lineIndex, charPos);
        if (node is null)
        {
            // Expected outside element content (comments, whitespace, prolog) - not a failure worth warning about.
            _logger.LogDebug(
                "Hover request at {Line}:{Character} produced no result: no tag at that position",
                lineIndex, charPos);
            return Task.FromResult<Hover?>(null);
        }

        // The root element names the file's kind and has nothing of its own to say.
        if (ReferenceEquals(node, rootNode))
            return Task.FromResult<Hover?>(null);

        var isOnTagName = XmlUtility.IsOnTagName(node, lineIndex, charPos);
        var locale = _config.Current.Locale;
        var index = _indexService.Current;

        var ctx = new HoverContext(uri, index, _schema, hapDoc, rootNode!, node, isOnTagName,
            lineIndex, charPos, locale, _messages, _assets);

        var hover = _strategies.Select(s => s.Handle(ctx)).FirstOrDefault(h => h is not null);
        if (hover is null)
            _logger.LogWarning(
                "Hover request at {Line}:{Character} produced no result: no strategy answered for the tag",
                lineIndex, charPos);
        else
            _logger.LogDebug("Hover resolved at {Line}:{Character}", lineIndex, charPos);

        return Task.FromResult(hover);
    }
}