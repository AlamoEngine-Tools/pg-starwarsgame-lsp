// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Server.ModBrowser.Pages;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser.Pages;

/// <summary>
///     The condition language a page and a dedicated tile say where they apply in (#347): a leaf
///     tests a kind the entry behaves like, and, or and not combine them, nesting as brackets.
/// </summary>
public sealed class ConditionsTest
{
    private static readonly FakeSchemaProvider s_schema = new SchemaProviderBuilder()
        .WithKind(new ObjectKindDefinition { Kind = "Planet", Behaviors = ["PLANET"] })
        .WithKind(new ObjectKindDefinition { Kind = "SpaceUnit", Behaviors = ["DUMMY_STARSHIP"] })
        .WithKind(new ObjectKindDefinition { Kind = "HeroUnit", Flags = ["Is_Named_Hero"] })
        .Build();

    private static PageSubject Subject(string[] behaviours, string[]? flags = null)
    {
        var symbol = new GameSymbol("Entry", GameSymbolKind.XmlObject, GameTypeNames.GameObjectType,
            new UnknownOrigin("test"), null, null, behaviours, flags);
        var index = GameIndex.Empty with
        {
            WorkspaceDefinitions = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
                .Add(symbol.Id, [symbol])
        };
        return new PageSubject(index, symbol, s_schema, null);
    }

    [Fact]
    public void AKind_HoldsForAnEntryOfThatKind()
    {
        Assert.True(Is.Kind("Planet").Evaluate(Subject(["PLANET"])));
        Assert.False(Is.Kind("Planet").Evaluate(Subject(["DUMMY_STARSHIP"])));
    }

    // A kind the index cannot decide - here a flag no index looked for - does not hold: a case
    // that cannot be judged is passed over, never guessed.
    [Fact]
    public void AKindTheIndexCannotDecide_DoesNotHold()
    {
        Assert.False(Is.Kind("HeroUnit").Evaluate(Subject(["DUMMY_STARSHIP"])));
    }

    [Fact]
    public void AKindTheSchemaDoesNotDeclare_DoesNotHold()
    {
        Assert.False(Is.Kind("Nothing").Evaluate(Subject(["PLANET"])));
    }

    [Fact]
    public void AndOrAndNot_Combine_NestingAsBrackets()
    {
        // Planet and (SpaceUnit or not HeroUnit)
        var condition = Is.And(Is.Kind("Planet"), Is.Or(Is.Kind("SpaceUnit"), Is.Not(Is.Kind("HeroUnit"))));

        Assert.True(condition.Evaluate(Subject(["PLANET"], [])));
        Assert.False(condition.Evaluate(Subject(["PLANET"], ["Is_Named_Hero"])));
        Assert.False(condition.Evaluate(Subject(["DUMMY_STARSHIP"], [])));
    }

    [Fact]
    public void TheFirstCaseThatHolds_Wins_AndTheElseTakesTheRest()
    {
        var pages = CaseWhen<string>
            .When(Is.Kind("Planet"), "planet")
            .When(Is.Or(Is.Kind("Planet"), Is.Kind("SpaceUnit")), "unit")
            .Else("generic");

        Assert.Equal("planet", pages.Pick(Subject(["PLANET"])));
        Assert.Equal("unit", pages.Pick(Subject(["DUMMY_STARSHIP"])));
        Assert.Equal("generic", pages.Pick(Subject(["IDLE"])));
    }
}