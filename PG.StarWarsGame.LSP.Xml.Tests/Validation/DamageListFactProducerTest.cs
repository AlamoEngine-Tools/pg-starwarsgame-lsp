// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Xml.Validation;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation;

/// <summary>
///     The damage and armour lists of <c>GameConstants.xml</c> as the game reads them (FoC x64, measured):
///     every entry of every occurrence of the tag, split at spaces, commas, tabs and line breaks, in
///     document order, and only the first 128 of each list.
/// </summary>
public sealed class DamageListFactProducerTest
{
    private const string Uri = "file:///gameconstants.xml";

    private static readonly DamageListFactProducer Sut = new();

    private static string GameConstantsWith(string body)
    {
        return $"<GameConstants>{body}</GameConstants>";
    }

    private static string Entries(string prefix, int count)
    {
        return string.Join(", ", Enumerable.Range(0, count).Select(i => $"{prefix}_{i}"));
    }

    [Fact]
    public void AppliesToEveryDocument_SinceOnlyItsTextSaysWhetherItDeclaresTheList()
    {
        Assert.True(Sut.AppliesTo("file:///units.xml"));
        Assert.Equal("damageLists", Sut.Name);
    }

    [Fact]
    public void DamageTypes_AreOneFactWithEveryEntryInOrder()
    {
        var xml = GameConstantsWith("<Damage_Types> Damage_Default, Damage_ATST,\n\tDamage_Normal </Damage_Types>");

        var fact = Assert.Single(Sut.Produce(xml, Uri).OfType<DamageTypeListFact>());

        Assert.Equal(["Damage_Default", "Damage_ATST", "Damage_Normal"], fact.Entries.Select(e => e.Name));
        Assert.Equal(xml.IndexOf("Damage_Types", StringComparison.Ordinal) - 1, fact.Column);
    }

    [Fact]
    public void ArmorTypes_AreOneFactWithEveryEntryInOrder()
    {
        var xml = GameConstantsWith("<Armor_Types>Armor_Default, Shield_Default</Armor_Types>" +
                                    "<Armor_Types>Armor_Hero</Armor_Types>");

        var fact = Assert.Single(Sut.Produce(xml, Uri).OfType<ArmorTypeListFact>());

        Assert.Equal(["Armor_Default", "Shield_Default", "Armor_Hero"], fact.Entries.Select(e => e.Name));
        Assert.Equal(xml.IndexOf("Armor_Types", StringComparison.Ordinal) - 1, fact.Column);
        Assert.Empty(Sut.Produce(xml, Uri).OfType<DamageTypeListFact>());
    }

    // The tag adds to the list each time it occurs, so the second element continues the first.
    [Fact]
    public void RepeatedDamageTypes_ContinueTheSameList()
    {
        var xml = GameConstantsWith("<Damage_Types>A, B</Damage_Types><Damage_Types>C</Damage_Types>");

        var fact = Assert.Single(Sut.Produce(xml, Uri).OfType<DamageTypeListFact>());

        Assert.Equal(["A", "B", "C"], fact.Entries.Select(e => e.Name));
    }

    [Fact]
    public void AnEntry_CarriesItsPosition()
    {
        var xml = GameConstantsWith("<Damage_Types>Damage_Default, damage_fire</Damage_Types>");

        var entry = Assert.Single(Sut.Produce(xml, Uri).OfType<DamageTypeListFact>()).Entries[1];

        Assert.Equal(0, entry.Line);
        Assert.Equal(xml.IndexOf("damage_fire", StringComparison.Ordinal), entry.Column);
    }

    [Fact]
    public void ACommentInTheList_IsNoEntry()
    {
        var xml = GameConstantsWith("<Damage_Types>A, <!-- add new types ABOVE this point --> B</Damage_Types>");

        Assert.Equal(["A", "B"], Assert.Single(Sut.Produce(xml, Uri).OfType<DamageTypeListFact>()).Entries
            .Select(e => e.Name));
    }

    [Fact]
    public void ADocumentWithoutTheList_HasNoFacts()
    {
        Assert.Empty(Sut.Produce("<GameObjectFiles><Unit Name=\"X\"/></GameObjectFiles>", "file:///units.xml"));
    }

    [Fact]
    public void ListsOf128Entries_HaveNoOverflow()
    {
        var xml = GameConstantsWith($"<Damage_Types>{Entries("D", 128)}</Damage_Types>" +
                                    $"<Armor_Types>{Entries("A", 128)}</Armor_Types>");

        Assert.Empty(Sut.Produce(xml, Uri).OfType<DamageListOverflowFact>());
    }

    [Theory]
    [InlineData("Damage_Types", "D")]
    [InlineData("Armor_Types", "A")]
    public void TheEntryAfterThe128th_IsTheOverflow(string tag, string prefix)
    {
        var xml = GameConstantsWith($"<{tag}>{Entries(prefix, 130)}</{tag}>");

        var fact = Assert.Single(Sut.Produce(xml, Uri).OfType<DamageListOverflowFact>());

        Assert.Equal(tag, fact.Tag);
        Assert.Equal(130, fact.Count);
        Assert.Equal($"{prefix}_128", fact.FirstIgnored);
        Assert.Equal(xml.IndexOf($"{prefix}_128", StringComparison.Ordinal), fact.Column);
        Assert.Equal($"{prefix}_128".Length, fact.Length);
    }
}
