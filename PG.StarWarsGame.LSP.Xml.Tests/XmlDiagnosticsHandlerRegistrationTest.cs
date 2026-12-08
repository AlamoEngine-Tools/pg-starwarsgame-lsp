// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.DependencyInjection;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Xml.Validation;

namespace PG.StarWarsGame.LSP.Xml.Tests;

/// <summary>
///     Guards that every concrete <see cref="IXmlDiagnosticsHandler" /> in the Xml assembly is
///     registered exactly once in <c>AddXmlLanguageServices</c>, so additions and deletions
///     cannot silently drift apart from the DI list.
/// </summary>
public sealed class XmlDiagnosticsHandlerRegistrationTest
{
    private static List<Type> AllConcreteHandlerTypes()
    {
        return
        [
            .. typeof(XmlLanguageServiceExtensions).Assembly
                .GetTypes()
                .Where(t => t is { IsClass: true, IsAbstract: false }
                            && typeof(IXmlDiagnosticsHandler).IsAssignableFrom(t))
        ];
    }

    private static List<Type> RegisteredHandlerTypes()
    {
        var services = new ServiceCollection();
        services.AddXmlLanguageServices();
        return
        [
            .. services
                .Where(d => d.ServiceType == typeof(IXmlDiagnosticsHandler))
                .Select(d => d.ImplementationType)
                .OfType<Type>()
        ];
    }

    [Fact]
    public void Every_concrete_handler_is_registered()
    {
        var expected = AllConcreteHandlerTypes().ToHashSet();
        var registered = RegisteredHandlerTypes().ToHashSet();

        var missing = expected.Except(registered).ToList();
        var extra = registered.Except(expected).ToList();

        Assert.True(missing.Count == 0,
            "Concrete handlers not registered in AddXmlLanguageServices: " +
            string.Join(", ", missing.Select(t => t.Name)));
        Assert.True(extra.Count == 0,
            "Registered handler types that do not exist as concrete handlers: " +
            string.Join(", ", extra.Select(t => t.Name)));
    }

    [Fact]
    public void Registered_handler_count_is_locked()
    {
        // Authoritative count of concrete IXmlDiagnosticsHandler registrations. Update this
        // deliberately whenever a handler is added or removed so the change is reviewed.
        // 100 → 99: StoryParamReferenceHandler retired - story object params are validated by
        // the generic reference pipeline since the collector emits GameReferences for them.
        // 99 → 100: VariantAdditiveMergeHandler added - reports that an additive tag set on both a
        // variant and its base accumulates rather than replaces (#63).
        // 100 → 101: PlanetModeExclusionListHandler added - validates the mode half and the pairing
        // of Autoresolve_Exclusion_Locations.
        // 101 → 102: HardpointMissingAttachmentBoneHandler added - a destroyable hardpoint with no
        // Attachment_Bone is indestructible (#53).
        // 102 → 104: HardpointBoneNotOnModelHandler + HardpointModelBonesUnavailableHandler added -
        // hardpoint bones cross-checked against the models of the objects mounting them (#53).
        // 104 → 105: HardpointAbilityNotOnOwnerHandler added - Special_Ability_Name must name an
        // ability the mounting object actually has (#53).
        // 105 → 106: VictoryConditionListHandler added - validates the Campaign victory-condition
        // lists (EnumValueList) against the GalacticVictoryCondition enum (A5).
        // 106 → 107: CampaignStoryAttachmentHandler added - validates how a <Campaign> attaches plot
        // manifests to factions across both *_Story_Name authoring forms.
        // 107 → 108: IconAwaitingRepackHandler added - an Icon_Name whose art exists as a raw source
        // but is missing from the workspace mega texture, i.e. drawn but never repacked. Kept apart
        // from TextureFileExistenceHandler because the fix is a rebuild, not a drawing.
        // 108 → 109: ModelTextureExistenceHandler added - the textures a model names INSIDE itself,
        // which no XML tag mentions and nothing therefore validated. Reported against the tag that
        // pulls the model in, because that is the only place in the document it can be anchored.
        // 109 -> 110: DamageStageNotOnModelHandler added - Land_Damage_Alternates naming a damage
        // stage nothing in the object's model is tagged _ALT<n> for, so the unit reaches that state
        // and does not change. One direction only: a model staging MORE than the XML uses is an
        // asset carrying more than this object asks of it, and is never reported.
        // 110 -> 111: UnnamedObjectHandler added - an object element whose Name attribute is empty
        // or absent. The parser skips it with a debug log, so it becomes no symbol at all: nothing
        // can reference or override it and it shows up in no list. Error rather than warning, and
        // safe at that severity - of the 44 shipped files containing the text Name="", every one is
        // inside a comment block, so the live count across foc/ and eaw/ is zero.
        // 111 -> 112: DamageAbsorbsNothingHandler added - both terms of the absorb formula at zero,
        // so the ability triggers and heals nothing. A cross-tag rule because neither value is
        // wrong alone: zero percentage with a flat amount, or the reverse, are both normal.
        // 112 -> 113: SpecialWeaponBehaviorHandler added - the first handler to ask about an object
        // OTHER than the one being edited, via DiagnosticsContext.Objects. Checks the behaviour
        // rather than the name, because vanilla's own special weapons (Ground_Ion_Cannon,
        // Ground_Empire_Hypervelocity_Gun) would fail the name rule the issue originally asked for.
        // 113 -> 114: VehicleThiefCloneHandler added - a capture clone with no EJECT_VEHICLE_THIEF
        // ability, so the thief can never get out. Second user of the cross-object seam. The
        // GARRISON_VEHICLE half was added later, in the same handler under its own id, once the
        // maintainer asked for it: it warns on two shipped foc clones that inherit the behaviour.
        // 114 -> 115: LandDamageTableMismatchHandler added - Land_Damage_Thresholds and
        // Land_Damage_Alternates are one positional table and must be the same length. Two of the
        // three columns the issue named: Land_Damage_SFX disagrees with the alternates on 42 of
        // foc's 219 objects and 37 of eaw's 161, so enforcing the stated three-column rule would
        // fire on the base game.
        // 115 -> 117: NonNegativeValueHandler and PositiveValueHandler added - two range rules the
        // engine states in its own error messages about 62 tags between them ("cannot be less than
        // zero", "must be greater than zero"), harvested from the 2018 binary. Opt-in by
        // validationId, so no XmlValueType member was invented and each tag keeps the numeric type
        // the engine actually parses.
        // 117 -> 118: BonusPercentageHandler added - nine *_Bonus_Percentage tags are multipliers
        // the engine adds to 1.0, so it rejects -1.0 or below. The bound is exclusive, which is
        // what separates this from a plain lower-bound check.
        // 118 -> 123: the remaining ranges the engine states, on the shared NumericRangeHandlerBase
        // (min, max, and whether each bound is inclusive). AngleDegreesHalfTurn, AngleDegreesFullTurn,
        // NegativeFraction, FractionBelowOne and BelowOne. The three existing range handlers moved
        // onto the same base rather than keeping their own copies of parse-and-compare.
        // 123 -> 124: MissingRequiredTagHandler added - seven tags a Leech_Shields_Ability cannot
        // run without, each with its own "has not been set" message in the binary. Scoped to the
        // element rather than the tag, since Beam_Texture_Name and friends appear on other
        // abilities where the rule does not apply.
        // 124 -> 125: ControlPointCurveHandler added, on a ListLengthHandlerBase that counts
        // ENTRIES rather than values (a curve point is an x,y pair). Three Cost_Mod_By_* tags need
        // at least two points; shape and per-token typing stay with the value type's own handler.
        // 125 -> 126: TagComparisonHandler added, fed by a TagComparisonRuleBase that relates one
        // numeric tag to another - Damage_Radius against Chase_Radius, Min_Respawn_Time against
        // Max_Respawn_Time. Requiring both tags scopes each rule without naming an element.
        // 126 -> 127: UnknownTagHandler added - an element written where a tag belongs that the
        // schema has no tag by that name for, which the engine reads and discards. Scoped to the
        // direct children of an object element: below that an element is the CONTENT of a tag and
        // is described by its value type, not by the tag table. Measured at that scope over foc/
        // and eaw/ it fires 3800 times on 458 distinct names, every one of which was checked
        // against the engine's parser table and has no row there - loud, but no false positives.
        // 127 -> 129: VariantBaseUnresolvedHandler and VariantChainTooDeepHandler added, the two
        // things a variant's base CHAIN can be wrong about as opposed to its tags. Unresolvable is
        // an error - it is the engine's only variant failure with no assert and no log line, so the
        // author gets no other signal. Too-deep is a warning worded as MAY fail, because the same
        // eleven-link chain resolves or does not depending on declaration order.
        // 129 -> 130: VariantTagNotSupportedHandler added - Variant_Of_Existing_Type on a type with
        // no variant machinery, which the engine logs as an unprocessed entry and then ignores.
        // Needs its own rule rather than falling out of UnknownTagHandler, because the tag resolver
        // falls back to a flat lookup across every type: a real tag on the wrong element resolves,
        // so the unknown-tag rule never sees it.
        // 130 -> 131: AtLeastNegativeOneHandler added - a floor of -1.0 INCLUSIVE, one boundary away
        // from BonusPercentageHandler and deliberately not it. Percentage_Income_Modifier's engine
        // test is x <= -1.0 && x != -1.0, i.e. x < -1.0, so -1.0 passes; the eight
        // *_Bonus_Percentage tags reject it. The messages differ by two words, so only the
        // decompiled comparison separates them.
        // 131 -> 132: BooleanGatedRequirementHandler added, fed by six rules on a shared base - the
        // engine's "If you set A to true you must also set B" family. Five pair a System_Spy_Ability
        // detail flag with the summary flag it reads from; the sixth gates a DURATION rather than a
        // flag (Can_Halt_Credit_Production needs Duration_Of_Credit_Halt > 0). Element-scoped,
        // because the rule has to fire when the required tag is absent and so cannot use the pair's
        // presence to scope itself the way TagComparisonRuleBase does.
        // 132 -> 133: AllowedValuesHandler added, and the allowedValues check MOVED out of
        // DynamicEnumValueHandler into it. The restriction lives on the tag, so it has to apply
        // whatever the tag's value type: Causes_Despawn is a Boolean that GalacticSabotageAbility
        // demands be Yes, and an enum-only check did nothing there. Booleans compare by MEANING,
        // since Yes/True/1 are interchangeable to the engine.
        // 133 -> 134: ProjectileCategoryListHandler added - Projectile_Types_Targeted on
        // Laser_Defense_Ability was the one tag with value type 81 and nothing validated it. The
        // tag also had no enum wired, so it is now referenceKind: enum + ProjectileCategory. A
        // misspelt category does not fail the load, it never matches - the point defence quietly
        // stops intercepting that projectile.
        // 134 -> 135: EitherOrRequirementHandler added, fed by three rules on a shared base - the
        // engine's "you should set either A or B to Yes, otherwise this ability won't do anything"
        // family. Its own id rather than BooleanGatedRequirement's: that one reports a value the
        // engine is about to OVERWRITE, this one an ability the engine leaves inert, and a modder
        // silencing "this ability deliberately covers neither case" must not lose the other.
        // Reported once against the object, because neither flag is wrong alone - a No is the
        // ordinary value for whichever half an ability does not cover.
        // The third rule was not in the harvested list: the harvest keyed on the "Error: (%s) "
        // prefix and Neutralize_Hero_Ability labels its copy "Warning" while stating the same
        // consequence, with the sentence split across two constants by an embedded newline.
        // 135 -> 136: AutomaticDespawnHandler added - an automatic activation style with
        // Causes_Despawn on, which the engine's load-time validation reports and then turns off
        // itself. Scoped by the two TAGS rather than by an element: the rule is stated on the base
        // class every ability type calls first, so naming elements would mean listing all of them
        // and missing whichever one a mod reaches for. Which six styles are automatic is measured
        // from that function's switch, not inferred from the names - and the switch is also where
        // Global_Automatic turned up, a style our enum did not carry.
        // No collision with the three classes that DEMAND Causes_Despawn=Yes: each of those accepts
        // only Ground_Activated, which is not an automatic style.
        // 136 -> 137: AtLeastOneSecondHandler added - Leech_Shields_Ability tests Duration < 1.0
        // and then assigns 1.0, so the bound is inclusive and the repair value is the bound itself.
        // Its own id and handler rather than a shared minimum: Duration_In_Secs appears on three
        // ability types and only this one's validator mentions it, so the rule opts in per owner.
        // 137 -> 139: the income-stream pair. OwnerIncomeShareHandler reports a split share outside
        // [0,1) - a CONDITIONAL range, checked by the engine only while Split_Favors_Owner and
        // Split_Income_With_Allies are both on, which is why it is a rule and not a validationId on
        // the tag. IncomeSplitConflictHandler covers the two flag combinations the engine clears,
        // under one id because they are one concern: that flag set where it cannot mean anything.
        // Two things here are measured against the code rather than the messages. Zero passes the
        // share check despite the message saying "greater than zero", and the conflict rule needs
        // the allies split ON - the ignored-flag branch runs first and has already cleared
        // Split_Favors_Owner when it is off, so the engine never reaches the second complaint.
        // 139 -> 140: RespawnTimeListHandler added - the per-tech-level respawn table, as
        // the engine's respawn-list check checks it for both the Slicer and the Black Market: exactly five
        // entries, none negative, zeros all-or-nothing. One handler and one id for all three,
        // because the engine gates them together and returns at the first failure, after which the
        // caller CLEARS both lists - so any of them costs the same thing and suppressing one while
        // the table stays unusable would help nobody. No quick fix: the engine's repair is that
        // deletion, which is not something to put one keystroke away.
        // 140 -> 141: HardpointUnhittableHandler added - a destroyable hardpoint nothing can hit,
        // either because it names no Collision_Mesh or because another destroyable hardpoint on the
        // same object already claims that mesh and wins the first-match lookup. Both shapes come
        // from the damage-routing pass rather than from an engine message: the game says nothing,
        // and the hardpoint still shows in the UI and still takes its share of the object's health.
        // Its own id for that reason - someone who disagrees with our routing model should not have
        // to silence the rules the engine itself states.
        // 141 -> 142: EngineTextLimitHandler added, and it is the only rule here whose consequence
        // is a game that will not start. the engine's tag-value mapper strcpy's a tag's value
        // into strtok_string_buffer[8192] with no length check - the size test beside it is an
        // assert, so it exists in the build Petroglyph tested with and not in the one anyone plays.
        // Produced in the fact producer rather than by a value handler because it is a property of
        // the TEXT, true of every tag whatever the schema says it holds.
        // Reached through long list values - a station's HardPoints, a campaign's trade routes or
        // planets - once names get descriptive. Vanilla's longest HardPoints is 869 characters and
        // its longest value of any kind 2,535, so the headroom is real but spendable.
        // 142 -> 143: CaseSensitiveTagHandler added - a tag spelled in a casing its own parser will
        // not accept. Rare by design: the engine's tag mapper uppercases every key it handles, so casing is
        // free for all but the tags with a hand-rolled parser. The plot loader is one,
        // comparing with std::operator==, and the result of its Active_Plot test becomes the
        // is_active argument to Load_Single_Plot - so <active_plot> loads SUSPENDED and the campaign
        // never starts, with nothing said at runtime.
        // Severity follows the consequence, not the rule: that case is an Error, while a mis-cased
        // Suspended_Plot reaches the same outcome it would have anyway and is a Warning.
        // Checked against the authored text rather than the node, because HAP lower-cases names and
        // the casing is gone everywhere else in the walk.
        // 143 -> 144: SystemSpyDurationHandler added - Duration_In_Secs on a System_Spy_Ability,
        // whose legal range flips with Activation_Style. the engine's load-time validation
        // demands the OPPOSITE sign in each arm: Galactic_Automatic complains when
        // 0.0 <= duration and writes -1.0, Ground_Activated complains when duration <= 0.0 and
        // writes 30.0. Zero is refused by both.
        // Its own handler rather than a range on the tag, because no range could say it - the same
        // value is correct under one style and overwritten under the other.
        // The branch's third arm, an unsupported style, is NOT reported here: allowedValues on that
        // owner's Activation_Style reports it where it is written, and picking a bound for a style
        // the class refuses would invent one.
        // 144 -> 145: RequiredFirstEntryHandler added - the first entry of Damage_Types must be
        // Damage_Default and of Armor_Types must be Armor_Default, because index 0 is the fallback
        // the engine returns when a lookup misses. Prepending a type silently repoints every
        // default; appending is safe.
        // The first rule taken from the ASSERT seam rather than from an engine message - these two
        // have no message at all, so neither message harvest
        // could ever have found them, and no shipped build reports them.
        // Additive, not replace: the tag's own NameReferenceList handling still has to run.
        // Keyed on (owner, tag) in code beside the handler rather than carried in the schema - the
        // required name is an engine fact with an address behind it, not something a schema author
        // could author correctly. Same reasoning as EngineValueRepairs.
        // 145 -> 146: GrenadeProjectileHandler added - a Grenade_Attack_Ability's Grenade_Type and a
        // Remote_Bomb_Ability's Bomb_Type must name a projectile whose Projectile_Category is
        // GRENADE. From the assert seam, so there is no engine message: the grenade ability and the
        // remote bomb ability both test the same way, and the BRANCH settles it - the assert fires
        // when the test returns false, so the text states the failure and the rule is its opposite.
        // The test itself is one comparison, the projectile's category against GRENADE.
        // Reads the EFFECTIVE object, not the node: four of the ten shipped declarations name a
        // projectile that inherits its category through Variant_Of_Existing_Type, and a node-level
        // check would report every one of them.
        // Keyed on (owner, tag) because Bomb_Type is declared on three ability types and only
        // RemoteBombAbility asserts this - attribution follows the xref, never the schema.
        // 146 -> 147: FireConeDegreesHandler added - a weapon hardpoint's Fire_Cone_Width and
        // Fire_Cone_Height, opted into per tag on HardPoint. Its own handler rather than the
        // existing angle-degrees-full-turn because the two differ at the floor: that rule admits
        // zero and this one cannot. the weapon-aim test asserts both angles are
        // > 0.0f above the branch, and the non-turret branch then
        // tests cone / 2.0 against the bearing, so a cone of zero points at nothing.
        // The ceiling is INFERRED, not stated: the halved cone is compared against a deviation that
        // cannot exceed 180 degrees, so 360 already passes everywhere and more is inert. That
        // asymmetry is why NumericRangeHandlerBase now carries a consequence per bound - saying
        // "the engine rejects this" about the upper end would state an inference as a fact.
        // Measured: 866 cone values across eaw/ and foc/, none <= 0, two > 360 - HP_MC30_LASER_00
        // at 364.0 and HP_Gargantuan_Small_Turret_Front_Left at 450.0 beside three siblings at 45.0.
        // 147 -> 148: FiresForwardHandler added, fed by FiresForwardRule. Fires_Forward has one
        // reader, the projectile-facing calculation, so on an object without the WEAPON
        // behaviour it does nothing (zero shipped objects), and with WEAPON it skips
        // the cone-of-fire test, so the turret-extent tags stop limiting the shot (Y-Wing_Bombing_Run,
        // once per game, on purpose). Two ids, both hints. The rule only notices the flag; the handler
        // judges the EFFECTIVE object, because behaviours and extents are routinely inherited.
        // 148 -> 149: AttackDistanceBeyondHardpointRangeHandler added, fed by AttackDistanceRule (#101).
        // Movement closes to Targeting_Max_Attack_Distance plus the target's size, while a hardpoint
        // refuses shots beyond its own Fire_Range_Distance plus the target's soft radius, so an attack
        // distance above the longest weapon-hardpoint range can park the unit out of reach. Units with
        // the WEAPON behaviour are out of scope: there the attack distance IS the shot's flight distance.
        // Measured: equal on 22 eaw and 43 foc units, above on 3 and 4 (Tantive_IV 2000 against 800).
        // 149 -> 150: HullFiringArcHandler added, fed by HullFiringArcRule (A5). On a WEAPON unit without
        // the TURRET behaviour the Turret_*_Extent_Degrees tags are the hull's firing arc - the only
        // readers are the cone-of-fire test and the TURRET behaviour. A HINT: the plan expected three vanilla
        // objects, the corpus has 86 foc and 41 eaw, fighters and speeders doing it on purpose.
        // 150 -> 151: SpecialWeaponIndexHandler added (#98). Every reader of a faction's standalone
        // special weapon tests Get_Special_Weapon_Index() >= 0, and Add_Special_Weapon asserts it is below
        // the special-weapon slot count (3); outside 0 to 2 the weapon is never registered. The index defaults
        // to -1. None of the readers checks the description's "faction must be able to build" claim.
        // 151 -> 152: DeathAnimationClipHandler added, fed by DeathAnimationClipRule (#104, the model half).
        // Init plays Specific_Death_Anim_Type at its index; the model call returns false
        // past the last take, and with Remove_Upon_Death set Init then destroys the object at once. Vanilla:
        // 2 eaw, 10 foc, none with Remove_Upon_Death.
        // 152 -> 153: StoryParamValueNotesHandler added with schema 2.0.0. Notes moved onto the enum
        // VALUE a parameter names, and nothing surfaced those: only a hardcoded-set value could say
        // anything about itself, so an enum member the engine ignores had nowhere to say so.
        // NOT_EQUAL_TO on StoryFlagCompareMethod is the first of them.
        // 153 -> 154: UnregisteredXmlFileHandler. A file is read because a registry lists it, because
        // the engine opens it by a name compiled in, or because it sits in a directory the engine
        // walks; one that is none of those is never opened, and nothing in the file says so.
        // 154 -> 156: TupleSlotEnumHandler and TupleSlotModelHandler (schema 2.2.0 slots). They
        // check one typed item of a slotted tuple each, on a fact of their own - every slotted tag
        // uses mode: replace, which discards the default value handlers. The model one is now
        // TupleSlotAssetHandler and checks every asset kind.
        // 156 -> 155: ListMapHandler replaces PerFactionObjectListHandler and
        // PresenceInducedAnimationsHandler (schema 2.3.0). Both tags are one engine type, a key then
        // its items, and one handler reads every occurrence of either the way the engine does.
        // 155 -> 156: NameCrcCollisionHandler. The engine files game objects by a CRC-32 of the name
        // and keeps the first it loads, so of two names sharing a hash one can never be found.
        // 156 -> 155: ContextNamePairHandler removed. Its "exactly one pair" rule was wrong: the
        // engine reads any number of pairs from a music list, so those tags use context-name-list.
        // 155 -> 157: HardpointModeRowWithoutAbilityHandler and HardpointNeverFiresHandler (#140). A
        // hardpoint's unit-mode rows apply only for the owner's first two abilities.
        // 157 -> 158: LuaScriptReferenceHandler (#133). A game object's Lua_Script is checked against
        // the file the game's Lua search path would load.
        // 158 -> 159: XmlEmptyRepeatedTagHandler (#290). An empty repeat of a tag sets nothing in the
        // game, so the earlier or inherited value stays - and the author is told.
        // 159 -> 162: HardcodedSetValueHandler, DamageTypesIncompleteHandler and
        // DamageTypeOutOfOrderHandler (#307). The two rules the publisher used to run by hand, building
        // their diagnostics itself, are facts with handlers like every other rule.
        // 162 -> 161: CrossTypeShadowHandler retired. Every type is an id space of its own and every
        // lookup names the type it means, so a name shared across types is nothing to warn about.
        // 161 -> 160: CrossLayerShadowHandler retired. The game has no layers: a definition wins or
        // loses by load order and its registry's rule, which DuplicateDefinitionHandler reports.
        // 160 -> 163: CloakHidesNothingHandler, CloakShowsNoShellHandler and
        // ForceCloakKeepsAttachedModelHandler (#449). A cloak decides its parts by name, and a Force
        // cloak leaves attached models drawn.
        // 163 -> 164: CloakKeepsPartsHandler (#449). The parts a cloak neither hides nor shows.
        // 164 -> 165: IonEffectsNeverHiddenHandler. The ion stun effects a type without the
        // ION_STUN_EFFECT behaviour draws from the start.
        // 165 -> 164: HardcodedSetValueHandler retired (#503). The hardcoded sets are schema-fixed
        // enums, and DynamicEnumValueHandler checks every tag naming enum members token by token.
        // 164 -> 165: AnimationOverrideHandler, fed by AnimationOverrideRule (#464). The game finds an
        // override's clips by its base name in the folder of the object's own model and never loads its .alo.
        // 165 -> 165: DamageTypesIncompleteHandler and DamageTypeOutOfOrderHandler retired for
        // BuiltInDamageTypeMissingHandler and DamageListOverflowHandler (#464). The game finds a built-in
        // damage type's row by its exact name among the first 128 entries, never by position.
        // 165 -> 165: RequiredFirstEntryHandler retired for DefaultArmorTypeMissingHandler (#464). No lookup
        // falls back to entry 0: the default names are found by name, so what matters is that the lists
        // hold them, not where.
        const int expectedHandlerCount = 165;

        Assert.Equal(expectedHandlerCount, RegisteredHandlerTypes().Count);
    }

    /// <summary>
    ///     The publisher runs the producers in registration order, and that order is the order the
    ///     diagnostics come out in - so it is pinned here, as the publisher's own phases had it before
    ///     the producers became one collection (#307): the document's facts, the index's, the variant
    ///     chain's, the layers', the hardpoints', the damage stages', the cloaks', the story's, then the damage
    ///     lists, whose rule used to run after dispatch. The hardcoded-set rule beside it became a handler of
    ///     the document's own facts (#503).
    /// </summary>
    [Fact]
    public void FactProducers_AreRegisteredInThePublishersOrder()
    {
        var services = new ServiceCollection();
        services.AddXmlLanguageServices();

        var producers = services
            .Where(d => d.ServiceType == typeof(IXmlFactProducer))
            .Select(d => d.ImplementationType)
            .ToList();

        Assert.Equal(
        [
            typeof(XmlDocumentFactProducer), typeof(XmlIndexFactProducer), typeof(XmlVariantFactProducer),
            typeof(XmlHardpointFactProducer), typeof(XmlDamageStageFactProducer), typeof(XmlCloakFactProducer),
            typeof(XmlIonStunEffectFactProducer), typeof(StoryFactProducer), typeof(DamageListFactProducer)
        ], producers);
    }

    /// <summary>
    ///     The cross-object seam has to survive DI, not just compile.
    /// </summary>
    /// <remarks>
    ///     <c>IVariantTagSource</c> is a REQUIRED constructor parameter, and this test is why it
    ///     became one. As an optional it was the single dependency shape a container is free to
    ///     skip, and skipping it is silent: the publisher still builds, still publishes, and every
    ///     cross-object rule returns nothing forever - invisible to the handler tests, which pass
    ///     the dependency in by hand. So it is asserted against a container built exactly the way
    ///     the server builds one.
    /// </remarks>
    [Fact]
    public void The_publisher_gets_an_object_source_from_the_real_container()
    {
        var services = new ServiceCollection();
        services.AddXmlLanguageServices();

        var registered = services.Any(d => d.ServiceType == typeof(IVariantTagSource));
        Assert.True(registered, "IVariantTagSource must be registered for cross-object rules to run.");

        // The publisher itself is resolved from the server's container in the Server tests
        // (ServiceGraphResolutionTest); this guards the two halves that live in this project: the
        // service is registered, and the one constructor asks for it without a default, so the
        // container cannot skip it.
        var ctor = Assert.Single(typeof(XmlDiagnosticsPublisher).GetConstructors());
        var parameter = Assert.Single(ctor.GetParameters(), p => p.ParameterType == typeof(IVariantTagSource));
        Assert.False(parameter.HasDefaultValue);
    }

    [Fact]
    public void Each_handler_is_registered_exactly_once()
    {
        var duplicates = RegisteredHandlerTypes()
            .GroupBy(t => t)
            .Where(g => g.Count() > 1)
            .Select(g => g.Key.Name)
            .ToList();

        Assert.True(duplicates.Count == 0,
            "Handlers registered more than once: " + string.Join(", ", duplicates));
    }
}