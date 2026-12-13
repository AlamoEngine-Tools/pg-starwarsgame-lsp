// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.LSP.Localisation.Rows;
using PG.StarWarsGame.LSP.Server.ModBrowser;
using PG.StarWarsGame.LSP.Server.Tests.Story;
using System.IO.Abstractions.TestingHelpers;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>The Mod Browser's requests (#270).</summary>
public sealed class ModBrowserHandlersTest
{
    private static readonly GameIndex s_index = GameIndex.Empty with
    {
        Baseline = BaselineIndex.Empty with
        {
            Symbols = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("Star_Destroyer",
            [
                new GameSymbol("Star_Destroyer", GameSymbolKind.XmlObject, "GameObjectType",
                    new UnknownOrigin("baseline"), null)
            ])
        }
    };

    private sealed class NoTags : IVariantTagSource
    {
        public IReadOnlyList<VariantTag>? TryGetTags(string objectId)
        {
            return null;
        }
    }

    /// <summary>No file is registered here, so none is ever read.</summary>
    private sealed class NoRows : ILocalisationRowReader
    {
        public LocDocument Read(string text, string extension, string? fileName = null)
        {
            throw new NotSupportedException();
        }

        public LocDocument ReadFile(string filePath)
        {
            throw new NotSupportedException();
        }
    }

    /// <summary>The outlines as the server wires them: the index's, then localisation, then story.</summary>
    private static ModBrowserOutlines Outlines()
    {
        var index = new FakeGameIndexService(s_index);
        var files = new FileHelper(new MockFileSystem());
        var schema = new SchemaProviderBuilder().Build();
        return new ModBrowserOutlines([
            new IndexOutlineSource(index, schema, new NoTags(), new FakeAssets(), files, [], []),
            new LocalisationOutlineSource(new LocalisationProjectRegistry(), new NoRows(), files,
                new ProjectLayerMap(files), ResxMessageCatalog.Server("en"),
                NullLogger<LocalisationOutlineSource>.Instance),
            new StoryOutlineSource(new StoryBattleFixture.ModelService(), index, schema, new ListedAssets(index))
        ], DossierFilter.None);
    }

    [Fact]
    public async Task EveryRequest_AnswersFromTheIndex()
    {
        var outlines = Outlines();
        var layers = new ProjectLayerMap(new FileHelper(new MockFileSystem()));

        var outline = await new GetSymbolOutlineHandler(outlines, layers)
            .Handle(new GetSymbolOutlineParams(SymbolOutlines.GameData), CancellationToken.None);
        var page = await new GetSymbolPageHandler(outlines)
            .Handle(new GetSymbolPageParams("xml:GameObjectType"), CancellationToken.None);
        var node = await new GetSymbolNodeHandler(outlines)
            .Handle(new GetSymbolNodeParams("xml:GameObjectType", "Star_Destroyer"), CancellationToken.None);

        Assert.Single(outline.Pages);
        Assert.Equal(1, page.Total);
        Assert.NotNull(node.Entry);
    }

    /// <summary>
    ///     The outlines are the server's to name (#383): a client reads the list off any outline
    ///     answer, so a second client keeps no list of its own and a new outline is no client change.
    /// </summary>
    [Fact]
    public async Task TheOutlineAnswer_NamesEveryOutline_InTheOrderASidebarListsThem()
    {
        var outline = await new GetSymbolOutlineHandler(Outlines(),
                new ProjectLayerMap(new FileHelper(new MockFileSystem())))
            .Handle(new GetSymbolOutlineParams(SymbolOutlines.GameData), CancellationToken.None);

        Assert.Equal(
        [
            SymbolOutlines.GameData, SymbolOutlines.Assets, SymbolOutlines.Scripts, SymbolOutlines.Schema,
            SymbolOutlines.Localisation, SymbolOutlines.Story
        ], outline.Outlines);
    }
}