// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     The four outlines the index answers - Game Data, Assets, Scripts, Schema - behind the outline
///     seam (#383): the catalog and the relations as they were, reached as one source.
/// </summary>
public sealed class IndexOutlineSourceTest
{
    private const string Units = "xml:GameObjectType";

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

    private static IndexOutlineSource Source()
    {
        return new IndexOutlineSource(new FakeGameIndexService(s_index), new SchemaProviderBuilder().Build(),
            new NoTags(), new FakeAssets(), new FileHelper(new MockFileSystem()), [], []);
    }

    [Fact]
    public void TheSource_ServesTheFourIndexOutlines_InTheOrderASidebarListsThem()
    {
        Assert.Equal(
            [SymbolOutlines.GameData, SymbolOutlines.Assets, SymbolOutlines.Scripts, SymbolOutlines.Schema],
            Source().Outlines);
    }

    [Fact]
    public void AnOutlinesPages_AreTheCatalogs()
    {
        Assert.Equal([new SymbolPageSummary(Units, 1)], Source().Pages(SymbolOutlines.GameData));
    }

    /// <summary>
    ///     Every page the catalog holds is the source's, the ones no outline lists among them - an
    ///     entry opens on such a page - and so is every XML type's, one no object is of included. Any
    ///     other page is another source's, or nobody's.
    /// </summary>
    [Fact]
    public void TheSource_OwnsEveryPageTheCatalogHolds_AndNoOther()
    {
        var source = Source();

        Assert.True(source.Owns(Units));
        Assert.True(source.Owns("luaScripts"));
        Assert.True(source.Owns("xml:Faction"));
        Assert.False(source.Owns("loc:/mod/text/MasterTextFile.csv"));
        Assert.False(source.Owns("noSuchPage"));
    }

    [Fact]
    public void APage_IsTheCatalogs()
    {
        var page = Source().Page(new GetSymbolPageParams(Units));

        Assert.Equal("Star_Destroyer", Assert.Single(page.Rows).Id);
        Assert.Equal(1, page.Total);
    }

    [Fact]
    public void ARelationsPage_ListsTheRelation_AndNothingForOneTheEntryLacks()
    {
        var page = Source().Page(new GetSymbolPageParams(Units)
            { Parent = new SymbolParent(Units, "Star_Destroyer", "noSuchRelation") });

        Assert.Equal(0, page.Total);
        Assert.Empty(page.Rows);
    }

    [Fact]
    public void ANode_IsTheEntryOpened()
    {
        var node = Source().Node(Units, "Star_Destroyer");

        Assert.Equal("Star_Destroyer", node.Entry?.Id);
    }

    /// <summary>A planet and a faction: one a game object that behaves as a planet, one a type of its own.</summary>
    private static IndexOutlineSource SourceWithKinds()
    {
        var index = GameIndex.Empty with
        {
            Baseline = BaselineIndex.Empty with
            {
                Symbols = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
                    .Add("Coruscant",
                    [
                        new GameSymbol("Coruscant", GameSymbolKind.XmlObject, "GameObjectType",
                            new UnknownOrigin("baseline"), null, null, ["PLANET"])
                    ])
                    .Add("Rebel",
                    [
                        new GameSymbol("Rebel", GameSymbolKind.XmlObject, "Faction", new UnknownOrigin("baseline"),
                            null)
                    ])
            }
        };
        var schema = new SchemaProviderBuilder()
            .WithKind(new ObjectKindDefinition { Kind = ObjectKindNames.Planet, Behaviors = ["PLANET"] })
            .Build();
        return new IndexOutlineSource(new FakeGameIndexService(index), schema, new NoTags(), new FakeAssets(),
            new FileHelper(new MockFileSystem()), [], []);
    }

    /// <summary>
    ///     What an entry binds on a path (#497): its type, and for a game object each kind the schema
    ///     says it behaves as - never the element it is declared with. An entry no page lists binds
    ///     nothing.
    /// </summary>
    [Fact]
    public void AnEntry_BindsItsType_AndAGameObjectEachKindItBehavesAs()
    {
        var source = SourceWithKinds();

        Assert.Equal(
            [
                new DossierBinding("GameObjectType", "Coruscant"),
                new DossierBinding(ObjectKindNames.Planet, "Coruscant")
            ],
            source.Binds(Units, "Coruscant"));
        Assert.Equal([new DossierBinding("Faction", "Rebel")], source.Binds("xml:Faction", "Rebel"));
        Assert.Empty(source.Binds(Units, "No_Such_Object"));
    }
}