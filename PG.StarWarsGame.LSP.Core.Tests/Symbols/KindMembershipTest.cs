// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Core.Tests.Symbols;

/// <summary>
///     Which unit lists name an object (#347): what a kind resting on membership - a squadron's or a
///     company's unit - is judged by, read from the lists every game object's symbol records.
/// </summary>
public sealed class KindMembershipTest
{
    private const string Squadron = "Squadron_Units";
    private const string Company = "Company_Units";

    private static readonly ObjectKindDefinition s_squadronUnit = new()
    {
        Kind = "SquadronUnit", MemberOf = [Squadron]
    };

    // A workspace object, inspected: it records the lists it writes, none by default.
    private static GameSymbol Object(string id, Dictionary<string, string[]>? lists = null)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, GameTypeNames.GameObjectType,
            new FileOrigin($"file:///{id}.xml", 0, 0), null, MemberLists: lists ?? new());
    }

    private static GameSymbol XWingSquadron()
    {
        return Object("X_Wing_Squadron", new() { [Squadron] = ["X_Wing", "Y_Wing"] });
    }

    private static GameSymbol InfantrySquad()
    {
        return Object("Rebel_Infantry_Squad", new() { [Company] = ["Rebel_Trooper"] });
    }

    // A shipped object: null lists is a baseline built before lists were recorded.
    private static GameSymbol Shipped(string id, Dictionary<string, string[]>? lists)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, GameTypeNames.GameObjectType,
            new FileOrigin($@"DATA\XML\{id}.XML", 0, 0), null, MemberLists: lists);
    }

    private static (GameIndex Index, KindMembership Membership) Build(params GameSymbol[] symbols)
    {
        return Build([], symbols);
    }

    private static (GameIndex Index, KindMembership Membership) Build(GameSymbol[] shipped,
        params GameSymbol[] symbols)
    {
        var index = GameIndex.Empty with
        {
            Baseline = BaselineIndex.Empty with
            {
                Symbols = shipped.ToImmutableDictionary(s => s.Id, s => ImmutableArray.Create(s),
                    StringComparer.OrdinalIgnoreCase)
            },
            WorkspaceDefinitions = symbols.ToImmutableDictionary(s => s.Id, s => ImmutableArray.Create(s),
                StringComparer.OrdinalIgnoreCase)
        };
        var schema = new SchemaProviderBuilder()
            .WithKind(s_squadronUnit)
            .WithKind(new ObjectKindDefinition { Kind = "CompanyUnit", MemberOf = [Company] })
            .Build();
        return (index, KindMembership.Of(index, schema));
    }

    [Fact]
    public void AUnitASquadronLists_IsASquadronUnit()
    {
        var (index, membership) = Build(XWingSquadron(), Object("X_Wing"), Object("Y_Wing"));

        Assert.Equal(KindMatch.Yes, ObjectKinds.Match(index, index.Resolve("X_Wing")!, s_squadronUnit, membership));
        Assert.Equal(KindMatch.Yes, ObjectKinds.Match(index, index.Resolve("Y_Wing")!, s_squadronUnit, membership));
    }

    [Fact]
    public void AUnitNoSquadronLists_IsNoSquadronUnit()
    {
        var (index, membership) = Build(XWingSquadron(), Object("Rebel_Trooper"), InfantrySquad());

        Assert.Equal(KindMatch.No,
            ObjectKinds.Match(index, index.Resolve("Rebel_Trooper")!, s_squadronUnit, membership));
        Assert.Equal(["Company_Units"], membership.GroupsOf("Rebel_Trooper"));
    }

    // Without the lists read, membership stays the honest third answer.
    [Fact]
    public void WithoutMembership_AMembershipPredicateIsStillUnknown()
    {
        var (index, _) = Build(XWingSquadron(), Object("X_Wing"));

        Assert.Equal(KindMatch.Unknown, ObjectKinds.Match(index, index.Resolve("X_Wing")!, s_squadronUnit));
    }

    // A baseline built before lists recorded none: a unit no recorded list names may still be a member.
    [Fact]
    public void AGameObjectNobodyInspected_LeavesAnUnlistedUnitUnknown()
    {
        var (index, membership) = Build([Shipped("Rebel_Squadron", null)],
            XWingSquadron(), Object("X_Wing"), Object("A_Wing"));

        Assert.Equal(KindMatch.Yes, ObjectKinds.Match(index, index.Resolve("X_Wing")!, s_squadronUnit, membership));
        Assert.Equal(KindMatch.Unknown,
            ObjectKinds.Match(index, index.Resolve("A_Wing")!, s_squadronUnit, membership));
    }

    // ── the baseline's shipped objects ───────────────────────────────────────

    [Fact]
    public void AShippedSquadronsRecordedList_MakesItsUnitASquadronUnit()
    {
        var (index, membership) = Build([
            Shipped("Rebel_Squadron", new() { [Squadron] = ["A_Wing"] }), Shipped("A_Wing", new())
        ]);

        Assert.Equal(KindMatch.Yes, ObjectKinds.Match(index, index.Resolve("A_Wing")!, s_squadronUnit, membership));
    }

    [Fact]
    public void EveryListRecorded_AUnitNoListNames_IsNoMember()
    {
        var (index, membership) = Build([
            Shipped("Rebel_Squadron", new() { [Squadron] = ["A_Wing"] }), Shipped("Rebel_Trooper", new())
        ]);

        Assert.Equal(KindMatch.No,
            ObjectKinds.Match(index, index.Resolve("Rebel_Trooper")!, s_squadronUnit, membership));
    }

    // A mod's definition of a shipped squadron replaces the game's, list and all.
    [Fact]
    public void AModsSquadron_ReplacesTheShippedList()
    {
        var (index, membership) = Build([
            Shipped("Rebel_Squadron", new() { [Squadron] = ["A_Wing"] }), Shipped("A_Wing", new())
        ], Object("Rebel_Squadron", new() { [Squadron] = ["B_Wing"] }), Object("B_Wing"));

        Assert.Equal(KindMatch.No, ObjectKinds.Match(index, index.Resolve("A_Wing")!, s_squadronUnit, membership));
        Assert.Equal(KindMatch.Yes, ObjectKinds.Match(index, index.Resolve("B_Wing")!, s_squadronUnit, membership));
    }

    // A list the schema spells in another case is the same list: a deserialized dictionary keeps no comparer.
    [Fact]
    public void AListRecordedInAnotherCase_IsTheSameList()
    {
        var (index, membership) = Build(Object("X_Wing_Squadron", new() { ["SQUADRON_UNITS"] = ["X_Wing"] }),
            Object("X_Wing"));

        Assert.Equal(KindMatch.Yes, ObjectKinds.Match(index, index.Resolve("X_Wing")!, s_squadronUnit, membership));
    }
}