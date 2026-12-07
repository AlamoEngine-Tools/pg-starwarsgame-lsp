// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Testing;

namespace PG.StarWarsGame.LSP.Core.Tests.Symbols;

/// <summary>
///     Which unit lists name an object (#347): what a kind resting on membership - a squadron's or a
///     company's unit - is judged by, read from every game object's effective tags.
/// </summary>
public sealed class KindMembershipTest
{
    private const string Squadron = "Squadron_Units";
    private const string Company = "Company_Units";

    private static readonly ObjectKindDefinition s_squadronUnit = new()
    {
        Kind = "SquadronUnit", MemberOf = [Squadron]
    };

    private static GameSymbol Object(string id)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, GameTypeNames.GameObjectType,
            new FileOrigin($"file:///{id}.xml", 0, 0), null);
    }

    private static VariantTag Tag(string name, string value, int order = 0)
    {
        return new VariantTag(name, value, $"<{name}>{value}</{name}>", order);
    }

    private static XmlTagDefinition UnitList(string name)
    {
        return new XmlTagDefinition
        {
            Tag = name, ValueType = XmlValueType.GameObjectTypeReferenceList, ReferenceKind = ReferenceKind.XmlObject,
            MultipleAllowed = true, RepeatMode = RepeatMode.ADD
        };
    }

    private sealed class Tags(Dictionary<string, VariantTag[]> byId) : IVariantTagSource
    {
        public IReadOnlyList<VariantTag>? TryGetTags(string objectId)
        {
            return byId.GetValueOrDefault(objectId);
        }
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
            .WithTag(UnitList(Squadron))
            .WithTag(UnitList(Company))
            .WithKind(s_squadronUnit)
            .WithKind(new ObjectKindDefinition { Kind = "CompanyUnit", MemberOf = [Company] })
            .Build();
        var tags = new Tags(new Dictionary<string, VariantTag[]>(StringComparer.OrdinalIgnoreCase)
        {
            ["X_Wing_Squadron"] =
                [Tag(Squadron, "X_Wing, X_Wing", 0), Tag(Squadron, "Y_Wing", 1)],
            ["Rebel_Infantry_Squad"] = [Tag(Company, "Rebel_Trooper, Rebel_Trooper")]
        });
        return (index, KindMembership.Of(index, schema, tags));
    }

    [Fact]
    public void AUnitASquadronLists_IsASquadronUnit()
    {
        var (index, membership) = Build(Object("X_Wing_Squadron"), Object("X_Wing"));

        Assert.Equal(KindMatch.Yes, ObjectKinds.Match(index, index.Resolve("X_Wing")!, s_squadronUnit, membership));
    }

    [Fact]
    public void AUnitNoSquadronLists_IsNoSquadronUnit()
    {
        var (index, membership) = Build(Object("X_Wing_Squadron"), Object("Rebel_Trooper"),
            Object("Rebel_Infantry_Squad"));

        Assert.Equal(KindMatch.No,
            ObjectKinds.Match(index, index.Resolve("Rebel_Trooper")!, s_squadronUnit, membership));
        Assert.Equal(["Company_Units"], membership.GroupsOf("Rebel_Trooper"));
    }

    // The list repeats and adds: a unit its second occurrence names is as much a member.
    [Fact]
    public void EveryOccurrenceOfARepeatedList_Counts()
    {
        var (index, membership) = Build(Object("X_Wing_Squadron"), Object("Y_Wing"));

        Assert.Equal(KindMatch.Yes, ObjectKinds.Match(index, index.Resolve("Y_Wing")!, s_squadronUnit, membership));
    }

    // Without the lists read, membership stays the honest third answer.
    [Fact]
    public void WithoutMembership_AMembershipPredicateIsStillUnknown()
    {
        var (index, _) = Build(Object("X_Wing_Squadron"), Object("X_Wing"));

        Assert.Equal(KindMatch.Unknown, ObjectKinds.Match(index, index.Resolve("X_Wing")!, s_squadronUnit));
    }

    // The baseline holds no game object's tags: a list the game itself writes cannot be read, so a unit
    // no readable list names may still be a member.
    [Fact]
    public void AGameObjectWhoseTagsAreNotHeld_LeavesAnUnlistedUnitUnknown()
    {
        var shipped = new GameSymbol("Rebel_Squadron", GameSymbolKind.XmlObject, GameTypeNames.GameObjectType,
            new FileOrigin(@"DATA\XML\SQUADRONS.XML", 0, 0), null);
        var (index, membership) = Build([shipped], Object("X_Wing_Squadron"), Object("X_Wing"), Object("A_Wing"));

        Assert.Equal(KindMatch.Yes, ObjectKinds.Match(index, index.Resolve("X_Wing")!, s_squadronUnit, membership));
        Assert.Equal(KindMatch.Unknown,
            ObjectKinds.Match(index, index.Resolve("A_Wing")!, s_squadronUnit, membership));
    }
}