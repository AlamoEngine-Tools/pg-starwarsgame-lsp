// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Core.Tests.Symbols;

public sealed class EffectiveObjectResolverTest
{
    private const string Type = "SpaceUnit";

    // ── helpers ──────────────────────────────────────────────────────────────

    private static GameSymbol Sym(string id, string? variantBaseId = null)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, Type,
            new FileOrigin($"file:///{id}.xml", 0, 0), null, variantBaseId);
    }

    private static VariantTag Tag(string name, string value)
    {
        return new VariantTag(name, value, $"<{name}>{value}</{name}>", 0);
    }

    private static GameIndex WorkspaceIndex(params GameSymbol[] symbols)
    {
        var defs = symbols
            .GroupBy(s => s.Id, StringComparer.OrdinalIgnoreCase)
            .ToImmutableDictionary(g => g.Key, g => g.ToImmutableArray(), StringComparer.OrdinalIgnoreCase);
        return GameIndex.Empty with { WorkspaceDefinitions = defs };
    }

    private static EffectiveObjectResolver Resolver(GameIndex index, FakeTagSource source, FakeSchema? schema = null)
    {
        return new EffectiveObjectResolver(index, (schema ?? new FakeSchema()).Build(), source);
    }

    private static EffectiveTag TagNamed(EffectiveObject o, string name)
    {
        return o.Tags.Single(t => t.TagName == name);
    }

    // ── not found ────────────────────────────────────────────────────────────

    [Fact]
    public void Resolve_UnknownId_NotFound()
    {
        var result = Resolver(GameIndex.Empty, new FakeTagSource()).Resolve("MISSING");

        Assert.False(result.Found);
    }

    // ── one id, several types ────────────────────────────────────────────────

    private static readonly GameSymbol SarlaccFaction = new("Sarlacc", GameSymbolKind.XmlObject, "Faction",
        new FileOrigin("file:///factions.xml", 1682, 1), null);

    /// <summary>
    ///     A variant's base lives in the variant's own type - the parser types the base reference
    ///     with it - so a faction of the same name is never the base of a unit.
    /// </summary>
    [Fact]
    public void Resolve_AVariantsBase_IsTheObjectOfTheVariantsOwnType()
    {
        var unit = Sym("Sarlacc");
        var variant = Sym("Sarlacc_Large", "Sarlacc");
        var index = WorkspaceIndex(SarlaccFaction, unit, variant);
        var source = new FakeTagSource()
            .With(SarlaccFaction, Tag("Color", "153, 21, 223"))
            .With(unit, Tag("Tactical_Health", "5"))
            .With(variant, Tag("Scale_Factor", "2"));

        var result = Resolver(index, source).Resolve("Sarlacc_Large");

        Assert.Equal(["Sarlacc_Large", "Sarlacc"], result.Chain);
        Assert.Equal("5", TagNamed(result, "Tactical_Health").Value);
        Assert.DoesNotContain(result.Tags, t => t.TagName == "Color");
    }

    [Fact]
    public void Resolve_ByIdAndType_ReadsThatTypesObject()
    {
        var unit = Sym("Sarlacc");
        var index = WorkspaceIndex(unit, SarlaccFaction);
        var source = new FakeTagSource()
            .With(SarlaccFaction, Tag("Color", "153, 21, 223"))
            .With(unit, Tag("Tactical_Health", "5"));

        var faction = Resolver(index, source).Resolve("Sarlacc", "Faction");
        var none = Resolver(index, source).Resolve("Sarlacc", "HardPoint");

        Assert.Equal("Faction", faction.TypeName);
        Assert.Equal("153, 21, 223", TagNamed(faction, "Color").Value);
        Assert.False(none.Found);
    }

    // ── plain object (no base) ───────────────────────────────────────────────

    [Fact]
    public void Resolve_PlainObject_ReturnsOwnTags()
    {
        var index = WorkspaceIndex(Sym("OBJ"));
        var source = new FakeTagSource().With("OBJ", Tag("Max_Health", "100"), Tag("Mass", "5"));

        var result = Resolver(index, source).Resolve("OBJ");

        Assert.True(result.Found);
        Assert.Equal(2, result.Tags.Length);
        Assert.All(result.Tags, t => Assert.Equal(VariantProvenance.Own, t.Provenance));
        Assert.Equal(["OBJ"], result.Chain);
    }

    // ── single-level inheritance ─────────────────────────────────────────────

    [Fact]
    public void Resolve_Variant_InheritsBaseTag_NotRedefined()
    {
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Max_Health", "100"))
            .With("V", Tag("Mass", "5"));

        var result = Resolver(index, source).Resolve("V");

        var health = TagNamed(result, "Max_Health");
        Assert.Equal("100", health.Value);
        Assert.Equal(VariantProvenance.Inherited, health.Provenance);
        Assert.Equal("B", health.OriginObjectId);
    }

    [Fact]
    public void Resolve_Variant_OverridesBaseTag()
    {
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Max_Health", "100"))
            .With("V", Tag("Max_Health", "250"));

        var result = Resolver(index, source).Resolve("V");

        var health = TagNamed(result, "Max_Health");
        Assert.Equal("250", health.Value);
        Assert.Equal(VariantProvenance.Overridden, health.Provenance);
        Assert.Equal("V", health.OriginObjectId);
    }

    // ── base value carried alongside the winning value (#73 / #63) ───────────

    [Fact]
    public void Resolve_OverriddenTag_CarriesTheValueItReplaced()
    {
        // The UX has to be able to say "tech_level 0 (was 99)", so the replaced value must survive
        // resolution rather than being silently overwritten.
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Tech_Level", "99"))
            .With("V", Tag("Tech_Level", "0"));

        var result = Resolver(index, source).Resolve("V");

        var tech = TagNamed(result, "Tech_Level");
        Assert.Equal("0", tech.Value);
        Assert.Equal("99", tech.BaseValue);
    }

    [Fact]
    public void Resolve_MergedTag_CarriesTheBaseValueItWasUnionedWith()
    {
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Death_Clone", "Damage_Normal, Base_Clone"))
            .With("V", Tag("Death_Clone", "Hero_Clone"));
        var schema = new FakeSchema().WithMode("Death_Clone", VariantMode.Merge);

        var result = Resolver(index, source, schema).Resolve("V");

        var clone = TagNamed(result, "Death_Clone");
        Assert.Equal("Damage_Normal, Base_Clone, Hero_Clone", clone.Value);
        Assert.Equal("Damage_Normal, Base_Clone", clone.BaseValue);
    }

    [Fact]
    public void Resolve_AddedAndInheritedTags_HaveNoBaseValue()
    {
        // Nothing was replaced in either case, so there is no "was X" to report.
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Max_Health", "100"))
            .With("V", Tag("Shield", "50"));

        var result = Resolver(index, source).Resolve("V");

        Assert.Null(TagNamed(result, "Shield").BaseValue);
        Assert.Null(TagNamed(result, "Max_Health").BaseValue);
    }

    [Fact]
    public void Resolve_ThreeLayerChain_BaseValueIsTheOneImmediatelyReplaced()
    {
        // A > B > C: the value V replaces is B's, not the root C's - "was" must mean the value the
        // object actually inherited, not the oldest one in the chain.
        var index = WorkspaceIndex(Sym("A", "B"), Sym("B", "C"), Sym("C"));
        var source = new FakeTagSource()
            .With("C", Tag("Tech_Level", "1"))
            .With("B", Tag("Tech_Level", "2"))
            .With("A", Tag("Tech_Level", "3"));

        var result = Resolver(index, source).Resolve("A");

        var tech = TagNamed(result, "Tech_Level");
        Assert.Equal("3", tech.Value);
        Assert.Equal("2", tech.BaseValue);
    }

    [Fact]
    public void Resolve_MultipleAllowedMergeTag_KeepsEachOccurrenceSeparate()
    {
        // Death_Clone is a (DamageType, CloneObject) pair, one element per damage type. Unioning the
        // tokens of every occurrence into one flat list drops repeated damage types as "duplicates",
        // which silently detaches the surviving clone names from their damage type. Each element has
        // to survive as its own tag.
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B",
                Tag("Death_Clone", "Damage_Fire, A_Fire_Clone"),
                Tag("Death_Clone", "Damage_Force_Lightning, A_Lightning_Clone"))
            .With("V",
                Tag("Death_Clone", "Damage_Fire, B_Fire_Clone"),
                Tag("Death_Clone", "Damage_Force_Lightning, B_Lightning_Clone"));
        var schema = new FakeSchema().WithMode("Death_Clone", VariantMode.Merge).WithMultiple("Death_Clone");

        var result = Resolver(index, source, schema).Resolve("V");

        var clones = result.Tags.Where(t => t.TagName == "Death_Clone").ToList();
        Assert.Equal(4, clones.Count);
        Assert.Equal(
            [
                "Damage_Fire, A_Fire_Clone", "Damage_Force_Lightning, A_Lightning_Clone",
                "Damage_Fire, B_Fire_Clone", "Damage_Force_Lightning, B_Lightning_Clone"
            ],
            clones.Select(c => c.Value));
        // The base's own entries are inherited; only the variant's are the additive ones.
        Assert.Equal(
            [
                VariantProvenance.Inherited, VariantProvenance.Inherited,
                VariantProvenance.Merged, VariantProvenance.Merged
            ],
            clones.Select(c => c.Provenance));
    }

    [Fact]
    public void Resolve_SingleOccurrenceMergeTag_StillUnionsTokens()
    {
        // A flat list-valued tag that is not multipleAllowed keeps the union semantics.
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Tags", "A, B"))
            .With("V", Tag("Tags", "C"));
        var schema = new FakeSchema().WithMode("Tags", VariantMode.Merge);

        var result = Resolver(index, source, schema).Resolve("V");

        Assert.Equal("A, B, C", TagNamed(result, "Tags").Value);
    }

    [Fact]
    public void Resolve_Variant_AddsNewTag()
    {
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Max_Health", "100"))
            .With("V", Tag("Shield", "50"));

        var result = Resolver(index, source).Resolve("V");

        Assert.Equal(VariantProvenance.Added, TagNamed(result, "Shield").Provenance);
    }

    // ── merge mode ───────────────────────────────────────────────────────────

    [Fact]
    public void Resolve_MergeMode_UnionsValues()
    {
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Tags", "A, B"))
            .With("V", Tag("Tags", "C"));
        var schema = new FakeSchema().WithMode("Tags", VariantMode.Merge);

        var result = Resolver(index, source, schema).Resolve("V");

        var merged = TagNamed(result, "Tags");
        Assert.Equal(VariantProvenance.Merged, merged.Provenance);
        Assert.Equal("A, B, C", merged.Value);
    }

    // ── a repeat outside the variant overlay ─────────────────────────────────

    // The game parses one object's tags in order with the overlay off: a list field keeps the
    // entries of every occurrence, whatever the tag does on a variant.
    [Fact]
    public void Resolve_AListTagRepeatedInOneObject_KeepsBothOccurrencesEntries()
    {
        var index = WorkspaceIndex(Sym("U"));
        var source = new FakeTagSource().With("U", Tag("Tags", "A, B"), Tag("Tags", "C"));
        var schema = new FakeSchema().WithRepeat("Tags", RepeatMode.ADD);

        var result = Resolver(index, source, schema).Resolve("U");

        Assert.Equal("A, B, C", TagNamed(result, "Tags").Value);
        Assert.Equal(VariantProvenance.Own, TagNamed(result, "Tags").Provenance);
    }

    [Fact]
    public void Resolve_AScalarTagRepeatedInOneObject_KeepsTheLaterValue()
    {
        var index = WorkspaceIndex(Sym("U"));
        var source = new FakeTagSource().With("U", Tag("Speed", "1"), Tag("Speed", "2"));

        var result = Resolver(index, source).Resolve("U");

        Assert.Equal("2", TagNamed(result, "Speed").Value);
    }

    // A tag that may appear several times holds one entry per occurrence - each Death_Clone is its
    // own damage type and clone - so a repeat adds an occurrence rather than joining the values.
    [Fact]
    public void Resolve_AMultipleAllowedListTagRepeatedInOneObject_KeepsEachOccurrence()
    {
        var index = WorkspaceIndex(Sym("U"));
        var source = new FakeTagSource().With("U", Tag("Death_Clone", "Damage_Cable_Attack, Clone_A"),
            Tag("Death_Clone", "Damage_Normal, Clone_B"));
        var schema = new FakeSchema().WithRepeat("Death_Clone", RepeatMode.ADD).WithMultiple("Death_Clone");

        var result = Resolver(index, source, schema).Resolve("U");

        Assert.Equal(["Damage_Cable_Attack, Clone_A", "Damage_Normal, Clone_B"],
            result.Tags.Where(t => t.TagName == "Death_Clone").Select(t => t.Value));
    }

    // The overlay still clears such a list: a variant's own occurrences replace the base's, and add
    // to each other.
    [Fact]
    public void Resolve_AVariantsRepeatedListTag_ReplacesTheBasesList_AndAddsWithinItself()
    {
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Tags", "A"))
            .With("V", Tag("Tags", "C"), Tag("Tags", "D"));
        var schema = new FakeSchema().WithRepeat("Tags", RepeatMode.ADD);

        var tag = TagNamed(Resolver(index, source, schema).Resolve("V"), "Tags");

        Assert.Equal("C, D", tag.Value);
        Assert.Equal(VariantProvenance.Overridden, tag.Provenance);
        Assert.Equal("A", tag.BaseValue);
    }

    // ── a targeting set defined twice ────────────────────────────────────────

    // The game parses a second set of an existing name into the first: lists gain the second's
    // entries, single values take the second's, and an empty value writes nothing.
    [Fact]
    public void Resolve_ATargetingSetDefinedTwice_IsBothDefinitionsParsedInLoadOrder()
    {
        const string registry = "data/xml/targetingprioritysetfiles.xml";
        var first = new GameSymbol("Set", GameSymbolKind.XmlObject, "TargetingPrioritySet",
            new FileOrigin("file:///c:/mod/data/xml/a.xml", 1, null), null);
        var second = new GameSymbol("Set", GameSymbolKind.XmlObject, "TargetingPrioritySet",
            new FileOrigin("file:///c:/mod/data/xml/b.xml", 1, null), null);
        var order = LoadOrder.From(
            [
                new RegistryWalk(registry, null,
                [
                    new RegistryWalkEntry("a.xml", "file:///c:/mod/data/xml/a.xml"),
                    new RegistryWalkEntry("b.xml", "file:///c:/mod/data/xml/b.xml")
                ])
            ],
            [
                new MetafileDefinition(registry, MetafileType.FileRegistry, ["TargetingPrioritySet"])
                {
                    DuplicateNames = DuplicateNameRule.MERGE
                }
            ], []);
        var index = WorkspaceIndex(second, first) with { LoadOrder = order };
        var source = new FakeTagSource()
            .With(first, Tag("Attack_Priorities", "Infantry, 1.0"), Tag("Category_Exclusions", "Fighter"),
                Tag("Unit_Exclusions", "Tie_Fighter"))
            .With(second, Tag("Attack_Priorities", "Vehicle, 2.0"), Tag("Category_Exclusions", "Bomber"),
                Tag("Unit_Exclusions", ""));
        var schema = new FakeSchema()
            .WithRepeat("Attack_Priorities", RepeatMode.ADD)
            .WithRepeat("Unit_Exclusions", RepeatMode.ADD);

        var result = Resolver(index, source, schema).Resolve("Set", "TargetingPrioritySet");

        Assert.Equal("Infantry, 1.0, Vehicle, 2.0", TagNamed(result, "Attack_Priorities").Value);
        Assert.Equal("Bomber", TagNamed(result, "Category_Exclusions").Value);
        Assert.Equal("Tie_Fighter", TagNamed(result, "Unit_Exclusions").Value);
    }

    /// <summary>
    ///     An additive tag APPENDS. A value the base already has is contributed again, not dropped.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Measured in the engine's tag-value mapper: the 17 additive type codes
    ///         push into a plain vector with no reset and no membership test on either path, so the
    ///         engine's list really does carry the repeat. Nothing in the engine ever removes one.
    ///     </para>
    ///     <para>
    ///         This used to union, which made the effective object we compute disagree with the
    ///         game for any chain that re-contributes a value - and for the spawn tables, where
    ///         repeating an entry is how you ask for two of that unit, the count itself was wrong.
    ///     </para>
    /// </remarks>
    [Fact]
    public void Resolve_MergeMode_KeepsAValueTheBaseAlreadyHad()
    {
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Tags", "A, B"))
            .With("V", Tag("Tags", "B, C"));
        var schema = new FakeSchema().WithMode("Tags", VariantMode.Merge);

        var result = Resolver(index, source, schema).Resolve("V");

        Assert.Equal("A, B, B, C", TagNamed(result, "Tags").Value);
    }

    // Repeats WITHIN one layer survive too - the engine reads them one after another.
    [Fact]
    public void Resolve_MergeMode_KeepsRepeatsInsideOneLayersValue()
    {
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Tags", "A"))
            .With("V", Tag("Tags", "C, C"));
        var schema = new FakeSchema().WithMode("Tags", VariantMode.Merge);

        var result = Resolver(index, source, schema).Resolve("V");

        Assert.Equal("A, C, C", TagNamed(result, "Tags").Value);
    }

    // Appending accumulates down the WHOLE chain, so a value contributed at every level appears
    // once per level.
    [Fact]
    public void Resolve_MergeMode_AccumulatesRepeatsAlongTheChain()
    {
        var index = WorkspaceIndex(Sym("V2", "V1"), Sym("V1", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Tags", "X"))
            .With("V1", Tag("Tags", "X"))
            .With("V2", Tag("Tags", "X"));
        var schema = new FakeSchema().WithMode("Tags", VariantMode.Merge);

        var result = Resolver(index, source, schema).Resolve("V2");

        Assert.Equal("X, X, X", TagNamed(result, "Tags").Value);
    }

    // ── ignored mode ─────────────────────────────────────────────────────────

    [Fact]
    public void Resolve_IgnoredMode_VariantCannotOverride_BaseValueKept()
    {
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Locked", "base"))
            .With("V", Tag("Locked", "ignored"));
        var schema = new FakeSchema().WithMode("Locked", VariantMode.Ignored);

        var result = Resolver(index, source, schema).Resolve("V");

        var locked = TagNamed(result, "Locked");
        Assert.Equal("base", locked.Value);
        Assert.Equal(VariantProvenance.Inherited, locked.Provenance);
    }

    [Fact]
    public void Resolve_IgnoredMode_VariantCannotAdd_TagDropped()
    {
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Max_Health", "100"))
            .With("V", Tag("Locked", "nope"));
        var schema = new FakeSchema().WithMode("Locked", VariantMode.Ignored);

        var result = Resolver(index, source, schema).Resolve("V");

        Assert.DoesNotContain(result.Tags, t => t.TagName == "Locked");
    }

    // ── multi-level chain ────────────────────────────────────────────────────

    [Fact]
    public void Resolve_ThreeLevelChain_AppliesInnermostFirst()
    {
        var index = WorkspaceIndex(Sym("Top", "Mid"), Sym("Mid", "Root"), Sym("Root"));
        var source = new FakeTagSource()
            .With("Root", Tag("A", "root"), Tag("B", "root"), Tag("C", "root"))
            .With("Mid", Tag("B", "mid"))
            .With("Top", Tag("C", "top"));

        var result = Resolver(index, source).Resolve("Top");

        Assert.Equal("root", TagNamed(result, "A").Value); // inherited from root
        Assert.Equal(VariantProvenance.Inherited, TagNamed(result, "A").Provenance);
        Assert.Equal("mid", TagNamed(result, "B").Value); // overridden at mid, inherited by top
        Assert.Equal(VariantProvenance.Inherited, TagNamed(result, "B").Provenance);
        Assert.Equal("top", TagNamed(result, "C").Value); // overridden at top
        Assert.Equal(VariantProvenance.Overridden, TagNamed(result, "C").Provenance);
        Assert.Equal(["Top", "Mid", "Root"], result.Chain);
    }

    // ── baseline base ────────────────────────────────────────────────────────

    [Fact]
    public void Resolve_BaselineBase_MergesWorkspaceVariantOnShippedObject()
    {
        var baseSym = Sym("SHIPPED");
        var baseline = BaselineIndex.Empty with
        {
            Symbols = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("SHIPPED", [baseSym]),
            ObjectTags = ImmutableDictionary<string, ImmutableArray<BaselineTag>>.Empty
                .Add("SHIPPED", [new BaselineTag("Max_Health", "100", "<Max_Health>100</Max_Health>", 2)])
        };
        var index = GameIndex.Empty with
        {
            Baseline = baseline,
            WorkspaceDefinitions = ImmutableDictionary.Create<string, ImmutableArray<GameSymbol>>(
                    StringComparer.OrdinalIgnoreCase)
                .Add("V", [Sym("V", "SHIPPED")])
        };
        var source = new FakeTagSource().With("V", Tag("Max_Health", "999"));

        var result = Resolver(index, source).Resolve("V");

        var health = TagNamed(result, "Max_Health");
        Assert.Equal("999", health.Value);
        Assert.Equal(VariantProvenance.Overridden, health.Provenance);
    }

    // ── cycle detection ──────────────────────────────────────────────────────

    [Fact]
    public void Resolve_DirectCycle_FlaggedCyclic()
    {
        var index = WorkspaceIndex(Sym("A", "A"));
        var source = new FakeTagSource().With("A", Tag("X", "1"));

        var result = Resolver(index, source).Resolve("A");

        Assert.True(result.Cyclic);
        Assert.Equal("A", result.CycleObjectId);
    }

    [Fact]
    public void Resolve_IndirectCycle_FlaggedCyclic()
    {
        var index = WorkspaceIndex(Sym("A", "B"), Sym("B", "A"));
        var source = new FakeTagSource().With("A", Tag("X", "1")).With("B", Tag("Y", "2"));

        var result = Resolver(index, source).Resolve("A");

        Assert.True(result.Cyclic);
    }

    // ── variant marker excluded ──────────────────────────────────────────────

    [Fact]
    public void Resolve_ExcludesVariantOfExistingTypeTagItself()
    {
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Max_Health", "100"))
            .With("V", Tag("Variant_Of_Existing_Type", "B"));
        var schema = new FakeSchema().WithVariantParent("Variant_Of_Existing_Type");

        var result = Resolver(index, source, schema).Resolve("V");

        Assert.DoesNotContain(result.Tags, t => t.TagName == "Variant_Of_Existing_Type");
        Assert.Contains(result.Tags, t => t.TagName == "Max_Health");
    }

    // ── a value the game never maps ──────────────────────────────────────────

    /// <summary>
    ///     Measured: the game's shared field mapper returns before converting an empty value, so the
    ///     field keeps what the earlier occurrence set. Han_Solo writes its icon and then an empty
    ///     Icon_Name, and the game shows the icon - so the effective object does too.
    /// </summary>
    [Fact]
    public void Resolve_EmptyRepeat_KeepsTheEarlierValue()
    {
        var index = WorkspaceIndex(Sym("OBJ"));
        var source = new FakeTagSource().With("OBJ",
            Tag("Icon_Name", "i_button_han_solo.tga"), Tag("Icon_Name", ""));

        var result = Resolver(index, source).Resolve("OBJ");

        Assert.Equal("i_button_han_solo.tga", TagNamed(result, "Icon_Name").Value);
    }

    /// <summary>The object parser withholds a value of exactly TBD before it reaches the mapper.</summary>
    [Fact]
    public void Resolve_TbdRepeat_IsWithheldLikeAnEmptyValue()
    {
        var index = WorkspaceIndex(Sym("OBJ"));
        var source = new FakeTagSource().With("OBJ",
            Tag("Icon_Name", "i_button_han_solo.tga"), Tag("Icon_Name", "TBD"));

        var result = Resolver(index, source).Resolve("OBJ");

        Assert.Equal("i_button_han_solo.tga", TagNamed(result, "Icon_Name").Value);
    }

    [Fact]
    public void Resolve_Variant_EmptyTag_KeepsTheBaseValue()
    {
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Icon_Name", "base.tga"))
            .With("V", Tag("Icon_Name", ""));

        var result = Resolver(index, source).Resolve("V");

        var tag = TagNamed(result, "Icon_Name");
        Assert.Equal("base.tga", tag.Value);
        Assert.Equal(VariantProvenance.Inherited, tag.Provenance);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("TBD")]
    public void Resolve_WithheldValue_WithNoEarlierValue_IsNoTag(string written)
    {
        var index = WorkspaceIndex(Sym("OBJ"));
        var source = new FakeTagSource().With("OBJ", Tag("Icon_Name", written), Tag("Max_Health", "100"));

        var result = Resolver(index, source).Resolve("OBJ");

        Assert.DoesNotContain(result.Tags, t => t.TagName == "Icon_Name");
        Assert.Equal("100", TagNamed(result, "Max_Health").Value);
    }

    [Fact]
    public void Resolve_EmptyRepeat_OfAnAdditiveTag_AddsNoOccurrence()
    {
        var index = WorkspaceIndex(Sym("OBJ"));
        var source = new FakeTagSource().With("OBJ",
            Tag("Death_Clone", "Damage_Fire, A_Fire_Clone"), Tag("Death_Clone", ""));
        var schema = new FakeSchema().WithMode("Death_Clone", VariantMode.Merge).WithMultiple("Death_Clone");

        var result = Resolver(index, source, schema).Resolve("OBJ");

        Assert.Equal("Damage_Fire, A_Fire_Clone", TagNamed(result, "Death_Clone").Value);
    }

    [Fact]
    public void Resolve_EmptyRepeat_OfAMergeTag_LeavesTheUnionAlone()
    {
        var index = WorkspaceIndex(Sym("V", "B"), Sym("B"));
        var source = new FakeTagSource()
            .With("B", Tag("Tags", "A"))
            .With("V", Tag("Tags", "C"), Tag("Tags", ""));
        var schema = new FakeSchema().WithMode("Tags", VariantMode.Merge);

        var result = Resolver(index, source, schema).Resolve("V");

        Assert.Equal("A, C", TagNamed(result, "Tags").Value);
    }

    /// <summary>
    ///     A sub-object list carries its content in child elements and no text value; the engine
    ///     reads it another way, so the measured skip does not apply and the list stays.
    /// </summary>
    [Fact]
    public void Resolve_ContainerWithoutTextValue_IsKept()
    {
        const string fragment =
            "<Unit_Abilities_Data><Unit_Ability><Type>DEFEND</Type></Unit_Ability></Unit_Abilities_Data>";
        var index = WorkspaceIndex(Sym("OBJ"));
        var source = new FakeTagSource().With("OBJ", new VariantTag("Unit_Abilities_Data", "", fragment, 0));

        var result = Resolver(index, source).Resolve("OBJ");

        Assert.Equal(fragment, TagNamed(result, "Unit_Abilities_Data").Fragment);
    }

    // ── presets: a copy at the tag (SFXEvent.Use_Preset, #499) ───────────────
    //
    // Measured in the 2024 engine: at the copy tag the event becomes a copy of the preset, keeping its
    // own name; tags before it are discarded; a single value after it replaces the copy's; a list tag
    // after it follows its repeat rule against the copy's; the preset flag is not carried over; a name
    // that resolves to nothing leaves the event as parsed.

    private static FakeSchema PresetSchema()
    {
        return new FakeSchema()
            .WithSemantic("Use_Preset", TagSemanticType.PresetCopy)
            .WithSemantic("Is_Preset", TagSemanticType.PresetFlag)
            .WithRepeat("Samples", RepeatMode.ADD);
    }

    [Fact]
    public void Resolve_PresetCopy_TakesThePresetsTags_ButNotItsFlag()
    {
        var index = WorkspaceIndex(Sym("P"), Sym("E"));
        var source = new FakeTagSource()
            .With("P", Tag("Is_Preset", "Yes"), Tag("Priority", "3"), Tag("Samples", "a.wav"))
            .With("E", Tag("Use_Preset", "P"), Tag("Max_Volume", "80"));

        var result = Resolver(index, source, PresetSchema()).Resolve("E");

        Assert.Equal(["E", "P"], result.Chain);
        Assert.True(result.CopiesPreset);
        Assert.Equal("3", TagNamed(result, "Priority").Value);
        Assert.Equal(VariantProvenance.Inherited, TagNamed(result, "Priority").Provenance);
        Assert.Equal("P", TagNamed(result, "Priority").OriginObjectId);
        Assert.Equal("a.wav", TagNamed(result, "Samples").Value);
        Assert.Equal(VariantProvenance.Added, TagNamed(result, "Max_Volume").Provenance);
        Assert.DoesNotContain(result.Tags, t => t.TagName == "Is_Preset");
        Assert.DoesNotContain(result.Tags, t => t.TagName == "Use_Preset");
    }

    [Fact]
    public void Resolve_PresetCopy_DiscardsTheTagsWrittenBeforeIt()
    {
        var index = WorkspaceIndex(Sym("P"), Sym("E"));
        var source = new FakeTagSource()
            .With("P", Tag("Priority", "3"))
            .With("E", Tag("Samples", "x.wav"), Tag("Use_Preset", "P"));

        var result = Resolver(index, source, PresetSchema()).Resolve("E");

        Assert.DoesNotContain(result.Tags, t => t.TagName == "Samples");
        Assert.Equal("3", TagNamed(result, "Priority").Value);
    }

    [Fact]
    public void Resolve_PresetCopy_ASingleValueAfterIt_ReplacesTheCopys()
    {
        var index = WorkspaceIndex(Sym("P"), Sym("E"));
        var source = new FakeTagSource()
            .With("P", Tag("Priority", "3"))
            .With("E", Tag("Use_Preset", "P"), Tag("Priority", "5"));

        var priority = TagNamed(Resolver(index, source, PresetSchema()).Resolve("E"), "Priority");

        Assert.Equal("5", priority.Value);
        Assert.Equal(VariantProvenance.Overridden, priority.Provenance);
        Assert.Equal("3", priority.BaseValue);
    }

    [Fact]
    public void Resolve_PresetCopy_AListAfterIt_AppendsToTheCopys()
    {
        var index = WorkspaceIndex(Sym("P"), Sym("E"));
        var source = new FakeTagSource()
            .With("P", Tag("Samples", "a.wav"))
            .With("E", Tag("Use_Preset", "P"), Tag("Samples", "b.wav"));

        var samples = TagNamed(Resolver(index, source, PresetSchema()).Resolve("E"), "Samples");

        Assert.Equal("a.wav, b.wav", samples.Value);
        Assert.Equal(VariantProvenance.Merged, samples.Provenance);
    }

    [Fact]
    public void Resolve_PresetCopy_TheFlagWrittenAfterIt_IsTheEventsOwn()
    {
        var index = WorkspaceIndex(Sym("P"), Sym("E"));
        var source = new FakeTagSource()
            .With("P", Tag("Is_Preset", "Yes"))
            .With("E", Tag("Use_Preset", "P"), Tag("Is_Preset", "Yes"));

        var flag = TagNamed(Resolver(index, source, PresetSchema()).Resolve("E"), "Is_Preset");

        Assert.Equal(VariantProvenance.Added, flag.Provenance);
    }

    [Fact]
    public void Resolve_PresetCopy_APresetOfAPreset_IsCopiedWhole()
    {
        var index = WorkspaceIndex(Sym("Q"), Sym("P"), Sym("E"));
        var source = new FakeTagSource()
            .With("Q", Tag("Priority", "1"))
            .With("P", Tag("Use_Preset", "Q"), Tag("Max_Volume", "50"), Tag("Is_Preset", "Yes"))
            .With("E", Tag("Use_Preset", "P"));

        var result = Resolver(index, source, PresetSchema()).Resolve("E");

        Assert.Equal(["E", "P", "Q"], result.Chain);
        Assert.Equal("Q", TagNamed(result, "Priority").OriginObjectId);
        Assert.Equal("P", TagNamed(result, "Max_Volume").OriginObjectId);
        Assert.DoesNotContain(result.Tags, t => t.TagName == "Is_Preset");
    }

    [Fact]
    public void Resolve_PresetCopy_ANameThatResolvesToNothing_LeavesTheEventAsParsed()
    {
        var index = WorkspaceIndex(Sym("E"));
        var source = new FakeTagSource()
            .With("E", Tag("Samples", "x.wav"), Tag("Use_Preset", "NOPE"), Tag("Priority", "2"));

        var result = Resolver(index, source, PresetSchema()).Resolve("E");

        Assert.Equal(["E"], result.Chain);
        Assert.Equal("x.wav", TagNamed(result, "Samples").Value);
        Assert.Equal("2", TagNamed(result, "Priority").Value);
        Assert.DoesNotContain(result.Tags, t => t.TagName == "Use_Preset");
    }

    [Fact]
    public void Resolve_PresetCopy_ASecondCopy_DiscardsEverythingBeforeIt()
    {
        var index = WorkspaceIndex(Sym("P"), Sym("Q"), Sym("E"));
        var source = new FakeTagSource()
            .With("P", Tag("Priority", "3"))
            .With("Q", Tag("Max_Volume", "40"))
            .With("E", Tag("Use_Preset", "P"), Tag("Samples", "x.wav"), Tag("Use_Preset", "Q"));

        var result = Resolver(index, source, PresetSchema()).Resolve("E");

        Assert.Equal(["E", "Q"], result.Chain);
        Assert.Equal(["Max_Volume"], result.Tags.Select(t => t.TagName));
    }

    [Fact]
    public void Resolve_PresetCopy_ACycle_StopsAndSaysWhere()
    {
        var index = WorkspaceIndex(Sym("P"), Sym("E"));
        var source = new FakeTagSource()
            .With("P", Tag("Use_Preset", "E"), Tag("Priority", "3"))
            .With("E", Tag("Use_Preset", "P"));

        var result = Resolver(index, source, PresetSchema()).Resolve("E");

        Assert.True(result.Cyclic);
        Assert.Equal("E", result.CycleObjectId);
    }

    // ── fakes ────────────────────────────────────────────────────────────────

    private sealed class FakeTagSource : IVariantTagSource
    {
        private readonly Dictionary<string, IReadOnlyList<VariantTag>> _byId =
            new(StringComparer.OrdinalIgnoreCase);

        private readonly Dictionary<GameSymbol, IReadOnlyList<VariantTag>> _bySymbol = [];

        public IReadOnlyList<VariantTag>? TryGetTags(string objectId)
        {
            return _byId.GetValueOrDefault(objectId);
        }

        public IReadOnlyList<VariantTag>? TryGetTags(GameSymbol symbol)
        {
            return _bySymbol.GetValueOrDefault(symbol) ?? TryGetTags(symbol.Id);
        }

        public FakeTagSource With(string id, params VariantTag[] tags)
        {
            _byId[id] = tags;
            return this;
        }

        public FakeTagSource With(GameSymbol symbol, params VariantTag[] tags)
        {
            _bySymbol[symbol] = tags;
            return this;
        }
    }

    /// <summary>The tag modes a test needs, built into the shared schema double.</summary>
    private sealed class FakeSchema
    {
        private readonly Dictionary<string, XmlTagDefinition> _tags = new(StringComparer.OrdinalIgnoreCase);

        public FakeSchemaProvider Build()
        {
            var builder = new SchemaProviderBuilder();
            foreach (var tag in _tags.Values)
                builder.WithTag(tag);
            return builder.Build();
        }

        public FakeSchema WithMode(string tag, VariantMode mode)
        {
            _tags[tag] = new XmlTagDefinition { Tag = tag, ValueType = XmlValueType.NameReference, VariantMode = mode };
            return this;
        }

        public FakeSchema WithRepeat(string tag, RepeatMode mode)
        {
            var existing = _tags.GetValueOrDefault(tag)
                           ?? new XmlTagDefinition { Tag = tag, ValueType = XmlValueType.NameReference };
            _tags[tag] = existing with { RepeatMode = mode };
            return this;
        }

        public FakeSchema WithMultiple(string tag)
        {
            var existing = _tags.GetValueOrDefault(tag)
                           ?? new XmlTagDefinition { Tag = tag, ValueType = XmlValueType.NameReference };
            _tags[tag] = existing with { MultipleAllowed = true };
            return this;
        }

        public FakeSchema WithVariantParent(string tag)
        {
            _tags[tag] = new XmlTagDefinition
            {
                Tag = tag, ValueType = XmlValueType.TypeReference,
                ReferenceKind = ReferenceKind.XmlObject, SemanticType = TagSemanticType.VariantParent
            };
            return this;
        }

        public FakeSchema WithSemantic(string tag, TagSemanticType semantic)
        {
            var existing = _tags.GetValueOrDefault(tag)
                           ?? new XmlTagDefinition { Tag = tag, ValueType = XmlValueType.NameReference };
            _tags[tag] = existing with { SemanticType = semantic };
            return this;
        }
    }
}