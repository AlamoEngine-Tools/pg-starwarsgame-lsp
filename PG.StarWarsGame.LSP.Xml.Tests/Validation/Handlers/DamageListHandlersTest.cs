// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Project;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Xml.Validation;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

/// <summary>
///     The damage and armour lists against the game (FoC x64, measured): a built-in damage type and the
///     default names find their rows by their exact name, wherever they stand in the first 128 entries,
///     and a list past 128 entries loses the rest.
/// </summary>
public sealed class DamageListHandlersTest
{
    private const string Uri = "file:///gameconstants.xml";

    private static DiagnosticsContext Ctx(TargetGame game = TargetGame.FOC)
    {
        return new DiagnosticsContext(new SchemaProviderBuilder().Build(), GameIndex.Empty, Uri, "en", Game: game)
        {
            Messages = TestCatalogues.English
        };
    }

    private static List<DamageListEntry> EntriesOf(IEnumerable<string> names)
    {
        return names.Select((n, i) => new DamageListEntry(n, 1, i * 20)).ToList();
    }

    private static DamageTypeListFact ListOf(params string[] names)
    {
        return new DamageTypeListFact(Uri, 0, 15, 13, EntriesOf(names));
    }

    private static ArmorTypeListFact ArmorListOf(params string[] names)
    {
        return new ArmorTypeListFact(Uri, 0, 15, 12, EntriesOf(names));
    }

    // Every name the damage list must hold in a game: the default and the built-in types.
    private static string[] Complete(TargetGame game = TargetGame.FOC)
    {
        return BuiltInDamageTypes.Of(game).Prepend(BuiltInDamageTypes.DefaultDamageType).ToArray();
    }

    private static IReadOnlyList<XmlDiagnosticResult> Missing(DamageTypeListFact fact, TargetGame game = TargetGame.FOC)
    {
        IXmlDiagnosticsHandler handler = new BuiltInDamageTypeMissingHandler();
        return handler.Handle(fact, Ctx(game)).ToList();
    }

    private static IReadOnlyList<XmlDiagnosticResult> ArmorMissing(ArmorTypeListFact fact)
    {
        IXmlDiagnosticsHandler handler = new DefaultArmorTypeMissingHandler();
        return handler.Handle(fact, Ctx()).ToList();
    }

    [Fact]
    public void EveryRequiredName_AnywhereInTheList_IsNothingToReport()
    {
        // Order is irrelevant: the game finds each row by its name.
        var names = Complete().Reverse().Append("Mod_Damage");

        Assert.Empty(Missing(ListOf(names.ToArray())));
    }

    [Fact]
    public void AMissingBuiltInType_IsAWarningNamingIt()
    {
        var names = Complete().Where(n => n != "Damage_Fire").ToArray();

        var result = Assert.Single(Missing(ListOf(names)));

        Assert.Equal(DiagnosticIds.DamageTypeNotListed, result.Id);
        Assert.Equal(DiagnosticLevel.Warning, DiagnosticIds.DamageTypeNotListed.DeclaredLevel);
        Assert.Contains("'Damage_Fire'", result.Message);
        Assert.Null(result.OverrideColumn); // on the list's own tag
    }

    // A type that names no damage type deals Damage_Default, looked up by name like any other.
    [Fact]
    public void AMissingDefaultDamageType_IsAWarningNamingIt()
    {
        var names = BuiltInDamageTypes.Of(TargetGame.FOC).ToArray();

        var result = Assert.Single(Missing(ListOf(names)));

        Assert.Equal(DiagnosticIds.DamageTypeNotListed, result.Id);
        Assert.Contains("'Damage_Default'", result.Message);
        Assert.DoesNotContain("Built-in", result.Message);
    }

    // The name is matched by a checksum of its exact bytes, so another letter case is another name.
    [Fact]
    public void ABuiltInTypeInAnotherLetterCase_IsMissing_AndTheFindingSitsOnTheEntry()
    {
        var names = Complete().Select(n => n == "Damage_Fire" ? "DAMAGE_FIRE" : n).ToArray();

        var result = Assert.Single(Missing(ListOf(names)));

        Assert.Contains("'Damage_Fire'", result.Message);
        Assert.Contains("'DAMAGE_FIRE'", result.Message);
        var at = Array.IndexOf(names, "DAMAGE_FIRE");
        Assert.Equal(1, result.OverrideLine);
        Assert.Equal(at * 20, result.OverrideColumn);
        Assert.Equal("DAMAGE_FIRE".Length, result.OverrideLength);
    }

    // The game reads the first 128 entries only: a required name after them has no row.
    [Fact]
    public void ARequiredNamePastThe128thEntry_IsMissing()
    {
        var filler = Enumerable.Range(0, 128).Select(i => $"Mod_{i}");
        var names = filler.Concat(Complete()).ToArray();

        Assert.Equal(Complete().Length, Missing(ListOf(names)).Count);
    }

    [Fact]
    public void TheBuiltInTypes_AreTheGamesOwn()
    {
        var foc = BuiltInDamageTypes.Of(TargetGame.FOC);

        Assert.Equal(20, foc.Count);
        Assert.Equal("Damage_Normal", foc[0]);
        Assert.Equal("Damage_Drain_Life", foc[^1]);
        Assert.DoesNotContain("Damage_Debug_Chear", foc);
        Assert.DoesNotContain(BuiltInDamageTypes.DefaultDamageType, foc);
    }

    // EaW builds in three types fewer, so its own list, which lacks them, is complete.
    [Fact]
    public void InAnEawProject_TheFocOnlyTypesAreNotRequired()
    {
        var eaw = BuiltInDamageTypes.Of(TargetGame.EAW);

        Assert.Equal(17, eaw.Count);
        Assert.DoesNotContain("Damage_Infection", eaw);
        Assert.Empty(Missing(ListOf(Complete(TargetGame.EAW)), TargetGame.EAW));
        Assert.Equal(3, Missing(ListOf(Complete(TargetGame.EAW))).Count);
    }

    // ── armour defaults ──────────────────────────────────────────────────────

    [Fact]
    public void BothArmourDefaults_AnywhereInTheList_AreNothingToReport()
    {
        Assert.Empty(ArmorMissing(ArmorListOf("Armor_Hero", "Shield_Default", "Armor_Default")));
    }

    [Theory]
    [InlineData("Armor_Default", "Armor_Type")]
    [InlineData("Shield_Default", "Shield_Armor_Type")]
    public void AMissingArmourDefault_IsAWarningNamingItAndTheTagItStandsIn(string missing, string tag)
    {
        var names = new[] { "Armor_Default", "Shield_Default", "Armor_Hero" }.Where(n => n != missing).ToArray();

        var result = Assert.Single(ArmorMissing(ArmorListOf(names)));

        Assert.Equal(DiagnosticIds.ArmorDefaultNotListed, new DefaultArmorTypeMissingHandler().DefaultId);
        Assert.Equal(DiagnosticLevel.Warning, DiagnosticIds.ArmorDefaultNotListed.DeclaredLevel);
        Assert.Contains($"'{missing}'", result.Message);
        Assert.Contains(tag, result.Message);
        Assert.Null(result.OverrideColumn);
    }

    [Fact]
    public void AnArmourDefaultInAnotherLetterCase_IsMissing_AndTheFindingSitsOnTheEntry()
    {
        var result = Assert.Single(ArmorMissing(ArmorListOf("Armor_Default", "Armor_Hero", "shield_default")));

        Assert.Contains("'Shield_Default'", result.Message);
        Assert.Contains("'shield_default'", result.Message);
        Assert.Equal(40, result.OverrideColumn);
        Assert.Equal("shield_default".Length, result.OverrideLength);
    }

    [Fact]
    public void AnArmourDefaultPastThe128thEntry_IsMissing()
    {
        var names = Enumerable.Range(0, 128).Select(i => $"Armor_{i}").Append("Armor_Default").Append("Shield_Default");

        Assert.Equal(2, ArmorMissing(ArmorListOf(names.ToArray())).Count);
    }

    [Fact]
    public void AnOverflow_IsAWarningNamingTheListAndTheFirstIgnoredEntry()
    {
        IXmlDiagnosticsHandler handler = new DamageListOverflowHandler();

        var result = Assert.Single(handler.Handle(
            new DamageListOverflowFact(Uri, 3, 4, 5, "Armor_Types", 130, "Armor_X"), Ctx()));

        Assert.Equal(DiagnosticIds.DamageListOverflow, handler.DefaultId);
        Assert.Equal(DiagnosticLevel.Warning, DiagnosticIds.DamageListOverflow.DeclaredLevel);
        Assert.Contains("Armor_Types", result.Message);
        Assert.Contains("130", result.Message);
        Assert.Contains("'Armor_X'", result.Message);
    }
}
