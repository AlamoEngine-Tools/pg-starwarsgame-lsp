// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Core.Tests.Symbols;

/// <summary>
///     A game object's affiliation as the index carries it (#286): read off the object's own
///     <c>Affiliation</c> tags at parse time, and through the variant chain at query time.
/// </summary>
/// <remarks>
///     The Mod Browser lists and filters thousands of objects by faction, so the factions ride on
///     the symbol rather than being resolved per row. The schema declares <c>Affiliation</c> a name
///     list with <c>repeatMode: add</c> and no <c>variantMode</c>: a second occurrence inside one
///     object adds to the first, and a variant that declares its own replaces its base's.
/// </remarks>
public sealed class SymbolAffiliationTest
{
    private static GameSymbol Object(string id, string? variantBase = null, params string[] affiliation)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, "GameObjectType",
            new UnknownOrigin("test"), null, variantBase,
            Affiliation: affiliation.Length == 0 ? null : affiliation);
    }

    private static GameIndex IndexOf(params GameSymbol[] symbols)
    {
        return GameIndex.Empty with
        {
            WorkspaceDefinitions = symbols.ToImmutableDictionary(
                s => s.Id, ImmutableArray.Create, StringComparer.OrdinalIgnoreCase)
        };
    }

    // ── reading an object's own tags ─────────────────────────────────────────

    [Fact]
    public void FromTags_ReadsEveryAffiliationTag_InOrder()
    {
        var factions = ObjectAffiliation.FromTags([
            ("Affiliation", "Empire, Underworld"),
            ("Max_Health", "100"),
            ("Affiliation", "Rebel")
        ]);

        Assert.Equal(["Empire", "Underworld", "Rebel"], factions!);
    }

    [Fact]
    public void FromTags_SplitsAsEveryNameListIsSplit()
    {
        var factions = ObjectAffiliation.FromTags([("Affiliation", "Empire,Rebel Underworld\n\tHutt_Cartels")]);

        Assert.Equal(["Empire", "Rebel", "Underworld", "Hutt_Cartels"], factions!);
    }

    // The parser lower-cases element names.
    [Fact]
    public void FromTags_MatchesTheTagNameInAnyCase()
    {
        Assert.Equal(["Empire"], ObjectAffiliation.FromTags([("affiliation", "Empire")])!);
    }

    // A blank value and TBD write no field, so they add nothing and leave the base's to inherit.
    [Fact]
    public void FromTags_WithheldValue_WritesNothing()
    {
        Assert.Null(ObjectAffiliation.FromTags([("Affiliation", "  "), ("Affiliation", "TBD")]));
        Assert.Equal(["Empire"], ObjectAffiliation.FromTags([("Affiliation", "Empire"), ("Affiliation", "")])!);
    }

    [Fact]
    public void FromTags_NoAffiliationTag_IsNull()
    {
        Assert.Null(ObjectAffiliation.FromTags([("Max_Health", "100")]));
    }

    // ── reading them back through the variant chain ──────────────────────────

    [Fact]
    public void AffiliationOf_OwnAffiliation_AnswersDirectly()
    {
        var index = IndexOf(Object("Star_Destroyer", null, "Empire"));

        Assert.Equal(["Empire"], index.AffiliationOf(index.Resolve("Star_Destroyer")!));
    }

    [Fact]
    public void AffiliationOf_VariantWithoutOwnAffiliation_AnswersWithItsBase()
    {
        var index = IndexOf(
            Object("Star_Destroyer", null, "Empire", "Underworld"),
            Object("Star_Destroyer_Elite", "Star_Destroyer"));

        Assert.Equal(["Empire", "Underworld"], index.AffiliationOf(index.Resolve("Star_Destroyer_Elite")!));
    }

    [Fact]
    public void AffiliationOf_VariantWithOwnAffiliation_ReplacesItsBases()
    {
        var index = IndexOf(
            Object("Star_Destroyer", null, "Empire"),
            Object("Pirate_Destroyer", "Star_Destroyer", "Pirates"));

        Assert.Equal(["Pirates"], index.AffiliationOf(index.Resolve("Pirate_Destroyer")!));
    }

    [Fact]
    public void AffiliationOf_WalksAChainOfVariants()
    {
        var index = IndexOf(
            Object("Root", null, "Rebel"),
            Object("Middle", "Root"),
            Object("Leaf", "Middle"));

        Assert.Equal(["Rebel"], index.AffiliationOf(index.Resolve("Leaf")!));
    }

    [Fact]
    public void AffiliationOf_CyclicChain_TerminatesEmpty()
    {
        var index = IndexOf(Object("A", "B"), Object("B", "A"));

        Assert.Empty(index.AffiliationOf(index.Resolve("A")!));
    }

    [Fact]
    public void AffiliationOf_UnknownBase_IsEmpty()
    {
        var index = IndexOf(Object("Orphan", "Missing_Base"));

        Assert.Empty(index.AffiliationOf(index.Resolve("Orphan")!));
    }

    [Fact]
    public void AffiliationOf_NoAffiliationAndNoBase_IsEmpty()
    {
        var index = IndexOf(Object("Plain"));

        Assert.Empty(index.AffiliationOf(index.Resolve("Plain")!));
    }

    // ── the symbol's value equality ──────────────────────────────────────────

    // A content-only re-parse is recognised by comparing symbol lists, so an edited affiliation
    // has to make the symbol unequal, and an unchanged one equal by value.
    [Fact]
    public void Equals_ComparesTheAffiliationByValue()
    {
        Assert.Equal(Object("X", null, "Empire"), Object("X", null, "Empire"));
        Assert.Equal(Object("X", null, "Empire").GetHashCode(), Object("X", null, "Empire").GetHashCode());
        Assert.NotEqual(Object("X", null, "Empire"), Object("X", null, "Rebel"));
        Assert.NotEqual(Object("X", null, "Empire"), Object("X"));
    }
}