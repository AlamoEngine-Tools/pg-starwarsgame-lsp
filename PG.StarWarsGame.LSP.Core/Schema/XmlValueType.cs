// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using JetBrains.Annotations;

namespace PG.StarWarsGame.LSP.Core.Schema;

/// <summary>Mirrors Petroglyph's internal XML value-type map.</summary>
[PublicAPI]
public enum XmlValueType
{
    Boolean = 0,

    /// <summary>Small integer audio parameter (Priority, Pitch, Pan values); valid range roughly 0-140.</summary>
    AudioParamInt = 2,

    /// <summary>Small integer audio parameter (play count, max concurrent instances; -1 = unlimited).</summary>
    SfxCount = 3,

    /// <summary>Integer percentage 0-100 used for audio volume and probability fields.</summary>
    SfxPercentage = 4,

    /// <summary>Non-negative integer (tech levels, font sizes, frame counts).</summary>
    UInt = 5,

    /// <summary>General signed integer (credits, priorities, frame numbers).</summary>
    Int = 6,
    Float = 8,

    /// <summary>Floating-point value constrained to [0.0, 1.0] (fractions, multipliers, probabilities).</summary>
    NormalizedFloat = 9,

    /// <summary>
    ///     A number the game reads as a double, unclamped: the hardware figures (CPU MHz, texture memory MB,
    ///     fill and vertex rates).
    /// </summary>
    Double = 10,

    /// <summary>A double the game clamps to [0.0, 1.0] with a warning; the double form of <see cref="NormalizedFloat" />.</summary>
    [Obsolete("No tag in EaW or FoC has this type.")]
    NormalizedDouble = 11,

    /// <summary>Hex-encoded DirectX shader version string (e.g. "0x0200" = SM 2.0).</summary>
    ShaderVersionHex = 12,

    /// <summary>Hex-encoded GPU vendor ID string (e.g. "0x10DE" = NVIDIA).</summary>
    VendorIdHex = 13,
    DynamicEnumValue = 14,
    FloatVector2 = 15,
    FloatVector3 = 16,
    FloatVector4 = 17,
    IntList = 18,
    FloatList = 19,

    /// <summary>Space-separated list of 3D float vectors (e.g., Squadron_Offsets, Bombardment_Lighting_Color_List).</summary>
    FloatVector3List = 20,

    /// <summary>UV texture channel index (expected range 0-3).</summary>
    UvSlotIndex = 21,

    // Canonical spelling of the schema's type code; this enum is never renamed (CLAUDE.md).
    // ReSharper disable once InconsistentNaming
    RGBA = 22,

    /// <summary>
    ///     Any string value - filenames, text IDs, and named-object references. Use referenceType in YAML to distinguish
    ///     actual object refs.
    /// </summary>
    NameReference = 23,

    /// <summary>A list of strings, separated by spaces, commas, tabs or line breaks.</summary>
    [Obsolete("No tag in EaW or FoC has this type.")]
    StringList = 24,

    /// <summary>
    ///     A list of integers, read like <see cref="IntList" /> into another container; an item that is no
    ///     number reads as 0.
    /// </summary>
    [Obsolete("No tag in EaW or FoC has this type.")]
    IntVector = 25,

    /// <summary>
    ///     A list of hex numbers (<c>DeviceIDListHEX</c>); an item that is not hex reads as 0. The list form
    ///     of <see cref="ShaderVersionHex" /> and <see cref="VendorIdHex" />.
    /// </summary>
    HexUIntList = 26,

    /// <summary>A space-separated list of named-object references. referenceType in YAML identifies the referenced pool.</summary>
    NameReferenceList = 27,

    /// <summary>Named position label string (e.g., "In_Base", "Out_Base", "Orbital").</summary>
    PositionLabel = 28,

    /// <summary>A strongly-typed single object reference; the engine knows exactly which pool to query.</summary>
    TypeReference = 29,

    /// <summary>A list of game-object names (space-separated). Typically unit/type names within one pool.</summary>
    GameObjectTypeReferenceList = 30,

    /// <summary>A reference to an SFXEvent by name.</summary>
    // Canonical spelling of the schema's type code; this enum is never renamed (CLAUDE.md).
    // ReSharper disable once InconsistentNaming
    SFXEventReference = 31,

    /// <summary>A reference to a SpeechEvent by name.</summary>
    SpeechEventReference = 32,

    /// <summary>A reference to a MusicEvent by name.</summary>
    MusicEventReference = 33,

    /// <summary>Conditional SFX event override pair (unit type name + SFXEvent name).</summary>
    ConditionalSfxEvent = 34,

    /// <summary>
    ///     Weather, a number and an SFX event: one looped sound per value (<c>Weather_SFXEvent_Loop</c>). A
    ///     value with fewer than three items adds nothing; items past the third are ignored.
    /// </summary>
    WeatherSfxEventLoop = 35,

    /// <summary>
    ///     Weather, a number, an SFX event and two more numbers: one sound played at intervals per value
    ///     (<c>Weather_SFXEvent_Intermittent</c>). Fewer than five items add nothing.
    /// </summary>
    WeatherSfxEventIntermittent = 36,

    /// <summary>
    ///     Weather and an SFX event, one event per weather (<c>SFXEvent_Weather_Begin</c>,
    ///     <c>SFXEvent_Weather_End</c>). The weather is <c>CLEAR</c>, <c>RAIN</c>, <c>SNOW</c>,
    ///     <c>SANDSTORM</c>, or <c>ASH</c>, matched in that letter case; any other, or no event, stores
    ///     nothing.
    /// </summary>
    SfxEventPerWeatherMap = 37,

    /// <summary>
    ///     A name, an SFX event and two numbers: one ambient sound played at intervals per value
    ///     (<c>Ambient_SFXEvent_Intermittent</c>). Fewer than four items add nothing.
    /// </summary>
    AmbientSfxEventIntermittent = 38,

    /// <summary>A reference to an SFXEvent used for HUD feedback (special-weapon state changes, etc.).</summary>
    SfxEventHudReference = 39,

    /// <summary>Conditional SpeechEvent intro trigger with Or/And logic (unit type conditions + SpeechEvent name).</summary>
    ConditionalSpeechEvent = 40,

    /// <summary>
    ///     Per-faction music event map. Used by <c>Faction</c>'s four
    ///     <c>Music_Event_Tactical_/Strategic_Win_/Lose_Vs_Faction</c> tags, across 8 shipped files.
    /// </summary>
    MusicEventPerFactionMap = 41,

    /// <summary>A space-separated list of type references.</summary>
    TypeReferenceList = 42,

    /// <summary>Per-faction scalar value (e.g. starting credits per faction).</summary>
    PerFactionValue = 43,

    /// <summary>A code the game has no reader for: a tag of this type is an unprocessed entry.</summary>
    [Obsolete("No tag in EaW or FoC has this type.")]
    Type44 = 44,

    /// <summary>Per-faction planet reference pair ("FactionName, PlanetName").</summary>
    PerFactionPlanet = 45,

    /// <summary>
    ///     A quadratic curve: up to three coefficients, two points (a straight line) or three points; equal x
    ///     values leave it at y = x.
    /// </summary>
    [Obsolete("No tag in EaW or FoC has this type.")]
    QuadraticCurve = 46,
    FloatTupleList = 47,
    IntFloatTupleList = 48,

    /// <summary>Pairs of numbers, a leftover odd item dropped; what the game builds from them is not known.</summary>
    [Obsolete("No tag in EaW or FoC has this type.")]
    FloatPairList = 49,

    /// <summary>Ship class enum value (ShipClass, not the generic DynamicEnumValue).</summary>
    ShipClassType = 50,

    /// <summary>A value the game accepts and drops without a message.</summary>
    [Obsolete("No tag in EaW or FoC has this type.")]
    Ignored = 51,

    /// <summary>
    ///     The engine's generic repeating tuple - <c>Land_Terrain_Model_Mapping</c> (terrain, model)
    ///     and the faction music lists (context, music event). What each item is comes from the
    ///     tag's <see cref="XmlTagDefinition.Slots" />, never from this type.
    /// </summary>
    TupleList = 52,

    /// <summary>
    ///     The engine's generic key-to-list value: comma-separated, each KEY followed by the items it
    ///     maps to, any number of keys in one value - <c>Empire, A, B, Rebel, C</c>. What the key and
    ///     the items are comes from the tag's two <see cref="XmlTagDefinition.Slots" />, never from
    ///     this type.
    /// </summary>
    /// <remarks>
    ///     The engine tries every item as a key first and only then as an item of the current key, so
    ///     a key is told apart by WHAT it is, not by where it sits. Read it through
    ///     <see cref="TupleItems" /> with a <see cref="ListMapKeys" /> test.
    /// </remarks>
    ListMap = 53,

    /// <summary>
    ///     List of ship-name text files. Used by <c>GameConstants</c>'s <c>ShipNameTextFiles</c> in
    ///     both shipped games; the 2023 patch added a <c>Get_Name()</c> Lua accessor that reads it.
    /// </summary>
    ShipNameTextFileList = 54,

    /// <summary>Campaign force deployment tuple (faction name, planet name, unit type name).</summary>
    ForceDeploymentList = 55,

    /// <summary>
    ///     Ability sub-object list (engine internal: AbilitySubObjectList). Contains heterogeneous named child elements
    ///     whose tag name is the ability class (snake_case -> PascalCase schema type, e.g. Lucky_Shot_Attack_Ability ->
    ///     LuckyShotAttackAbility). Each child's Name attribute is indexed as a GameSymbol.
    /// </summary>
    AbilityDefinitionSubObjectList = 56,

    /// <summary>
    ///     Unit abilities data sub-object list (engine internal: UnitAbilitiesDataSubObjectList). Contains anonymous
    ///     Unit_Ability elements that activate named abilities at runtime. GUI_Activated_Ability_Name cross-references
    ///     a named ability from the AbilityDefinitionSubObjectList Abilities list.
    /// </summary>
    GuiActivatedAbilityDefinitionSubObjectList = 57,

    /// <summary>
    ///     Sub-object list of action definitions - the third of the engine's three
    ///     <c>SubObjectList="Yes"</c> containers, beside types 56 and 57. Used by
    ///     <c>HeroClashType</c>'s <c>Clash_Actions</c>, which nests <c>Attack_Action</c> elements,
    ///     in both shipped <c>Heroclash.xml</c> files.
    /// </summary>
    ActionDefinitionSubObjectList = 58,

    /// <summary>Death clone specification (condition + type pair).</summary>
    DeathCloneSpec = 59,

    /// <summary>Per-faction integer map (e.g. maximum political control by faction).</summary>
    PerFactionIntMap = 60,

    /// <summary>Inaccuracy distance map (category, float pairs).</summary>
    InaccuracyMap = 61,
    DamageToArmorMod = 62,

    /// <summary>Audio 3D provider name string (quoted DirectSound3D provider name, e.g., "EAX").</summary>
    // Canonical spelling of the schema's type code; this enum is never renamed (CLAUDE.md).
    // ReSharper disable once InconsistentNaming
    Audio3dProviderName = 63,
    LocalisationToTextureMap = 64,
    HardPointTypeToTextureMap = 65,

    /// <summary>
    ///     Comma-separated (HardPointType, SFXEvent name) tuple. Maps a hard-point slot to an SFXEvent; multiple entries
    ///     per tag. Empty SFXEvent name is valid (slot declared, no sound).
    /// </summary>
    HardPointSfxMap = 66,

    /// <summary>Faction name reference (single faction identifier string).</summary>
    FactionReference = 67,

    /// <summary>
    ///     Comma-separated (category name, float weight) pairs - the float counterpart of
    ///     <see cref="CategoryToIntegerMap" />. Used by <c>TargetingPrioritySet</c>'s
    ///     <c>Attack_Priorities</c> across six shipped files, e.g.
    ///     <c>LandHero, 0.5, Infantry, 1.0, Turret, 2.0</c>, where the float is the priority.
    /// </summary>
    CategoryToFloatMap = 68,

    /// <summary>
    ///     A comma-separated list of enum values, with the value set supplied per tag by
    ///     <c>enumName</c> in YAML rather than fixed by the type.
    /// </summary>
    /// <remarks>
    ///     Named for victory conditions when that was its only known use, but the engine applies it
    ///     more widely: <c>Campaign</c>'s <c>Good_/Evil_/Human_/AI_Victory_Conditions</c> take
    ///     <c>GalacticVictoryCondition</c>, while <c>TargetingPrioritySet</c>'s
    ///     <c>Hard_Point_Priorities</c> and <c>Hard_Point_Exclusions</c> carry the same type over a
    ///     different vocabulary. The handler was already generic; only the name was not.
    /// </remarks>
    EnumValueList = 69,

    /// <summary>
    ///     Comma-separated (unit type name, int count) tuple per tech level. Count of -1 means unlimited/default stack
    ///     size. Multiple entries per tag define multi-unit spawn sets.
    /// </summary>
    UnitSpawnTable = 70,

    /// <summary>
    ///     Comma-separated (unit type name, float probability) tuple. Used for destruction survivor and map-load spawn
    ///     tables.
    /// </summary>
    UnitSpawnProbabilityTable = 71,

    /// <summary>
    ///     Comma-separated (category name, int value) pairs - the integer counterpart of
    ///     <see cref="CategoryToFloatMap" />. Used by <c>GameConstants</c>'s
    ///     <c>Default_Bounty_By_Category_SP</c> and <c>_MP</c>.
    /// </summary>
    CategoryToIntegerMap = 72,

    /// <summary>
    ///     Ability behaviour type identifier (engine internal: AbilityType C++ enum). Names the engine behaviour
    ///     associated with a SpecialAbilityData entry (e.g. HUNT, FORCE_CLOAK, DEFEND).
    ///     Values overlap with BehaviorModule names but are a separate enum - do not conflate them.
    /// </summary>
    /// <remarks>No YAML tag uses <c>type: AbilityType</c>: an ability type is a NameReference to the enum <c>AbilityType</c>.</remarks>
    [Obsolete("No YAML tag maps to this value type - an ability type is a NameReference to the enum AbilityType.")]
    AbilityType = 73,

    /// <summary>Projectile category enum name (e.g. a named combat category used for targeting logic).</summary>
    ProjectileCategory = 74,

    /// <summary>Cable-attack render mode enum name.</summary>
    CableRenderMode = 75,

    /// <summary>
    ///     Comma-separated (ability name, SFXEvent name) tuple for GUI ability toggle feedback. Empty SFXEvent name is
    ///     valid (ability declared, no toggle sound).
    /// </summary>
    AbilitySfxMap = 76,

    /// <summary>
    ///     Comma-separated tuple of (AbilityMultiplierType C++ enum name, float multiplier). Applied per
    ///     SpecialAbilityData Mod_Multiplier entry; multiple entries allowed per ability.
    /// </summary>
    AbilityModMultiplier = 77,

    /// <summary>
    ///     Comma-separated tuple of (AbilityFlagType C++ enum name, bool). Sets a named boolean modifier flag on the
    ///     ability.
    /// </summary>
    AbilityModFlag = 78,

    /// <summary>BinkMovie frame-event tuple (frame number + event name or script action).</summary>
    MovieFrameTrigger = 79,

    /// <summary>CommandBarComponent boolean/numeric GUI property (property name + value pair).</summary>
    CommandBarProperty = 80,

    /// <summary>
    ///     Comma-separated list of projectile categories. Used by <c>LaserDefenseAbility</c>'s
    ///     <c>Projectile_Types_Targeted</c> - the Juggernaut and the Crusader Gunship both shoot
    ///     down <c>MISSILE, ROCKET, MPTL_ROCKET</c>.
    /// </summary>
    ProjectileCategoryList = 81,

    /// <summary>
    ///     A single combat-modifier identifier, from the engine's <c>COMBAT_MOD_*</c> set. Used by
    ///     <c>GameObjectType</c>'s <c>Projectile_Combat_Mod</c>, e.g. <c>COMBAT_MOD_SPEED</c>,
    ///     paired with <c>Projectile_Combat_Mod_Duration</c>. The names are the enum <c>CombatModType</c>,
    ///     and only the first token of the value is read - see <see cref="EnumTokens" />.
    /// </summary>
    CombatModType = 82
}