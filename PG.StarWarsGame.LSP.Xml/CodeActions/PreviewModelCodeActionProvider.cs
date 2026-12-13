// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Newtonsoft.Json.Linq;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Xml;
using PG.StarWarsGame.LSP.Xml.Util;

namespace PG.StarWarsGame.LSP.Xml.CodeActions;

/// <summary>
///     Offers "Preview model X.ALO" on a value that names a model: a whole model tag from anywhere on
///     its line, and the model item of a slotted tuple under the cursor.
/// </summary>
/// <remarks>
///     A model that is not found is offered DISABLED with the reason rather than left out, so the
///     reader sees that the action exists and why it cannot run. A value that is not an
///     <c>.alo</c> gets nothing: there is no file to open, and the format diagnostic already says
///     what is wrong.
/// </remarks>
internal sealed class PreviewModelCodeActionProvider : IXmlCursorCodeActionProvider
{
    public const string PreviewModelCommand = "aet-eaw-edit.lsp.previewModel";

    private static readonly string[] ModelExtensions = [".alo"];

    private readonly IMessageCatalog _messages;
    private readonly IGameAssetResolver _assets;
    private readonly IFileHelper _fileHelper;
    private readonly IGameIndexService _indexService;
    private readonly IXmlParseCache _parseCache;
    private readonly ISchemaProvider _schema;

    public PreviewModelCodeActionProvider(IXmlParseCache parseCache, ISchemaProvider schema,
        IGameIndexService indexService, IGameAssetResolver assets, IFileHelper fileHelper, IMessageCatalog messages)
    {
        _parseCache = parseCache;
        _schema = schema;
        _indexService = indexService;
        _assets = assets;
        _fileHelper = fileHelper;
        _messages = messages;
    }

    public IEnumerable<CommandOrCodeAction> Handle(DocumentUri documentUri, Position position)
    {
        var parsed = _parseCache.GetOrParse(_fileHelper.NormalizeUri(documentUri.ToString()));
        if (parsed is null)
            return [];

        // The element that ENCLOSES the cursor line, not the one that starts on it: a multi-line
        // value puts most of its items on lines where no element starts.
        var value = AssetValue.Of(ReferenceKind.ModelFile, parsed,
            XmlUtility.FindEnclosingElement(parsed.Html, position.Line), _schema,
            _indexService.Current);
        if (value is null)
            return [];

        // A tuple offers the model item under the cursor; a model tag offers its model from anywhere
        // on its line.
        var whole = value is { Slotted: false, Names.Count: > 0 } ? value.Names[0] : null;
        var model = (value.At(position) ?? whole)?.Name;

        if (string.IsNullOrEmpty(model) || !model.EndsWith(".alo", StringComparison.OrdinalIgnoreCase))
            return [];

        var found = _assets.Names.Find(model, ModelExtensions, AssetLookup.Model) is not null;
        return
        [
            new CommandOrCodeAction(new CodeAction
            {
                Title = _messages.Format("PreviewModelAction_Preview", model),
                Command = new Command
                {
                    Title = _messages.Format("PreviewModelAction_Preview", model),
                    Name = PreviewModelCommand,
                    Arguments = new JArray(model)
                },
                Disabled = found
                    ? null
                    : new CodeActionDisabled
                        { Reason = _messages.Format("PreviewModelAction_NotFound") }
            })
        ];
    }
}