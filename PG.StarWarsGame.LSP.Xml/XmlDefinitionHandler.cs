// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Client.Capabilities;
using OmniSharp.Extensions.LanguageServer.Protocol.Document;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Xml.Util;
using LspRange = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Xml;

public sealed class XmlDefinitionHandler : DefinitionHandlerBase
{
    private readonly IGameAssetResolver _assets;
    private readonly IEaWXmlContext _eaWXmlContext;
    private readonly IFileHelper _fileHelper;
    private readonly IGameIndexService _indexService;
    private readonly ILogger<XmlDefinitionHandler> _logger;
    private readonly IXmlParseCache _parseCache;
    private readonly ISchemaProvider _schema;

    public XmlDefinitionHandler(IGameIndexService indexService, IFileHelper fileHelper,
        ILogger<XmlDefinitionHandler> logger, IEaWXmlContext eaWXmlContext, IXmlParseCache parseCache,
        ISchemaProvider schema, IGameAssetResolver assets)
    {
        _indexService = indexService;
        _fileHelper = fileHelper;
        _logger = logger;
        _eaWXmlContext = eaWXmlContext;
        _parseCache = parseCache;
        _schema = schema;
        _assets = assets;
    }

    public override Task<LocationOrLocationLinks?> Handle(DefinitionParams request, CancellationToken ct)
    {
        var uri = _fileHelper.NormalizeUri(request.TextDocument.Uri.ToString());
        if (!_eaWXmlContext.IsEaWXmlFile(uri))
            return Task.FromResult<LocationOrLocationLinks?>(null);
        var index = _indexService.Current;

        // The name of a model or a texture is no reference of the index: it is read from the value the
        // cursor sits in. One that opens no file ends here - a definition is found by its line alone, and
        // falling through would open whichever starts on the line the name is written on.
        if (_parseCache.GetOrParse(uri) is { } parsed)
        {
            var node = parsed.ElementAt(request.Position.Line, request.Position.Character);
            if (AssetValue.Of(ReferenceKind.ModelFile, parsed, node, _schema, index)?.At(request.Position) is { } model)
                return Task.FromResult(ResolveAssetDefinition(model, _assets.LocateModel(model.Name)));
            if (AssetValue.Of(ReferenceKind.TextureFile, parsed, node, _schema, index)?.At(request.Position) is
                { } texture)
                return Task.FromResult(ResolveAssetDefinition(texture,
                    _assets.LocateTexture(GameTextureName.Directory + texture.Name)));
        }

        if (!index.Documents.TryGetValue(uri, out var docIndex))
            return Task.FromResult<LocationOrLocationLinks?>(null);

        var hit = XmlPositionResolver.FindAtPosition(docIndex, request.Position.Line, request.Position.Character);
        if (hit is null)
            return Task.FromResult<LocationOrLocationLinks?>(null);

        // Enum value references: "enum:{EnumName}/{ValueName}" - look up in WorkspaceEnumValueDefinitions.
        if (hit.Value.Id.StartsWith("enum:", StringComparison.Ordinal))
            return Task.FromResult(ResolveEnumDefinition(hit.Value.Id, hit.Value.Range, index));

        // Group keys have no single definition - they link co-members. Go-to surfaces the whole set
        // (a peek list) so the otherwise-invisible grouping is discoverable from F12, mirroring what
        // find-references returns; each link keeps the group-key token as its origin selection range.
        if (index.AllGroupMemberships.TryGetValue(hit.Value.Id, out var members) && members.Length > 0)
        {
            var links = new List<LocationOrLocationLink>();
            foreach (var m in members)
                if (m.MemberOrigin is FileOrigin { IsNavigable: true } memberOrigin)
                    links.Add(new LocationOrLocationLink(memberOrigin.ToLspLocationLink(hit.Value.Range)));

            return Task.FromResult(
                links.Count > 0 ? new LocationOrLocationLinks(links) : null);
        }

        // Ability names written without an owner: search across owners rather than against the
        // owner-scoped id the ability was indexed under.
        var symbol = OwnerAgnosticReferenceId.TryGetBareName(hit.Value.Id, out var bareName)
            ? index.ResolveOwnerAgnostic(bareName)
            : index.Resolve(hit.Value.Id, hit.Value.TypeName);
        if (symbol?.Origin is not FileOrigin { IsNavigable: true } fo)
        {
            // Baseline symbols carry a game-relative path (DATA\XML\...) the editor cannot open;
            // resolving to one means there is no workspace definition to navigate to.
            if (_logger.IsEnabled(LogLevel.Debug))
                _logger.LogDebug("Go-to-def: {Id} resolved to non-navigable origin {Origin}", hit.Value.Id,
                    symbol?.Origin);
            return Task.FromResult<LocationOrLocationLinks?>(null);
        }

        if (_logger.IsEnabled(LogLevel.Debug))
            _logger.LogDebug("Go-to-def: {Id} -> {Uri}:{Line}", hit.Value.Id, fo.Uri, fo.Line);
        return Task.FromResult<LocationOrLocationLinks?>(
            new LocationOrLocationLinks(new LocationOrLocationLink(fo.ToLspLocationLink(hit.Value.Range))));
    }

    private LocationOrLocationLinks? ResolveEnumDefinition(string id, LspRange originSelectionRange, GameIndex index)
    {
        // id format: "enum:{EnumName}/{ValueName}"
        var slash = id.IndexOf('/', "enum:".Length);
        if (slash < 0) return null;

        var enumName = id["enum:".Length..slash];
        var valueName = id[(slash + 1)..];

        if (!index.WorkspaceEnumValueDefinitions.TryGetValue(enumName, out var valueMap))
            return null;
        if (!valueMap.TryGetValue(valueName, out var origin) || !origin.IsNavigable)
            return null;

        if (_logger.IsEnabled(LogLevel.Debug))
            _logger.LogDebug("Go-to-def (enum): {Id} -> {Uri}:{Line}", id, origin.Uri, origin.Line);
        return new LocationOrLocationLinks(new LocationOrLocationLink(origin.ToLspLocationLink(originSelectionRange)));
    }

    // The file the game opens for a model or texture name, when it is a file on disk: the project's, a
    // dependency's or a game folder's. An entry of an archive, a name the game only lists and a name that
    // resolves nowhere have no file to open, and get nothing rather than an error (#185, #420).
    private LocationOrLocationLinks? ResolveAssetDefinition(AssetName asset, GameAssetLocation? location)
    {
        if (location is not { IsFile: true } found)
        {
            if (_logger.IsEnabled(LogLevel.Debug))
                _logger.LogDebug("Go-to-def (asset): {Asset} has no file to open", asset.Name);
            return null;
        }

        if (_logger.IsEnabled(LogLevel.Debug))
            _logger.LogDebug("Go-to-def (asset): {Asset} -> {Path}", asset.Name, found.ResolvedPath);
        var start = new LspRange(new Position(0, 0), new Position(0, 0));
        return new LocationOrLocationLinks(new LocationOrLocationLink(new LocationLink
        {
            TargetUri = DocumentUri.From(_fileHelper.PathToFileUri(found.ResolvedPath)),
            TargetRange = start,
            TargetSelectionRange = start,
            OriginSelectionRange = asset.Range
        }));
    }

    protected override DefinitionRegistrationOptions CreateRegistrationOptions(
        DefinitionCapability capability, ClientCapabilities clientCapabilities)
    {
        return new DefinitionRegistrationOptions { DocumentSelector = TextDocumentSelector.ForLanguage("xml") };
    }
}