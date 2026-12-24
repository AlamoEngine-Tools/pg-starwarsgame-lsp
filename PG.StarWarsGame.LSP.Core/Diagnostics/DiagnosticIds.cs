// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Reflection;

namespace PG.StarWarsGame.LSP.Core.Diagnostics;

/// <summary>
///     The single registry of diagnostic ids. Every diagnostic the server publishes names one of
///     these; nothing constructs a <see cref="DiagnosticId" /> inline.
///     <para>
///         Ids are a published contract - users write them into suppression comments and commit
///         them. Append within a group and never renumber or reuse: a retired diagnostic's number
///         stays retired, because someone's file still names it. <c>DiagnosticIdCatalogueTest</c>
///         enforces uniqueness and format; it cannot enforce stability, so that part is on us.
///     </para>
/// </summary>
public static class DiagnosticIds
{
    /// <summary>The level <paramref name="id" />'s declaration names, if it has one.</summary>
    public static DiagnosticLevel? DefaultLevelOf(DiagnosticId id)
    {
        return DeclaredLevels.ById.TryGetValue(id, out var level) ? level : null;
    }

    /// <summary>Whether <paramref name="id" /> is a retired rule's: declared, and raised nowhere.</summary>
    public static bool IsRetired(DiagnosticId id)
    {
        return DeclaredLevels.Retired.Contains(id);
    }

    // A nested holder so the reflection runs once, after every id above it is initialised.
    private static class DeclaredLevels
    {
        internal static readonly IReadOnlySet<DiagnosticId> Retired =
            typeof(DiagnosticIds)
                .GetFields(BindingFlags.Public | BindingFlags.Static)
                .Where(f => f.FieldType == typeof(DiagnosticId))
                .Where(f => f.GetCustomAttribute<ObsoleteAttribute>() is not null)
                .Select(f => (DiagnosticId)f.GetValue(null)!)
                .ToHashSet();

        internal static readonly IReadOnlyDictionary<DiagnosticId, DiagnosticLevel> ById =
            typeof(DiagnosticIds)
                .GetFields(BindingFlags.Public | BindingFlags.Static)
                .Where(f => f.FieldType == typeof(DiagnosticId))
                .Select(f => (Id: (DiagnosticId)f.GetValue(null)!,
                    Declared: f.GetCustomAttribute<DefaultLevelAttribute>()))
                .Where(e => e.Declared is not null)
                .ToDictionary(e => e.Id, e => e.Declared!.Level);
    }

    // ── References ──
    /// <summary>
    ///     No longer raised: it was the fallback of the ability sub-object list check, whose every
    ///     finding carries its own ID. Kept so that a suppression naming it stays inert.
    /// </summary>
    [Obsolete("No longer emitted. Never reuse the number.")]
    public static readonly DiagnosticId AbilityDefinitionSubObjectList = new(DiagnosticGroup.References, 1);

    /// <summary>
    ///     An ability sound entry that is not an ability type and an SFX event separated by a comma, or
    ///     whose SFX event does not exist.
    /// </summary>
    /// <remarks>
    ///     Checked in the faction's ability toggle sounds, such as
    ///     <c>SFXEvent_GUI_Toggle_Non_Hero_Ability_On</c>. Each value pairs one ability type with an SFX
    ///     event: <c>AbilityName, SFXEventName</c>. The SFX event may be empty, but the ability type may not.
    ///     An ability type that is no member of <c>AbilityType</c> reports <c>aetswg-002-0010</c> instead.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId AbilitySfxMap = new(DiagnosticGroup.References, 2);

    /// <summary>A conditional SFX event that is not a unit type and an SFX event separated by a comma.</summary>
    /// <remarks>
    ///     Checked in tags such as <c>SFXEvent_Attack_Override</c> and <c>SFXEvent_Unit_Type_Spotted</c>,
    ///     whose value is <c>UnitType, SFXEventName</c> with neither side empty. Only the shape of the
    ///     value is checked here.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId ConditionalSfxEvent = new(DiagnosticGroup.References, 3);

    /// <summary>A conditional speech event with fewer than two comma-separated items, or with an empty item.</summary>
    /// <remarks>
    ///     Checked in the tactical intro speech tags, such as
    ///     <c>SpeechEvent_Tactical_Intro_Land_Attacker_Conditional_And</c>. The value holds at least a condition
    ///     and a speech event, <c>UnitTypeCondition, SpeechEventName</c>. Only the shape of the value is checked
    ///     here.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId ConditionalSpeechEvent = new(DiagnosticGroup.References, 4);

    /// <summary>A list of groups whose item count is not a whole, non-zero number of groups.</summary>
    /// <remarks>
    ///     Checked in <c>Land_Terrain_Model_Mapping</c>, <c>Music_Event_List_Ambient</c>, and
    ///     <c>Music_Event_List_Battle</c>, which hold any number of groups in one value. The game reads the value
    ///     group by group until the items run out, and the finding names the group the tag expects. What each item
    ///     is, such as a terrain, a model, or a music event, is checked item by item by the rules for those values.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId ContextNameList = new(DiagnosticGroup.References, 5);

    /// <summary>
    ///     No longer raised: it was the "exactly one pair" rule of the faction music lists, and the game reads any
    ///     number of pairs from one tag. Kept so a suppression naming it stays inert.
    /// </summary>
    [Obsolete("No longer emitted. Never reuse the number.")]
    public static readonly DiagnosticId ContextNamePair = new(DiagnosticGroup.References, 6);

    /// <summary>An empty value where a faction name belongs.</summary>
    /// <remarks>
    ///     Checked in <c>Faction</c> and <c>Projectile_Blast_Area_Immune_Faction</c>. A name that matches
    ///     no faction reports <c>aetswg-001-0021</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId FactionReference = new(DiagnosticGroup.References, 7);

    /// <summary>
    ///     No longer raised: it was the fallback of the GUI-activated ability sub-object list check,
    ///     whose every finding carries its own ID. Kept so that a suppression naming it stays inert.
    /// </summary>
    [Obsolete("No longer emitted. Never reuse the number.")]
    public static readonly DiagnosticId GuiActivatedAbilityDefinitionSubObjectList = new(DiagnosticGroup.References, 8);

    /// <summary>
    ///     A hardpoint sound entry that is not a hardpoint type and an SFX event separated by a comma,
    ///     or whose SFX event does not exist.
    /// </summary>
    /// <remarks>
    ///     Checked in <c>SFXEvent_Attack_Hardpoint</c> and <c>SFXEvent_Hardpoint_Destroyed</c>. Each value
    ///     pairs one hardpoint type with an SFX event: <c>HardPointType, SFXEventName</c>. The SFX event
    ///     may be empty, but the hardpoint type may not. A hardpoint type that is no member of
    ///     <c>HardPointType</c> reports <c>aetswg-002-0013</c> instead.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId HardPointSfxMap = new(DiagnosticGroup.References, 9);

    /// <summary>An empty value where a music event name belongs.</summary>
    /// <remarks>
    ///     Checked in the music tags, such as <c>Music_Event_Battle_Load_Screen</c>. A name that matches
    ///     no music event reports <c>aetswg-001-0021</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId MusicEventReference = new(DiagnosticGroup.References, 10);

    /// <summary>
    ///     No longer raised: it was the fallback of the name reference check, whose every finding
    ///     carries its own ID. Kept so that a suppression naming it stays inert.
    /// </summary>
    [Obsolete("No longer emitted. Never reuse the number.")]
    public static readonly DiagnosticId NameReference = new(DiagnosticGroup.References, 11);

    /// <summary>An empty value where a list of names belongs.</summary>
    /// <remarks>
    ///     Whether each name exists is checked by the rule for what the tag names, such as
    ///     <c>aetswg-001-0021</c> for an object.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId NameReferenceList = new(DiagnosticGroup.References, 12);

    /// <summary>
    ///     No longer raised: it was the fallback of the list map check, whose every finding carries
    ///     its own ID. Kept so that a suppression naming it stays inert.
    /// </summary>
    [Obsolete("No longer emitted. Never reuse the number.")]
    public static readonly DiagnosticId ListMap = new(DiagnosticGroup.References, 13);

    /// <summary>
    ///     A per-faction planet that is not a faction and a planet separated by a comma, or that holds more than
    ///     one entry.
    /// </summary>
    /// <remarks>
    ///     Checked in <c>Home_Location</c>, whose value is <c>Faction, Planet</c>. A value with either side empty
    ///     is an error. The game reads two tokens per tag and ignores the rest, so <c>Rebel, Yavin, Empire,
    ///     Coruscant</c> sets the Rebel home planet only. More than one entry is a warning, and a second entry
    ///     needs its own <c>Home_Location</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PerFactionPlanet = new(DiagnosticGroup.References, 14);

    /// <summary>
    ///     No longer raised: <c>Presence_Induced_Animations</c> is a <c>ListMap</c> and is checked by
    ///     its slots. Kept, as every id is, so a suppression naming it stays inert rather than wrong.
    /// </summary>
    [Obsolete("No longer emitted. Never reuse the number.")]
    public static readonly DiagnosticId PresenceInducedAnimations = new(DiagnosticGroup.References, 15);

    /// <summary>An empty value where the SFX event of a HUD sound belongs.</summary>
    /// <remarks>
    ///     Checked in a faction's special weapon HUD sounds, such as
    ///     <c>SFXEvent_HUD_Special_Weapon_Ready</c>, and in <c>SFXEvent_Player_Taunt</c>. A name that
    ///     matches no SFX event reports <c>aetswg-001-0021</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId SfxEventHudReference = new(DiagnosticGroup.References, 16);

    /// <summary>An empty value where an SFX event name belongs.</summary>
    /// <remarks>A name that matches no SFX event reports <c>aetswg-001-0021</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId SfxEventReference = new(DiagnosticGroup.References, 17);

    /// <summary>An empty value where a speech event name belongs.</summary>
    /// <remarks>A name that matches no speech event reports <c>aetswg-001-0021</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId SpeechEventReference = new(DiagnosticGroup.References, 18);

    /// <summary>An empty value where the name of a game object belongs.</summary>
    /// <remarks>
    ///     A name that matches no object reports <c>aetswg-001-0021</c>, and one that matches an object
    ///     of another type reports <c>aetswg-006-0005</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId TypeReference = new(DiagnosticGroup.References, 19);

    /// <summary>An empty value where a list of names belongs.</summary>
    /// <remarks>
    ///     The names may be objects, enum members, localisation keys, bones, or files, as the tag declares. Whether
    ///     each one exists is checked by the rule for what it names.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId TypeReferenceList = new(DiagnosticGroup.References, 20);

    /// <summary>A name of an object that does not exist.</summary>
    /// <remarks>
    ///     <para>
    ///         Reported in XML, in Lua, and in story dialog scripts wherever a value names an object, such as a
    ///         unit in a build list or the speech event of a <c>DIALOG</c> command. The name is looked up in the
    ///         game's own files and in the project. Letter case is ignored, as the game ignores it for nearly every
    ///         name.
    ///     </para>
    ///     <para>
    ///         A name that exists with another type reports <c>aetswg-006-0005</c>. A name whose type has no object
    ///         indexed reports <c>aetswg-001-0030</c> as information.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId UnresolvedReference = new(DiagnosticGroup.References, 21);

    /// <summary>A <c>Story_Dialog</c> name that matches no story dialog script of the project.</summary>
    /// <remarks>
    ///     The name is looked up among the <c>.txt</c> scripts under the directories the project's
    ///     <c>.pgproj</c> lists in <c>directories.storyDialog</c>. A project that lists none is not
    ///     checked. A <c>Story_Chapter</c> the script does not define reports <c>aetswg-001-0027</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId StoryDialogReference = new(DiagnosticGroup.References, 22);

    /// <summary>
    ///     No longer raised: nothing in the server reports it. Kept so a suppression naming it stays
    ///     inert.
    /// </summary>
    [Obsolete("No longer emitted. Never reuse the number.")]
    public static readonly DiagnosticId ContextNamePairUnresolvedMusicEvent = new(DiagnosticGroup.References, 23);

    /// <summary>An empty value where a name belongs.</summary>
    /// <remarks>
    ///     Reported for a tag that holds one name. Whether the name exists is checked by the rule for
    ///     what it names, such as <c>aetswg-001-0021</c> for an object.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId NameReferenceEmpty = new(DiagnosticGroup.References, 24);

    // ListMap - a key, then the items it maps to. ListMap (13, retired), ListMapFirstItemNotAKey (25)
    // and ListMapEmptyValue (26, retired) predate the type's generic name and keep their numbers; only
    // their field names changed, and the number is the id. The rest of the family is 31 to 35 below.

    /// <summary>A <c>ListMap</c> value whose first item is no key, so the game drops the whole value.</summary>
    /// <remarks>
    ///     A <c>ListMap</c>, such as <c>Tactical_Buildable_Objects_Campaign</c>, holds keys, each followed by the
    ///     items that belong to it. The game tries every item as a key first and adds it to the last key's group
    ///     otherwise. A value that starts with an item that is no key, with no earlier occurrence of the tag to
    ///     continue, has no group to join. The game stops reading the value there and keeps none of it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId ListMapFirstItemNotAKey = new(DiagnosticGroup.References, 25);

    /// <summary>
    ///     No longer raised: the game never parses an empty value - it keeps the list it had - so there is nothing
    ///     wrong to report.
    /// </summary>
    [Obsolete("No longer emitted. Never reuse the number.")]
    public static readonly DiagnosticId ListMapEmptyValue = new(DiagnosticGroup.References, 26);

    /// <summary>A <c>Story_Chapter</c> that the story dialog script named by <c>Story_Dialog</c> does not define.</summary>
    /// <remarks>
    ///     The finding lists the chapters the script defines. Checked only in a project whose
    ///     <c>.pgproj</c> lists <c>directories.storyDialog</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId StoryDialogChapterNotDefined = new(DiagnosticGroup.References, 27);

    // Deliberately not UnresolvedReference, and deliberately Information rather than Error: reporting
    // these as "No object with this name exists" states something false about the author's data. Its
    // own id keeps "cannot check this yet" suppressible apart from a genuine missing reference.
    // Information rather than a Hint because the author should see the limitation, rather than a
    // Warning because nothing is wrong with what they wrote. The rule is a zero-instance count, not a
    // list of unsupported scopes, so it needs no maintenance and stops by itself once a type indexes.

    /// <summary>A name whose expected type has no object indexed, so the name is not checked.</summary>
    /// <remarks>
    ///     <para>
    ///         Reported in place of <c>aetswg-001-0021</c> where the server reads no object of the expected type
    ///         anywhere. Two places reach it: the AI files, which the server does not read yet, and
    ///         <c>GraphicDetails.xml</c>, whose objects it does not index yet. The name may be right.
    ///     </para>
    ///     <para>
    ///         The finding stops by itself once objects of the type are indexed. Suppressing it leaves
    ///         <c>aetswg-001-0021</c> in force for names that are missing.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId ReferenceTypeNotIndexed = new(DiagnosticGroup.References, 30);

    /// <summary>A <c>require</c> naming a script found nowhere in the project, its dependencies, or the game.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured: the game pastes the name as written into each directory of its search path, as <c>.lua</c>
    ///         and <c>.lc</c>, and loads the first file it finds. The search path is the game folder, then these
    ///         directories of <c>Data/Scripts</c>: <c>Library</c>, <c>GameObject</c>, <c>FreeStore</c>,
    ///         <c>Miscellaneous</c>, <c>Story</c>, <c>AI</c>, <c>AI/SpaceMode</c>, <c>AI/LandMode</c>,
    ///         <c>AI/StoryArc</c>, <c>Interventions</c>, and <c>Evaluators</c>. A script anywhere else is reached
    ///         only by its whole path from the game folder. A dot stays a dot: <c>a.b</c> is the file
    ///         <c>a.b.lua</c>.
    ///     </para>
    ///     <para>
    ///         A name with <c>./</c> or <c>../</c> is joined onto the same directories, not onto the requiring
    ///         script, and reaches only a loose file: the game's archives resolve neither. A script the game ships
    ///         counts even when the project holds no copy of it.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaUnresolvedModule = new(DiagnosticGroup.References, 28);

    /// <summary>
    ///     No longer raised: a story dialog argument naming a missing localisation key or object reports
    ///     <c>aetswg-005-0001</c>, <c>aetswg-001-0021</c>, <c>aetswg-006-0005</c>, or <c>aetswg-001-0030</c>, as
    ///     the same name in XML or Lua does. Kept so that a suppression naming it stays inert.
    /// </summary>
    [Obsolete("No longer emitted. Never reuse the number.")]
    public static readonly DiagnosticId DialogArgReference = new(DiagnosticGroup.References, 29);

    /// <summary>
    ///     A repeated <c>ListMap</c> tag whose first item is no key, so its items join the last key of the previous
    ///     occurrence.
    /// </summary>
    /// <remarks>
    ///     Outside a variant the game appends every occurrence of the tag to one list, so an occurrence whose first
    ///     item is no key continues the group of the last key before it. The finding names that key.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ListMapContinuesPreviousKey = new(DiagnosticGroup.References, 31);

    /// <summary>
    ///     An item of a <c>ListMap</c> that names both a key and an object, so the game reads it as a new key.
    /// </summary>
    /// <remarks>
    ///     The game tries every item as a key first. An item whose name is both a key and an object starts a new
    ///     group rather than joining the group before it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ListMapItemNamesAKey = new(DiagnosticGroup.References, 32);

    /// <summary>A key that appears twice in one object's <c>ListMap</c>.</summary>
    /// <remarks>
    ///     The game keeps the two groups apart, and what reads the tag does not merge them. The second group may be
    ///     in another occurrence of the tag; the finding names the line of the first.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ListMapRepeatedKey = new(DiagnosticGroup.References, 33);

    /// <summary>An item of a <c>ListMap</c> that is not of the type or kind its tag expects.</summary>
    /// <remarks>
    ///     The game accepts any object there and loads it. The finding marks a name that is likely a mistake. An
    ///     item that names no object reports <c>aetswg-001-0021</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ListMapValueKind = new(DiagnosticGroup.References, 34);

    /// <summary>A <c>ListMap</c> tag repeated in a variant, so only the last occurrence survives.</summary>
    /// <remarks>
    ///     Outside a variant, every occurrence of the tag appends to one list. In a variant, each occurrence clears
    ///     the list first, so every occurrence but the last is reported.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ListMapReplacedInVariant = new(DiagnosticGroup.References, 35);

    /// <summary>
    ///     A name that the game matches as written and that differs from its definition only by letter case, so the
    ///     game does not find it.
    /// </summary>
    /// <remarks>
    ///     Names are matched without regard to letter case, as the game matches nearly every name. Where the game
    ///     matches a name as written, a definition found only by ignoring case is one the game never reaches. A key
    ///     of the Lua <c>StoryModeEvents</c> table is such a name: the shipped story-mode library looks it up with
    ///     the event's name as the XML writes it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId CaseOnlyMatch = new(DiagnosticGroup.References, 36);

    // ── Enums ──
    /// <summary>
    ///     An ability flag that is not a flag name and a boolean separated by a comma, or whose flag is no member
    ///     of <c>AbilityFlagType</c>.
    /// </summary>
    /// <remarks>
    ///     Checked in <c>Mod_Flag</c>, whose value is <c>FlagType, Boolean</c>, such as
    ///     <c>ALLOW_TARGET_DIMINISHING_FIREPOWER, false</c>. The boolean is one of <c>true</c>, <c>false</c>,
    ///     <c>yes</c>, <c>no</c>, <c>1</c>, or <c>0</c>, in any letter case. The flag is matched without regard to
    ///     letter case.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId AbilityModFlag = new(DiagnosticGroup.Enums, 1);

    /// <summary>An empty value where a 3D sound provider name belongs.</summary>
    /// <remarks>Checked in <c>MSS_3D_Provider_Name</c>. The name itself is not checked.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId Audio3DProviderName = new(DiagnosticGroup.Enums, 2);

    /// <summary>An empty value where a cable render mode belongs.</summary>
    /// <remarks>Checked in <c>Cable_Render_Mode</c>. The mode itself is not checked.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId CableRenderMode = new(DiagnosticGroup.Enums, 3);

    /// <summary>An empty value where a command bar property belongs.</summary>
    /// <remarks>
    ///     Checked in the command bar component tags, such as <c>Can_Animate</c> and
    ///     <c>Loop_Anim</c>. The value itself is not checked.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId CommandBarProperty = new(DiagnosticGroup.Enums, 4);

    /// <summary>A projectile category that is empty or is no member of <c>ProjectileCategory</c>.</summary>
    /// <remarks>Checked in <c>Projectile_Category</c>. Letter case is ignored.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId ProjectileCategory = new(DiagnosticGroup.Enums, 5);

    /// <summary>A ship class that is empty or is no member of <c>ShipClassType</c>.</summary>
    /// <remarks>
    ///     Checked in <c>Ship_Class</c>, which targeting priority sets use. Letter case is ignored.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId ShipClassType = new(DiagnosticGroup.Enums, 6);

    /// <summary>A story event or reward parameter that names no member of its enum.</summary>
    /// <remarks>
    ///     Checked for the parameters the event or reward type declares as an enum. The value may hold more than
    ///     one member, separated by spaces, and each is checked. Letter case is ignored.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId StoryParamEnum = new(DiagnosticGroup.Enums, 7);

    /// <summary>A comma-separated list of enum members holding a name that is no member.</summary>
    /// <remarks>
    ///     Checked in the campaign victory conditions, such as <c>Good_Victory_Conditions</c>, and in
    ///     <c>Hard_Point_Priorities</c> and <c>Hard_Point_Exclusions</c> of a targeting priority set,
    ///     each against the enum its tag names. Items may be written one per line. Letter case is
    ///     ignored. The first unknown item is reported.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId VictoryConditionList = new(DiagnosticGroup.Enums, 8);

    /// <summary>A value that names no member of its tag's enum.</summary>
    /// <remarks>
    ///     <para>
    ///         Reported wherever a tag holds one or more enum members by name, with one finding on each unknown
    ///         name. Letter case is ignored. A tag limited to some groups of its enum accepts only the members of
    ///         those groups and the members in no group. <c>Projectile_Combat_Mod</c> is checked on its first name
    ///         only, the one the game reads.
    ///     </para>
    ///     <para>
    ///         An enum whose members are defined in the game's data files, such as armour or damage types, is known
    ///         only as far as the game's data files and the project define it. An unknown member of such an enum is
    ///         a warning. Other findings on an enum value have rules of their own: an empty value
    ///         <c>aetswg-003-0040</c>, a <c>|</c> where one member belongs <c>aetswg-003-0039</c>, a name that is
    ///         not an identifier <c>aetswg-003-0038</c>, and a deprecated member <c>aetswg-006-0014</c>.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId DynamicEnumValue = new(DiagnosticGroup.Enums, 9);

    /// <summary>An ability sound entry whose ability type is no member of <c>AbilityType</c>.</summary>
    /// <remarks>
    ///     Checked in the faction's ability toggle sounds, such as
    ///     <c>SFXEvent_GUI_Toggle_Non_Hero_Ability_On</c>. The rest of the entry is checked by
    ///     <c>aetswg-001-0002</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId AbilitySfxMapUnknownAbilityType = new(DiagnosticGroup.Enums, 10);

    /// <summary>A damage modifier whose armour type has no definition.</summary>
    /// <remarks>
    ///     Checked in <c>Damage_To_Armor_Mod</c>, whose value is <c>DamageType, ArmorType, Multiplier</c>. Armour
    ///     types are defined in the game's data files, so they are known only as far as the game's data files and
    ///     the project define them, and the finding is a warning.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DamageToArmorModUnknownArmorType = new(DiagnosticGroup.Enums, 11);

    /// <summary>A damage modifier whose damage type has no definition.</summary>
    /// <remarks>
    ///     Checked in <c>Damage_To_Armor_Mod</c>, whose value is <c>DamageType, ArmorType, Multiplier</c>. Damage
    ///     types are defined in the game's data files, so they are known only as far as the game's data files and
    ///     the project define them, and the finding is a warning.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DamageToArmorModUnknownDamageType = new(DiagnosticGroup.Enums, 12);

    /// <summary>A hardpoint sound entry whose hardpoint type is no member of <c>HardPointType</c>.</summary>
    /// <remarks>
    ///     Checked in <c>SFXEvent_Attack_Hardpoint</c> and <c>SFXEvent_Hardpoint_Destroyed</c>. The rest
    ///     of the entry is checked by <c>aetswg-001-0009</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId HardPointSfxMapUnknownType = new(DiagnosticGroup.Enums, 13);

    /// <summary>An inaccuracy entry whose category is no game object category.</summary>
    /// <remarks>
    ///     Checked in <c>Targeting_Fire_Inaccuracy</c> and <c>Fire_Inaccuracy_Distance</c>, whose value is a
    ///     category and a number, such as <c>Infantry, 2.0</c>. The categories are defined in the game's data files
    ///     and are checked once those files are indexed.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId InaccuracyMapUnknownCategory = new(DiagnosticGroup.Enums, 14);

    /// <summary>An autoresolve exclusion whose mode is neither <c>land</c> nor <c>space</c>.</summary>
    /// <remarks>
    ///     Checked in <c>Autoresolve_Exclusion_Locations</c>, which holds planets each followed by the
    ///     mode the planet is excluded in. The game compares the mode with <c>land</c> and
    ///     <c>space</c> only, in any letter case, so any other mode excludes nothing.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PlanetModeUnknownMode = new(DiagnosticGroup.Enums, 15);

    /// <summary>A word of a story dialog script that the game reads as a command but that names no command.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured in Forces of Corruption: the game reads a dialog script as one stream of words and looks up
    ///         each word that is not an argument among its 20 commands, in any letter case. A word it does not find
    ///         makes it stop reading and drop the whole script without a message, so every chapter of the script is
    ///         missing in the game.
    ///     </para>
    ///     <para>
    ///         A missing space reads as an unknown command: <c>TEXTCOLOR255 255 255 176</c> in the shipped
    ///         <c>Dialog_tutorial_07.txt</c> is the command <c>TEXTCOLOR255</c>, and Forces of Corruption does not
    ///         load that script. A word too many after a command's arguments is read as the next command, and the
    ///         finding says so.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId DialogUnknownCommand = new(DiagnosticGroup.Enums, 16);

    // Separate from DynamicEnumValue, which reports a value no owner accepts: suppressing "this
    // ability is fussier than the enum" must not silence "that value does not exist".

    /// <summary>A value the tag allows elsewhere but its owning type does not, which the game overwrites.</summary>
    /// <remarks>
    ///     Some ability types accept only one value of a tag, such as one <c>Activation_Style</c>, or
    ///     <c>Causes_Despawn</c> set to yes. The game does not refuse another value: it replaces that value with
    ///     the one it supports, so the ability runs on a value the file does not hold. Where one value is allowed,
    ///     the finding offers to write it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId EnumValueNotAllowedHere = new(DiagnosticGroup.Enums, 17);

    /// <summary>
    ///     An unknown projectile category in <c>Projectile_Types_Targeted</c>, which makes a point defence ignore
    ///     that projectile.
    /// </summary>
    /// <remarks>
    ///     The tag lists the projectile categories a point defence shoots down. A misspelt category does not fail
    ///     the load; it never matches, so the point defence does not fire at that projectile. Letter case is
    ///     ignored, and items may be written one per line.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId ProjectileCategoryList = new(DiagnosticGroup.Enums, 18);

    // Its own id rather than the whole-tag enum check's, so the two can be suppressed apart.

    /// <summary>An item of a group that names no member of the enum its place in the group expects.</summary>
    /// <remarks>
    ///     Checked item by item in tags that hold groups of items, such as the terrain of each
    ///     <c>Land_Terrain_Model_Mapping</c> pair, and in the items of a <c>ListMap</c>. Letter case is ignored. An
    ///     enum defined in the game's data files is checked once its members are indexed.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId TupleSlotEnumValue = new(DiagnosticGroup.Enums, 19);

    /// <summary>An ability multiplier whose name is no member of <c>AbilityMultiplierType</c>.</summary>
    /// <remarks>
    ///     Checked in <c>Mod_Multiplier</c>, whose value is <c>MultiplierType, Float</c>. Letter case is
    ///     ignored. The rest of the entry is checked by <c>aetswg-003-0001</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId AbilityModMultiplierUnknownType = new(DiagnosticGroup.Enums, 20);

    /// <summary>
    ///     A weather the game does not know, in <c>SFXEvent_Weather_Begin</c> or <c>SFXEvent_Weather_End</c>.
    /// </summary>
    /// <remarks>
    ///     Measured: the game knows <c>CLEAR</c>, <c>RAIN</c>, <c>SNOW</c>, <c>SANDSTORM</c>, and <c>ASH</c>, in
    ///     that letter case, so <c>snow</c> is not one. For any other weather it stores nothing, without a message.
    ///     For a weather with no SFX event after it the game stores nothing either. That is not reported, since the
    ///     shipped values are written that way, as <c>SNOW,</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId WeatherNameUnknown = new(DiagnosticGroup.Enums, 21);

    // ── Values ──
    /// <summary>An ability multiplier that is not a multiplier type and a number separated by a comma.</summary>
    /// <remarks>
    ///     Checked in <c>Mod_Multiplier</c>, whose value is <c>MultiplierType, Float</c>, such as
    ///     <c>SPEED_MULTIPLIER, 2.0</c>. A multiplier type that is no member of <c>AbilityMultiplierType</c>
    ///     is <c>aetswg-002-0020</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId AbilityModMultiplier = new(DiagnosticGroup.Values, 1);

    /// <summary>An audio parameter that is not a whole number.</summary>
    /// <remarks>
    ///     Checked in <c>Priority</c>, <c>Min_Pitch</c>, <c>Max_Pitch</c>, <c>Min_Pan2D</c>, and <c>Max_Pan2D</c>.
    ///     A number with a fractional part is a warning, and the finding offers a whole number in its place.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId AudioParamInt = new(DiagnosticGroup.Values, 2);

    /// <summary>A boolean tag holding a value the game does not read as true or false.</summary>
    /// <remarks>
    ///     The game reads <c>True</c>, <c>Yes</c>, and <c>1</c> as true and <c>False</c>, <c>No</c>, and <c>0</c>
    ///     as false, in any letter case.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId BooleanValue = new(DiagnosticGroup.Values, 3);

    /// <summary>
    ///     A damage modifier that is not a damage type, an armour type, and a number separated by commas.
    /// </summary>
    /// <remarks>
    ///     Checked in <c>Damage_To_Armor_Mod</c>, whose value is <c>DamageType, ArmorType, Multiplier</c>. An
    ///     unknown damage or armour type is <c>aetswg-002-0012</c> or <c>aetswg-002-0011</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId DamageToArmorMod = new(DiagnosticGroup.Values, 4);

    /// <summary>A death clone entry that is not a condition and an object type separated by a comma.</summary>
    /// <remarks>Checked in <c>Death_Clone</c>, whose value is <c>Condition, CloneTypeName</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId DeathCloneSpec = new(DiagnosticGroup.Values, 5);

    /// <summary>A tag that holds a number, holding something else.</summary>
    /// <remarks>
    ///     Checked for every tag whose value is a single decimal number, the hardware figures of the
    ///     graphics settings such as <c>CPUSpeed</c> included: the game reads them as decimals too.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId FloatValue = new(DiagnosticGroup.Values, 6);

    /// <summary>
    ///     A force deployment entry that is not a faction, a planet, and an object type separated by commas.
    /// </summary>
    /// <remarks>
    ///     Checked in <c>Starting_Forces</c> and <c>Special_Case_Production</c>. Measured: the game reads three
    ///     tokens per tag and ignores the rest, so a second entry needs a tag of its own; tokens past the third are
    ///     a warning.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId ForceDeploymentList = new(DiagnosticGroup.Values, 7);

    /// <summary>An inaccuracy entry that is not a category and a number separated by a comma.</summary>
    /// <remarks>
    ///     Checked in <c>Targeting_Fire_Inaccuracy</c> and <c>Fire_Inaccuracy_Distance</c>, such as <c>Infantry,
    ///     2.0</c>. A category that is no game object category is <c>aetswg-002-0014</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId InaccuracyMap = new(DiagnosticGroup.Values, 8);

    /// <summary>A list that does not alternate a whole number and a decimal number.</summary>
    /// <remarks>
    ///     Checked in the curves and modifier tables, such as <c>Cost_Mod_By_Base_Level</c> and
    ///     <c>Action_Distance_From_Target_Curve</c>. A fractional number where a whole number belongs is
    ///     <c>aetswg-003-0044</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId IntFloatTupleList = new(DiagnosticGroup.Values, 9);

    /// <summary>A tag that holds a whole number, holding something that is not a number.</summary>
    /// <remarks>
    ///     A number with a fractional part is <c>aetswg-003-0048</c>, and one outside the range of a
    ///     32-bit integer is <c>aetswg-003-0047</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId IntValue = new(DiagnosticGroup.Values, 10);

    /// <summary>A movie trigger that is not an event and a frame number of zero or more separated by a comma.</summary>
    /// <remarks>
    ///     Checked in <c>SFXEvent_Frame</c>, <c>SpeechEvent_Frame</c>, <c>MusicEvent_Frame</c>,
    ///     <c>Caption_Frame</c>, and <c>Caption_Duration</c>. A fractional frame is <c>aetswg-003-0049</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId MovieFrameTrigger = new(DiagnosticGroup.Values, 11);

    /// <summary>A chance or factor from 0 to 1 that is not a number.</summary>
    /// <remarks>
    ///     Checked in tags such as <c>Block_Chance</c> and <c>Aggressiveness</c>. A number outside 0 to 1
    ///     is <c>aetswg-003-0050</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId NormalizedFloat = new(DiagnosticGroup.Values, 12);

    /// <summary>A per-faction entry that is not a faction and a whole number separated by a comma.</summary>
    /// <remarks>
    ///     Checked in <c>Faction_Anim_Subindex</c> and <c>Planet_Max_Political_Control_For_Faction</c>. A
    ///     fractional number is <c>aetswg-003-0051</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PerFactionIntMap = new(DiagnosticGroup.Values, 13);

    /// <summary>A per-faction entry that is not a faction and a number separated by a comma.</summary>
    /// <remarks>
    ///     <para>
    ///         Checked in <c>Starting_Credits</c>, <c>Starting_Tech_Level</c>, and <c>Max_Tech_Level</c>, and in
    ///         <c>Corruption_Level_Override</c>, which pairs a planet with a number instead.
    ///     </para>
    ///     <para>
    ///         Measured: the game reads two tokens per tag and ignores the rest, so <c>Rebel, 1000, Empire,
    ///         2000</c> sets the Rebel credits only. The dropped tokens are a warning, and a second entry needs a
    ///         tag of its own.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PerFactionValue = new(DiagnosticGroup.Values, 14);

    /// <summary>An empty <c>Base_Position</c>.</summary>
    /// <remarks>The label itself is not checked.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PositionLabel = new(DiagnosticGroup.Values, 15);

    /// <summary>An SFX count that is neither -1 nor a whole number of zero or more.</summary>
    /// <remarks>
    ///     Checked in <c>Play_Count</c> and <c>Max_Instances</c> of an SFX event. The finding offers the
    ///     nearest valid value.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId SfxCount = new(DiagnosticGroup.Values, 16);

    /// <summary>An SFX percentage outside 0 to 100.</summary>
    /// <remarks>
    ///     Checked in <c>Volume_Percent</c>, <c>Min_Volume</c>, <c>Max_Volume</c>, and <c>Probability</c> of an SFX
    ///     event. The finding offers the nearest valid value.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId SfxPercentage = new(DiagnosticGroup.Values, 17);

    /// <summary>A shader version that is not a hexadecimal number written as <c>0x</c> and digits.</summary>
    /// <remarks>Checked in <c>PixelShaderVersionHEX</c> and <c>VertexShaderVersionHEX</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId ShaderVersionHex = new(DiagnosticGroup.Values, 18);

    // Measured over the schema: all three TupleList tags declare context-name-list with mode replace,
    // which discards this default handler. Kept for a TupleList tag without that override.

    /// <summary>A list of groups whose item count is not a whole, non-zero number of groups.</summary>
    /// <remarks>
    ///     The default check of a list of groups. The three tags of that kind, <c>Land_Terrain_Model_Mapping</c>,
    ///     <c>Music_Event_List_Ambient</c>, and <c>Music_Event_List_Battle</c>, are checked by
    ///     <c>aetswg-001-0005</c> instead, so no tag in the current schema reaches this rule.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId TupleList = new(DiagnosticGroup.Values, 19);

    /// <summary>A <c>Weather_SFXEvent_Loop</c> with fewer than three items, which the game adds nothing for.</summary>
    /// <remarks>
    ///     Measured: the game splits the value at spaces, commas, tabs, and line breaks and reads weather, a
    ///     number, and an SFX event. With fewer items it adds nothing, without a message. An empty value is
    ///     reported too. Items past the third are ignored and not reported. The SFX event is not checked against
    ///     the SFX events.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId WeatherSfxEventLoop = new(DiagnosticGroup.Values, 20);

    /// <summary>
    ///     A <c>Weather_SFXEvent_Intermittent</c> with fewer than five items, which the game adds nothing for.
    /// </summary>
    /// <remarks>
    ///     Measured: the game reads weather, a number, an SFX event, and two more numbers. With fewer items it adds
    ///     nothing, without a message. An empty value is reported too. The SFX event is not checked against the SFX
    ///     events.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId WeatherSfxEventIntermittent = new(DiagnosticGroup.Values, 21);

    /// <summary>An empty <c>SFXEvent_Weather_Begin</c> or <c>SFXEvent_Weather_End</c>.</summary>
    /// <remarks>
    ///     A weather the game does not know is <c>aetswg-002-0021</c>. The SFX event is not checked against the
    ///     SFX events.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId SfxEventPerWeatherMap = new(DiagnosticGroup.Values, 22);

    /// <summary>
    ///     An <c>Ambient_SFXEvent_Intermittent</c> with fewer than four items, which the game adds nothing for.
    /// </summary>
    /// <remarks>
    ///     Measured: the game reads a name, an SFX event, and two numbers. With fewer items it adds nothing,
    ///     without a message. An empty value is reported too. The SFX event is not checked against the SFX events.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId AmbientSfxEventIntermittent = new(DiagnosticGroup.Values, 23);

    /// <summary>A tag that holds a whole number of zero or more, holding something that is not a number.</summary>
    /// <remarks>A negative or fractional number is <c>aetswg-003-0054</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId Uint = new(DiagnosticGroup.Values, 24);

    /// <summary>A spawn probability table that is not pairs of an object type and a probability.</summary>
    /// <remarks>
    ///     Checked in <c>Map_Load_Spawn_Table</c> and <c>Destruction_Survivors</c>. A probability that
    ///     is not a number or lies outside 0.0 to 1.0 is <c>aetswg-003-0055</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId UnitSpawnProbabilityTable = new(DiagnosticGroup.Values, 25);

    /// <summary>A unit spawn entry that is not an object type and a whole number of -1 or more.</summary>
    /// <remarks>
    ///     Checked in the spawn tables, such as <c>Starting_Spawned_Units_Tech_0</c> and
    ///     <c>Potential_Indigenous_Power</c>. A fractional count is <c>aetswg-003-0056</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId UnitSpawnTable = new(DiagnosticGroup.Values, 26);

    /// <summary>A UV slot outside 0 to 3.</summary>
    /// <remarks>Checked in <c>UV_Slot</c>. The finding offers the nearest valid value.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId UvSlotIndex = new(DiagnosticGroup.Values, 27);

    /// <summary>A video card vendor ID that is not a hexadecimal number written as <c>0x</c> and digits.</summary>
    /// <remarks>Checked in <c>VendorIDHEX</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId VendorIdHex = new(DiagnosticGroup.Values, 28);

    /// <summary>A list of numbers holding something that is not a number.</summary>
    /// <remarks>
    ///     Checked in tags such as <c>Bombardment_Lighting_Seconds_List</c>, whose numbers are separated
    ///     by spaces. An empty list is <c>aetswg-003-0041</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId FloatList = new(DiagnosticGroup.Values, 29);

    /// <summary>A list of numbers in groups holding something that is not a number.</summary>
    /// <remarks>
    ///     Checked in <c>Diminishing_Firepower</c>, <c>Distance_Spline</c>, <c>Pitch_Spline</c>, and
    ///     <c>Progressive_Taxation</c>, whose numbers are separated by spaces or commas. An empty value is
    ///     <c>aetswg-003-0042</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId FloatTupleList = new(DiagnosticGroup.Values, 30);

    /// <summary>A value that is not two numbers separated by spaces or commas.</summary>
    /// <remarks>Checked in tags such as <c>Blob_Shadow_Scale</c> and the interface offsets.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId FloatVector2 = new(DiagnosticGroup.Values, 31);

    /// <summary>A value that is not three numbers separated by spaces or commas.</summary>
    /// <remarks>Checked in tags such as <c>Bomb_Position_Offset</c> and <c>Blob_Color</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId FloatVector3 = new(DiagnosticGroup.Values, 32);

    /// <summary>
    ///     A list of three-number vectors whose count of numbers is not a multiple of three, or holding
    ///     something that is not a number.
    /// </summary>
    /// <remarks>
    ///     Checked in <c>Squadron_Offsets</c> and <c>Bombardment_Lighting_Color_List</c>. An empty list
    ///     is <c>aetswg-003-0043</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId FloatVector3List = new(DiagnosticGroup.Values, 33);

    /// <summary>A value that is not four numbers separated by spaces or commas.</summary>
    /// <remarks>
    ///     Checked in <c>Battle_Load_Planet_Viewport</c>, <c>Shield_Normal_Color</c>, <c>Shield_Upgraded_Color</c>,
    ///     <c>Dynamic_Transform_Start_Color</c>, and <c>Dynamic_Transform_End_Color</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId FloatVector4 = new(DiagnosticGroup.Values, 34);

    /// <summary>A list of whole numbers holding something that is not a number.</summary>
    /// <remarks>
    ///     Checked in <c>Land_Damage_Alternates</c>, <c>Bombardment_Distribution</c>, <c>Planet_Ability_RGBs</c>,
    ///     <c>Projectile_Appearance_Delay_Frames</c>, and <c>Demo_Attract_Map_Cycle_Delay_Seconds</c>, whose
    ///     numbers are separated by spaces. A fractional number is <c>aetswg-003-0045</c>, an empty list
    ///     <c>aetswg-003-0046</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId IntList = new(DiagnosticGroup.Values, 35);

    /// <summary>A prerequisite expression that is not object names joined by <c>|</c> and <c>,</c>.</summary>
    /// <remarks>
    ///     Checked in <c>Required_Special_Structures</c>. A <c>|</c> means OR and a comma or space AND:
    ///     <c>StructA | StructB, StructC</c> requires StructA or StructB, and StructC. An empty value is
    ///     <c>aetswg-003-0052</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PrerequisiteExpression = new(DiagnosticGroup.Values, 36);

    /// <summary>A colour that is not three or four whole numbers from 0 to 255.</summary>
    /// <remarks>
    ///     The numbers are separated by spaces or commas. A fractional component is
    ///     <c>aetswg-003-0053</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId RgbaValue = new(DiagnosticGroup.Values, 37);

    /// <summary>An enum value that is not an identifier.</summary>
    /// <remarks>
    ///     Checked in tags that hold one enum member or a list of flags. Each name may hold letters, digits,
    ///     underscores, and spaces only.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId DynamicEnumInvalidIdentifier = new(DiagnosticGroup.Values, 38);

    /// <summary>A <c>|</c> in a tag that takes one enum member.</summary>
    /// <remarks>Only a list of flags combines members with <c>|</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId DynamicEnumOrNotAllowed = new(DiagnosticGroup.Values, 39);

    /// <summary>An empty value where an enum member belongs.</summary>
    /// <remarks>Checked in tags that hold one enum member or a list of flags.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId DynamicEnumEmptyValue = new(DiagnosticGroup.Values, 40);

    /// <summary>An empty list of numbers.</summary>
    /// <remarks>Checked in the tags of <c>aetswg-003-0029</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId FloatListEmpty = new(DiagnosticGroup.Values, 41);

    /// <summary>An empty list of numbers in groups.</summary>
    /// <remarks>Checked in the tags of <c>aetswg-003-0030</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId FloatTupleListEmpty = new(DiagnosticGroup.Values, 42);

    /// <summary>An empty list of three-number vectors.</summary>
    /// <remarks>Checked in <c>Squadron_Offsets</c> and <c>Bombardment_Lighting_Color_List</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId FloatVector3ListEmpty = new(DiagnosticGroup.Values, 43);

    /// <summary>A fractional number where a list alternating whole and decimal numbers holds a whole number.</summary>
    /// <remarks>The finding offers a whole number in its place.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId IntFloatTupleListFloatWhereIntExpected = new(DiagnosticGroup.Values, 44);

    /// <summary>A fractional number in a list of whole numbers.</summary>
    /// <remarks>The finding offers the nearest whole numbers.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId IntListFloatWhereIntExpected = new(DiagnosticGroup.Values, 45);

    /// <summary>An empty list of whole numbers.</summary>
    /// <remarks>Checked in the tags of <c>aetswg-003-0035</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId IntListEmpty = new(DiagnosticGroup.Values, 46);

    /// <summary>A whole number outside the range of a 32-bit integer.</summary>
    /// <remarks>The range is -2147483648 to 2147483647.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId IntValueOutOfRange = new(DiagnosticGroup.Values, 47);

    /// <summary>A fractional number in a tag that holds a whole number.</summary>
    /// <remarks>The finding offers a whole number in its place.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId IntValueFloatWhereIntExpected = new(DiagnosticGroup.Values, 48);

    /// <summary>A fractional frame number in a movie trigger.</summary>
    /// <remarks>The finding offers a whole number in its place.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId MovieFrameTriggerFloatWhereIntExpected = new(DiagnosticGroup.Values, 49);

    /// <summary>A chance or factor outside 0 to 1.</summary>
    /// <remarks>The finding offers the nearest valid value.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId NormalizedFloatOutOfRange = new(DiagnosticGroup.Values, 50);

    /// <summary>A fractional number in a per-faction entry that holds a whole number.</summary>
    /// <remarks>The finding offers a whole number in its place.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId PerFactionIntMapFloatWhereIntExpected = new(DiagnosticGroup.Values, 51);

    /// <summary>An empty prerequisite expression.</summary>
    /// <remarks>Checked in <c>Required_Special_Structures</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PrerequisiteExpressionEmpty = new(DiagnosticGroup.Values, 52);

    /// <summary>A colour with a fractional component.</summary>
    /// <remarks>The finding offers the nearest whole numbers.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId RgbaValueFloatWhereIntExpected = new(DiagnosticGroup.Values, 53);

    /// <summary>A negative or fractional number in a tag that holds a whole number of zero or more.</summary>
    /// <remarks>The finding offers the nearest valid value.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId UintNegativeOrFractional = new(DiagnosticGroup.Values, 54);

    /// <summary>A spawn probability that is not a number or lies outside 0.0 to 1.0.</summary>
    /// <remarks>Checked in <c>Map_Load_Spawn_Table</c> and <c>Destruction_Survivors</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId UnitSpawnProbabilityInvalid = new(DiagnosticGroup.Values, 55);

    /// <summary>A fractional count in a unit spawn entry.</summary>
    /// <remarks>The finding offers a whole number in its place.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId UnitSpawnTableFloatWhereIntExpected = new(DiagnosticGroup.Values, 56);

    // Dialog command arguments: how many there are, and whether each is a value the command accepts.
    /// <summary>
    ///     A story dialog command that reads an argument from a later line, or finds none before the end of the
    ///     file.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Measured in Forces of Corruption: the game reads a dialog script as one stream of words, and a
    ///         command takes the words after it as its arguments wherever they stand. <c>TEXTCOLOR</c> takes three
    ///         numbers, and a fourth whenever any word follows; every other command takes one word or none. A
    ///         command without its argument on its own line takes the next word, usually the next command, and the
    ///         word after that is read as a command in turn. Such a command is a warning, since the game reads the
    ///         script, but the misreading usually ends in <c>aetswg-002-0016</c>.
    ///     </para>
    ///     <para>
    ///         A file that ends before an argument is an error: the game reads the missing argument through a null
    ///         pointer, which is inferred to crash it. A word too many is read as the next command and reported
    ///         there.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId DialogCommandArity = new(DiagnosticGroup.Values, 57);

    /// <summary>
    ///     A story dialog number, switch, or chapter number that the game reads as a value other than the one
    ///     written.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Measured in Forces of Corruption: the game reads every number of a dialog script with the C
    ///         library's <c>atoi</c>, so it accepts any word, and one that is no number reads as its leading
    ///         digits, or as 0. A switch such as <c>PAUSE</c>'s is on when the lowest byte of that number is not
    ///         zero. The finding names the value the game reads. A count, such as <c>WAIT</c>'s milliseconds, is
    ///         also reported below zero.
    ///     </para>
    ///     <para>
    ///         The shipped scripts write <c>WAIT SPEECH</c> 136 times. The game reads it as <c>WAIT</c> with the
    ///         argument 0, which does not wait: the next command plays at once. No dialog command waits for a
    ///         speech to end, <c>WAIT_SPEECH</c> included, which does nothing.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DialogArgValue = new(DiagnosticGroup.Values, 58);

    // Range rules the engine states about dozens of tags in its own error messages, opted into per
    // tag by validationId rather than carried by a value type.
    /// <summary>A negative value in a tag the game requires to be zero or more.</summary>
    /// <remarks>
    ///     The game states the rule in its own load-time check, for tags such as <c>Damage_Absorb_Amount</c> and
    ///     <c>Charging_Time_In_Seconds</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ValueMustBeNonNegative = new(DiagnosticGroup.Values, 59);

    /// <summary>A value of zero or less in a tag the game requires to be greater than zero.</summary>
    /// <remarks>
    ///     The game states the rule in its own load-time check, for tags such as <c>Damage_Radius</c> and
    ///     <c>Berserker_Damage</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ValueMustBePositive = new(DiagnosticGroup.Values, 60);

    /// <summary>A bonus percentage of -1.0 or less, which the game rejects.</summary>
    /// <remarks>
    ///     Checked in the eight <c>*_Bonus_Percentage</c> tags, such as <c>Health_Bonus_Percentage</c>. The value
    ///     is added to 1.0 as a multiplier, so -1.0 cancels the stat. A negative value above -1.0 is a valid
    ///     penalty.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId BonusPercentageTooLow = new(DiagnosticGroup.Values, 61);

    // Each range rule gets its own id rather than sharing one: a suppression targets an id, and a
    // shared one would mean silencing an angle check also silences a fraction check.
    /// <summary>An angle outside 0 to 180 degrees.</summary>
    /// <remarks>
    ///     Checked in <c>Max_Projectile_Redirection_Angle_In_Degrees</c>, which is measured from the
    ///     incoming heading, so 180 is a full reversal.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId AngleOutsideHalfTurn = new(DiagnosticGroup.Values, 62);

    /// <summary>An arc outside 0 to 360 degrees.</summary>
    /// <remarks>Checked in <c>Reaction_Arc_In_Degrees</c>. An arc is a width, so 360 means all round.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId AngleOutsideFullTurn = new(DiagnosticGroup.Values, 63);

    /// <summary>A modifier outside -1.0 to 0.0.</summary>
    /// <remarks>
    ///     Checked in <c>Min_Income_Modifier</c>: -1.0 removes the income entirely and 0.0 leaves it
    ///     untouched.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId NegativeFractionOutOfRange = new(DiagnosticGroup.Values, 64);

    /// <summary>A fraction below 0.0, or of 1.0 or more.</summary>
    /// <remarks>
    ///     Checked in <c>Retreat_Loss_Mitigation</c>, and in <c>Time_Reduction_Percentage</c> where its
    ///     owner tests both bounds. The value is subtracted from something, so 1.0 would remove it
    ///     entirely.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId FractionNotBelowOne = new(DiagnosticGroup.Values, 65);

    /// <summary>A value of 1.0 or more where the game requires less than 1.0.</summary>
    /// <remarks>
    ///     Checked in <c>Price_Reduction_Percentage</c> and <c>Defense_Bonus_Percentage</c>, and in
    ///     <c>Time_Reduction_Percentage</c> where its owner tests only the upper bound.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ValueNotBelowOne = new(DiagnosticGroup.Values, 66);

    /// <summary>A curve with fewer than two control points.</summary>
    /// <remarks>
    ///     Each point is a pair of numbers, so a curve needs at least four numbers. A single point gives the game
    ///     nothing to interpolate between. Checked in the curves and cost modifiers, such as
    ///     <c>Cost_Mod_By_Base_Level</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId CurveNeedsTwoControlPoints = new(DiagnosticGroup.Values, 67);

    // Its own id rather than sharing BonusPercentageTooLow: that rule excludes -1.0 and this one allows
    // it, so a suppression aimed at one must not silence the other.

    /// <summary>A value below -1.0 where the game allows -1.0 itself.</summary>
    /// <remarks>Checked in <c>Percentage_Income_Modifier</c>, where -1.0 is a total loss of income.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ValueBelowNegativeOne = new(DiagnosticGroup.Values, 68);

    // Its own id rather than a shared minimum: the bound is a unit of time rather than a fraction, and
    // it applies to one owner of a tag name three types share.

    /// <summary>A duration below one second, which the game raises to one second.</summary>
    /// <remarks>
    ///     Checked in <c>Duration_In_Secs</c> of a shield leech ability. A half-second duration runs for a full
    ///     second while the file still says half.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DurationBelowOneSecond = new(DiagnosticGroup.Values, 69);

    // Its own id rather than a range rule's, because the engine only checks it while both split flags
    // are on - a value the engine never reads is not a defect.

    /// <summary>The owner's share of a split income below 0, or of 1 or more.</summary>
    /// <remarks>
    ///     Checked in <c>Owner_Income_Percentage</c> only while <c>Split_Favors_Owner</c> and
    ///     <c>Split_Income_With_Allies</c> are both on; otherwise the game never reads it. The game clamps the
    ///     value to 0.0 or 0.99, and the finding offers that value.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId OwnerIncomeShareOutOfRange = new(DiagnosticGroup.Values, 70);

    // One id for all three checks, because the engine discards the same thing whichever fails.

    /// <summary>
    ///     A per-tech-level respawn table the game refuses - wrong length, a negative entry, or a zero among
    ///     non-zeros.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Checked in <c>Min_Respawn_Times</c>, <c>Max_Respawn_Times</c>,
    ///         <c>Min_Respawn_Time_Per_Tech_Level</c>, and <c>Max_Respawn_Time_Per_Tech_Level</c>.
    ///     </para>
    ///     <para>
    ///         Any failed check makes the game discard the minimum and maximum lists together, so the ability loses
    ///         its respawn feature. Zero in every entry switches the feature off; a zero among other values is
    ///         refused.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId RespawnTimeList = new(DiagnosticGroup.Values, 71);

    // Its own id, and one nobody should suppress lightly - unlike every other rule here, the
    // consequence is not a silent behaviour change but a game that will not load.

    /// <summary>Text longer than the fixed buffer the game copies it into, so the game does not start.</summary>
    /// <remarks>
    ///     The game copies an object's name into a buffer of 128 bytes, and the value of a list-type tag into one
    ///     of 65,536 bytes, without checking the length. Text that does not fit corrupts memory while the game loads.
    ///     The finding counts in characters, which differ from bytes for text outside ASCII.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId EngineTextLimit = new(DiagnosticGroup.Values, 72);

    // Its own id so it can be silenced on its own without also silencing EngineTextLimit, which
    // reports a game that will not load.

    /// <summary>Text within a tenth of the game's fixed buffer, still inside it.</summary>
    /// <remarks>
    ///     The game's text limits are reached a little at a time, by another list entry or a longer name, so the
    ///     warning comes while there is still room. Text over the limit is <c>aetswg-003-0072</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId EngineTextLimitApproaching = new(DiagnosticGroup.Values, 73);

    /// <summary>
    ///     No longer raised since 0.6.0. It required <c>Damage_Default</c> first in <c>Damage_Types</c> and
    ///     <c>Armor_Default</c> first in <c>Armor_Types</c>, claiming that a lookup that misses falls back to entry
    ///     0. Measured in the game, a lookup that misses finds no row and the damage is not modified; the default
    ///     names are looked up by name wherever they stand. A default name the list lacks is <c>aetswg-011-0019</c>
    ///     or <c>aetswg-011-0021</c>. A suppression naming this ID now silences nothing.
    /// </summary>
    [Obsolete("Retired in 0.6.0: no lookup falls back to entry 0. See ArmorDefaultNotListed. Never reuse the number.")]
    public static readonly DiagnosticId RequiredFirstListEntry = new(DiagnosticGroup.Values, 74);

    // Its own id rather than sharing AngleOutsideFullTurn: that rule admits zero and this one cannot,
    // because the engine asserts the cone is strictly greater than it.

    /// <summary>A weapon hardpoint's fire cone of zero or less, or wider than a full turn.</summary>
    /// <remarks>
    ///     <para>
    ///         Checked in <c>Fire_Cone_Width</c> and <c>Fire_Cone_Height</c>. Measured: the game asserts both are
    ///         greater than zero for every weapon hardpoint, and at zero a hardpoint without a turret rejects every
    ///         bearing off dead centre.
    ///     </para>
    ///     <para>
    ///         Inferred: a cone wider than 360 degrees does nothing more than 360, since the deviation it is
    ///         compared against never exceeds 180.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId FireConeOutsideFullTurn = new(DiagnosticGroup.Values, 75);

    // Rare by design: nearly every tag is case-insensitive, and the exceptions are the ones with a
    // hand-rolled parser.

    /// <summary>A tag spelt in a letter case the game does not accept for it.</summary>
    /// <remarks>
    ///     The game reads nearly every tag in any letter case. <c>Active_Plot</c> in a plot manifest is matched
    ///     letter by letter: spelt any other way, the plot loads suspended and never starts. The finding names the
    ///     exact spelling and offers to write it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId CaseSensitiveTag = new(DiagnosticGroup.Structure, 13);

    // ── Assets ──
    /// <summary>An audio sample name that resolves to no file.</summary>
    /// <remarks>
    ///     Each name of a sample list, such as <c>Samples</c> or <c>Files</c>, is looked up as written in the
    ///     project, its dependencies, and the game files. A name that is no <c>.wav</c> or <c>.mp3</c> is
    ///     <c>aetswg-004-0002</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId AudioFileExistence = new(DiagnosticGroup.Assets, 1);

    /// <summary>An audio sample name that is no <c>.wav</c> or <c>.mp3</c>.</summary>
    /// <remarks>
    ///     Each name of a sample list is checked on its own, and the finding marks that name.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId AudioFileFormat = new(DiagnosticGroup.Assets, 2);

    /// <summary>
    ///     A hardpoint reticle entry that is not a hardpoint type and a texture name separated by a comma.
    /// </summary>
    /// <remarks>
    ///     Used by the hardpoint target reticle tags of the game constants, such as
    ///     <c>HardPoint_Target_Reticle_Enemy_Texture</c>: <c>HARD_POINT_ENGINE, I_Hard_Point_Reticle_Engines</c>.
    ///     The entry is split at its first comma, and both parts are required.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId HardPointTypeToTextureMap = new(DiagnosticGroup.Assets, 3);

    /// <summary>A localised texture entry that is not a language and a texture name separated by a comma.</summary>
    /// <remarks>
    ///     Used by <c>Localized_Splash_Screen</c> and <c>Localized_Menu_Overlay</c> in the game constants:
    ///     <c>GERMAN, Splash_german.TGA</c>. The entry is split at its first comma, and both parts are required.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LocalisationToTextureMap = new(DiagnosticGroup.Assets, 4);

    /// <summary>A tactical map name that resolves to no file.</summary>
    /// <remarks>
    ///     <para>
    ///         Looked up as written in the project, its dependencies, and the game files, for tags such as
    ///         <c>Space_Tactical_Map</c> and <c>Land_Tactical_Map</c>.
    ///     </para>
    ///     <para>
    ///         An error: measured in the 2018 build, the load fails when the map does not open. The default maps
    ///         stand in for an empty name only.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId MapFileExistence = new(DiagnosticGroup.Assets, 5);

    /// <summary>A tactical map name that is no <c>.ted</c>.</summary>
    /// <remarks>
    ///     Each name of a map list, such as <c>Quickmatch_Map_Exclusion_List</c>, is checked on its own; a trailing
    ///     comma adds no name.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId MapFileFormat = new(DiagnosticGroup.Assets, 6);

    /// <summary>A model name that resolves to no file, as written or as the <c>.alo</c> of its stem.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured in the game: the model loader opens the name under <c>Data/Art/Models</c> as written, then
    ///         the part of its file name up to the first dot with <c>.alo</c> appended. When neither exists, no
    ///         model is loaded, and the game reports nothing. The finding lists the second name as also checked.
    ///     </para>
    ///     <para>
    ///         An animation override tag is not checked here: the game reads only its name (<c>aetswg-004-0024</c>
    ///         to <c>aetswg-004-0027</c>).
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ModelFileExistence = new(DiagnosticGroup.Assets, 7);

    /// <summary>A model name that is no <c>.alo</c>, which the game loads as the <c>.alo</c> of its stem.</summary>
    /// <remarks>
    ///     Measured in the game: the model loader opens the name as written, and when no such file exists, the part
    ///     of its file name up to the first dot with <c>.alo</c> appended. <c>NI_EWOK</c> loads <c>NI_EWOK.alo</c>.
    ///     A warning, since the name does not say which file is loaded. The second attempt opens the file in the
    ///     folder of the last model loaded, inferred to be <c>Data/Art/Models</c>. Whether that file exists is
    ///     <c>aetswg-004-0007</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ModelFileFormat = new(DiagnosticGroup.Assets, 8);

    /// <summary>A texture name that resolves to no file and no mega texture entry.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured in the game: the name as written is opened, then the part of its file name up to the first
    ///         dot with <c>.dds</c> appended, and nothing else is tried. A missing <c>.dds</c> never reaches the
    ///         <c>.tga</c> of the same stem, and the finding says so when one exists. GUI art such as unit icons
    ///         also resolves from an entry of a mega texture.
    ///     </para>
    ///     <para>
    ///         In a list, the filler <c>NOT_USED</c> marks a slot with no icon and is no name.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId TextureFileExistence = new(DiagnosticGroup.Assets, 9);

    /// <summary>A texture name that is no <c>.dds</c>, <c>.tga</c>, or <c>.png</c>.</summary>
    /// <remarks>
    ///     These are the formats the texture lookup records. Each name of a texture list is checked on its own, and
    ///     the slot filler <c>NOT_USED</c> is no name.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId TextureFileFormat = new(DiagnosticGroup.Assets, 10);

    /// <summary>
    ///     An <c>Icon_Name</c> whose art exists as a source image but is missing from the project's mega texture.
    /// </summary>
    /// <remarks>
    ///     The art is drawn, but the mega texture has not been rebuilt since. Reported only when the project ships
    ///     a mega texture. Kept apart from <c>aetswg-004-0009</c>, a texture that resolves to no file, since the
    ///     fix is a repack.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId IconAwaitingRepack = new(DiagnosticGroup.Assets, 11);

    /// <summary>A texture named inside a model that resolves to no file.</summary>
    /// <remarks>
    ///     <para>
    ///         Reported on the tag that names the model, the one place in the XML a model's own textures show. The
    ///         fix is made in the model. The texture is looked up as an XML texture name is, through the game's
    ///         texture lookup.
    ///     </para>
    ///     <para>
    ///         A model that does not resolve is <c>aetswg-004-0007</c>, and its textures are not checked. Neither
    ///         are the textures of an animation override's model, which the game does not load.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ModelTextureExistence = new(DiagnosticGroup.Assets, 12);

    /// <summary>
    ///     A model item of a slotted value, such as a <c>Land_Terrain_Model_Mapping</c> pair, that resolves to no
    ///     file.
    /// </summary>
    /// <remarks>
    ///     Looked up as a whole model tag is: as written, then as the <c>.alo</c> of its stem. Other asset items
    ///     report <c>aetswg-004-0015</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId TupleSlotModelFileExistence = new(DiagnosticGroup.Assets, 13);

    /// <summary>
    ///     A model item of a slotted value that is no <c>.alo</c>, which the game loads as the <c>.alo</c> of its
    ///     stem.
    /// </summary>
    /// <remarks>
    ///     As <c>aetswg-004-0008</c> for a whole model tag. Reported only when that <c>.alo</c> exists; when it
    ///     does not, the item is <c>aetswg-004-0013</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId TupleSlotModelFileFormat = new(DiagnosticGroup.Assets, 14);

    /// <summary>A texture, audio, or map item of a slotted value that resolves to no file.</summary>
    /// <remarks>
    ///     The level follows what a missing file of that kind costs a whole tag: a map is an error, a texture or a
    ///     sample a warning. Models report <c>aetswg-004-0013</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId TupleSlotAssetFileExistence = new(DiagnosticGroup.Assets, 15);

    /// <summary>A game object's <c>Lua_Script</c> naming a script the game does not find.</summary>
    /// <remarks>
    ///     Looked up as the game looks up a script: the name as written, as <c>.lua</c> or <c>.lc</c>, in the game
    ///     folder and the script directories the game searches. The object runs without a script. A story plot
    ///     manifest's <c>Lua_Script</c> is not checked here.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaScriptExistence = new(DiagnosticGroup.Assets, 16);

    /// <summary>A <c>Lua_Script</c> name with a backslash.</summary>
    /// <remarks>
    ///     The name is loaded from inside a Lua string literal, where a backslash starts an escape, so the path
    ///     never reaches the file system as written. A forward slash separates folders.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaScriptBackslash = new(DiagnosticGroup.Assets, 17);

    /// <summary>A <c>Lua_Script</c> name with a <c>..</c> segment.</summary>
    /// <remarks>
    ///     The segment resolves for a loose file on Windows only; an archive lookup keeps it and never finds the
    ///     file.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaScriptParentPath = new(DiagnosticGroup.Assets, 18);

    /// <summary>A <c>Lua_Script</c> name ending in <c>.lua</c> or <c>.lc</c>.</summary>
    /// <remarks>
    ///     The game appends the extension itself, so the name with its extension finds no file.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaScriptExtension = new(DiagnosticGroup.Assets, 19);

    /// <summary>
    ///     A game object's <c>Lua_Script</c> that loads from a script directory other than
    ///     <c>Data/Scripts/GameObject</c>.
    /// </summary>
    /// <remarks>
    ///     The game loads the first match in its search order, and <c>Library</c> comes before <c>GameObject</c>: a
    ///     <c>Library</c> script of the same name shadows the <c>GameObject</c> one, and the finding names both.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaScriptOutsideGameObject = new(DiagnosticGroup.Assets, 20);

    // #292.
    // #292.
    // #292.
    /// <summary>A texture that a model or particle system names by a path.</summary>
    /// <remarks>
    ///     Measured in the game: the texture loader keeps the part after the last backslash and looks that up in
    ///     its texture directories, so the texture resolves. The shipped particle systems carry such paths from the
    ///     art machine, such as <c>C:\Projects\Starwars\Art\Textures\Game\p_particle_master.tga</c>. Reported on
    ///     the tag that names the model.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId ModelTextureNamedByPath = new(DiagnosticGroup.Assets, 21);

    // #420.
    // #420.
    // #420.
    /// <summary>A texture name that resolves to a PNG file.</summary>
    /// <remarks>
    ///     The game loads it: its texture loader decides the format by the file's content, and PNG is one it
    ///     decodes. Information only, recommending DDS, the format the game is built around.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId TextureIsPng = new(DiagnosticGroup.Assets, 22);

    // #420. Emulate, then warn: the lookup below is the game's.
    // #420. Emulate, then warn: the lookup below is the game's.
    // #420. Emulate, then warn: the lookup below is the game's.
    /// <summary>
    ///     A texture name that opens a lower layer's file while a higher layer ships the <c>.dds</c> of its stem.
    /// </summary>
    /// <remarks>
    ///     Measured in the game: the name as written is looked for through the whole file system - mod folders,
    ///     loose files, archives - before the <c>.dds</c> is tried anywhere. A mod's <c>.dds</c> replacing a
    ///     texture the game or a dependency ships as <c>.tga</c> is therefore never opened for a name that says
    ///     <c>.tga</c>. Nothing in the files says why the replacement does not show.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId TextureDdsNotReached = new(DiagnosticGroup.Assets, 23);

    /// <summary>An animation override naming a model that resolves to no file, while its animations exist.</summary>
    /// <remarks>
    ///     Measured in the game: <c>Land_Model_Anim_Override_Name</c> and <c>Space_Model_Anim_Override_Name</c> are
    ///     read for their base name alone, and the model they name is never loaded. The animations still play, so a
    ///     warning: the tag reads as a model name, and that model is not there.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId AnimationOverrideModelMissing = new(DiagnosticGroup.Assets, 24);

    /// <summary>An animation override whose name finds no animation file, so the object plays none.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured in the game: with an override set, the animations are
    ///         <c>&lt;name&gt;_&lt;TYPE&gt;_&lt;NN&gt;.ala</c> in the folder of the object's own model, for each of
    ///         the game's 119 animation types, such as <c>IDLE</c> and <c>MOVE</c>. Takes are counted from
    ///         <c>00</c> up to the first missing one. The object's own model's animations are not tried. When no
    ///         type has a take <c>00</c>, the object plays no animation.
    ///     </para>
    ///     <para>
    ///         A clip of another type name, such as <c>_TRANSITION_</c>, or of a longer model name, such as
    ///         <c>NI_EWOK_B_</c> for <c>NI_EWOK</c>, is not loaded this way.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId AnimationOverrideNoClips = new(DiagnosticGroup.Assets, 25);

    /// <summary>
    ///     An animation override naming neither a model nor any animation file, so the object plays none.
    /// </summary>
    /// <remarks>
    ///     The two findings of <c>aetswg-004-0024</c> and <c>aetswg-004-0025</c> in one: most likely a misspelt
    ///     name.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId AnimationOverrideNothing = new(DiagnosticGroup.Assets, 26);

    /// <summary>Animations of an override that do not fit the object's own model.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured in the game: an animation drives the model's bones by position, its first track the bone
    ///         after the root, and no bone name is compared. An animation whose track names another bone than the
    ///         model has at that position moves the model's bone at that position anyway. One that moves fewer
    ///         bones than the model has is read past its last track, unchecked; what that shows is not measured.
    ///         Tracks past the model's last bone are never read and are not reported.
    ///     </para>
    ///     <para>
    ///         Checked only where both the model's bones and the animation files can be read. Every shipped
    ///         override fits.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId AnimationOverrideSkeletonMismatch = new(DiagnosticGroup.Assets, 27);

    // ── Localisation ──
    // The game's display of a missing key is the maintainer's account, not measured here: the key
    // itself since the second-to-last patch, MISSING before it.
    /// <summary>A localisation key that no loaded text table holds.</summary>
    /// <remarks>
    ///     <para>
    ///         Reported for a tag that names one key, such as <c>Defeat_Text</c>, for the key argument of the Lua
    ///         functions <c>Game_Message</c>, <c>Add_Objective</c>, <c>GUI_Component_Text</c>, and
    ///         <c>StoryEvent.Add_Dialog_Text</c>, and for a story dialog command's text argument.
    ///     </para>
    ///     <para>
    ///         The key is looked up in the game's text tables and those of the project and its dependencies. It is
    ///         matched exactly, letter case included: the game addresses an entry by a checksum of its key's bytes,
    ///         so <c>TEXT_A</c> and <c>text_a</c> are two entries. Credits files are not read for this, since only
    ///         the end credits use their keys. In XML, the finding offers to create the key.
    ///     </para>
    ///     <para>
    ///         The game shows a missing key on screen as written, in place of its text. Releases before the
    ///         second-to-last patch showed <c>MISSING</c> instead.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LocalisationKeyExistence = new(DiagnosticGroup.Localisation, 1);

    /// <summary>A key of a localisation key list that no loaded text table holds.</summary>
    /// <remarks>
    ///     Reported for each key of a list, such as <c>Encyclopedia_Text</c> or <c>Tooltip_Text</c>, and marked
    ///     where it stands in the list. Looked up as <c>aetswg-005-0001</c> looks up a single key.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LocalisationKeyListExistence = new(DiagnosticGroup.Localisation, 2);

    // ── Structure ──
    /// <summary>A story event type the schema marks deprecated.</summary>
    /// <remarks>Reported on the <c>Event_Type</c> of a story event.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DeprecatedEventType = new(DiagnosticGroup.Structure, 1);

    /// <summary>A tag the schema marks deprecated.</summary>
    /// <remarks>
    ///     Where the schema's description of the tag gives the reason, the finding carries it after
    ///     the tag's name.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DeprecatedTag = new(DiagnosticGroup.Structure, 2);

    /// <summary>A remark the schema keeps on a story event type, shown on the event.</summary>
    /// <remarks>
    ///     A hint carrying the schema's own words. A deprecated event type is <c>aetswg-006-0001</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Hint)]
    public static readonly DiagnosticId EventTypeNotes = new(DiagnosticGroup.Structure, 3);

    /// <summary>A remark the schema keeps on a story event or reward parameter, shown on its value.</summary>
    /// <remarks>
    ///     A hint carrying the schema's own words. An empty parameter shows none. Remarks on the enum member the
    ///     value names are <c>aetswg-006-0014</c> to <c>aetswg-006-0016</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Hint)]
    public static readonly DiagnosticId StoryParamNotes = new(DiagnosticGroup.Structure, 4);

    /// <summary>A name that matches an object of another type than its place expects.</summary>
    /// <remarks>
    ///     <para>
    ///         Reported in XML, in Lua, and in story dialog scripts. A place that accepts any game object accepts
    ///         every type, and one that expects a special ability accepts every concrete ability type.
    ///     </para>
    ///     <para>
    ///         Other places expect a kind, such as a planet or a hero. An object is of a kind by what it holds;
    ///         where the kind is defined by behaviours, the finding names them. A name that matches no object is
    ///         <c>aetswg-001-0021</c>.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId TypeMismatch = new(DiagnosticGroup.Structure, 5);

    /// <summary>A tag that takes one value, written more than once in one object.</summary>
    /// <remarks>
    ///     The game keeps the last occurrence with a value, so the others are dead text and are shown faded. Every
    ///     occurrence offers to remove the ones the game ignores. An empty or <c>TBD</c> occurrence after a value
    ///     is <c>aetswg-006-0018</c> instead.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId XmlDuplicateTag = new(DiagnosticGroup.Structure, 6);

    /// <summary>A remark the schema keeps on a tag, shown on the tag.</summary>
    /// <remarks>
    ///     A hint carrying the schema's own words.
    ///     A deprecated tag is <c>aetswg-006-0002</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Hint)]
    public static readonly DiagnosticId XmlNotes = new(DiagnosticGroup.Structure, 7);

    /// <summary>
    ///     No longer raised since 0.5.0. It was the single always-Error diagnostic of
    ///     the strict XML pass; the game's own reader now decides, and the findings carry one id per
    ///     category: file-level read errors in the Syntax group from <see cref="XmlMissingDeclaration" />,
    ///     the rest in <see cref="DiagnosticGroup.XmlStrictness" />. A suppression naming this id
    ///     now silences nothing, which is harmless; reusing it would silence the wrong thing.
    /// </summary>
    [Obsolete(
        "Deprecated since 0.5.0: no longer emitted. Structural findings carry per-category ids (Syntax 3001-3009, XML strictness 1-6). Never reuse the number.")]
    public static readonly DiagnosticId XmlStructure = new(DiagnosticGroup.Structure, 8);

    // Notes carried by an enum VALUE that a file names. New in schema 2.0.0: until then only a
    // hardcoded-set value could say anything about itself, so an enum member the engine ignores had
    // nowhere to say so. One id per kind, because suppressing "this is a rare value" must not also
    // suppress "this value does nothing"; the existing tag and event-type ids are untouched, so no
    // suppression anyone has already written changes meaning.
    // Appended after 13, the highest this group had used. The group's members are written in
    // feature-area blocks rather than in numeric order, so the next free number is not the one
    // below the next declaration - DiagnosticIdCatalogueTest is what catches a collision.
    /// <summary>An enum member the schema marks deprecated.</summary>
    /// <remarks>
    ///     Reported where a tag names enum members by name and where a story event or reward
    ///     parameter names one, on the member itself.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId EnumValueDeprecated = new(DiagnosticGroup.Structure, 14);

    /// <summary>A story parameter value the schema documents but marks as not verified against the game.</summary>
    /// <remarks>The value may not work in the game. Information, since nothing is known to be wrong with it.</remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId EnumValueUntested = new(DiagnosticGroup.Structure, 15);

    /// <summary>A remark the schema keeps on the enum member a story parameter names, shown on the value.</summary>
    /// <remarks>
    ///     A hint carrying the schema's own words. A member the game accepts but ignores is <c>aetswg-011-0006</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Hint)]
    public static readonly DiagnosticId EnumValueNotes = new(DiagnosticGroup.Structure, 16);

    // Lua imports. Structure rather than a Lua-specific group: the group says what kind of problem
    // was reported, not which language reported it.

    /// <summary>
    ///     A <c>require</c> whose file another <c>require</c> of the script already brings in through
    ///     the files it requires.
    /// </summary>
    /// <remarks>
    ///     The finding names the <c>require</c> that covers it and offers to remove this one. Only the
    ///     same spelling counts: under another spelling the game runs the file again, which is
    ///     <c>aetswg-006-0023</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaRedundantRequire = new(DiagnosticGroup.Structure, 9);

    /// <summary>A <c>require</c> of a file the script already requires under the same name.</summary>
    /// <remarks>
    ///     The finding names the line of the first one and offers to remove this one. A second
    ///     <c>require</c> under another spelling runs the file again and is <c>aetswg-006-0023</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaDuplicateRequire = new(DiagnosticGroup.Structure, 10);

    // The two Lua import findings that carried no id, so they showed no code and could not be
    // suppressed. Appended after 18, the highest this group had used.

    /// <summary>A global the script uses from a library or dependency file it does not require.</summary>
    /// <remarks>
    ///     A file the script requires counts with every file it requires in turn. Names the game itself provides
    ///     are never reported, nor names the script defines or a required file assigns in a function, nor a name
    ///     the script only uses after checking for it, as in <c>if Definitions then Definitions() end</c>. Where
    ///     the script loads a library only the game holds, that library may load any file the game ships, so no
    ///     name of a project's copy of such a file is reported. Each name is reported once, and the finding names
    ///     the file that defines it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaGlobalNotRequired = new(DiagnosticGroup.Structure, 19);

    /// <summary>A <c>require</c> of a file that requires the script back, directly or through other files.</summary>
    /// <remarks>Every script in the cycle reports its own <c>require</c> that leads back to it.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaCyclicRequire = new(DiagnosticGroup.Structure, 20);

    // Two more that carried no id, missed when 19 and 20 were added: the coverage check skipped
    // every diagnostic built as an argument.

    /// <summary>A <c>require</c> no global the script uses needs.</summary>
    /// <remarks>
    ///     A used global counts for the <c>require</c> that reaches a file defining it in the fewest
    ///     steps, the file required counting as one step and each file it requires in turn as one more,
    ///     and for each of them on a tie. A hint, since the file may be required for what it does when
    ///     it runs. A function the game calls by name in a script of that kind counts as used, as does
    ///     one a string names and a global a required file takes without requiring its file. A
    ///     <c>require</c> whose value the script uses is never reported, nor one that loads a library
    ///     the project does not contain while a name in use may come from there.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Hint)]
    public static readonly DiagnosticId LuaUnusedRequire = new(DiagnosticGroup.Structure, 21);

    /// <summary>
    ///     A global function that replaces one of the same name from a required file, without
    ///     <c>---@Override</c> to say that is meant.
    /// </summary>
    /// <remarks>
    ///     Only functions from library and dependency files count. A <c>---@Override</c> comment
    ///     above the function marks the replacement as intended and ends the finding.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaRequiredGlobalOverridden = new(DiagnosticGroup.Structure, 22);

    /// <summary>A file that the script's require chain requires under two spellings, so the game runs it twice.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured: the game remembers a required file under its name exactly as written, but
    ///         finds the file without regard to letter case. <c>require("PGCommands")</c> and
    ///         <c>require("pgcommands")</c> therefore run one file twice in the same script, which
    ///         resets whatever the file sets up when it runs and restores any of its functions the
    ///         script has replaced since.
    ///     </para>
    ///     <para>
    ///         Reported on each require of the script itself whose file the chain also reaches under
    ///         another spelling. A chain through a script the game ships is followed only where the
    ///         project holds a copy of it.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaRequiredUnderTwoSpellings = new(DiagnosticGroup.Structure, 23);

    /// <summary>A story dialog command the schema documents but marks as not verified against the game.</summary>
    /// <remarks>The command may not work in the game.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DialogUntestedCommand = new(DiagnosticGroup.Structure, 11);

    // Its own id rather than a variant of TypeMismatch: this one has to be silenceable on its own. A
    // mod may carry tags meant for an external tool, and the shipped data itself is full of them -
    // 458 distinct dead names over 3800 occurrences across foc/ and eaw/. Warning rather than error:
    // being unknown to the schema is weaker evidence than being unknown to the engine.

    /// <summary>
    ///     An element written where a tag belongs, under a name the schema has no tag for, so the game reads and
    ///     discards it.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Where a known tag of the object is spelt nearly the same, the finding names it.
    ///     </para>
    ///     <para>
    ///         The shipped game's own files hold many such tags, and a mod may carry tags meant for another tool,
    ///         so the rule is a warning with its own ID to suppress.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId UnknownTag = new(DiagnosticGroup.Structure, 12);

    // Appended after 16, the highest this group had used - the members are written in feature-area
    // blocks rather than in numeric order, so the next free number is not the one below the next
    // declaration.

    /// <summary>An XML file in the workspace that no registry names, so the game never opens it.</summary>
    /// <remarks>
    ///     A file is read when a metafile or another registry of the project or the game lists it. A file under a
    ///     directory the game reads whole is exempt. The file itself may be valid.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId UnregisteredXmlFile = new(DiagnosticGroup.Structure, 17);

    /// <summary>
    ///     A tag occurrence the game maps no value from - empty, or exactly <c>TBD</c> - where an
    ///     earlier occurrence or the variant base already supplies one.
    /// </summary>
    /// <remarks>
    ///     The earlier or inherited value stays: an empty occurrence does not clear it. The finding
    ///     names the value that stays and shows the occurrence faded.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId XmlEmptyRepeatedTag = new(DiagnosticGroup.Structure, 18);

    /// <summary>A story dialog chapter defined again in its script, whose other definition the game plays.</summary>
    /// <remarks>
    ///     Measured in Forces of Corruption: the game keeps every chapter it reads, a duplicate number included. To
    ///     play chapter n it takes the chapter at position n of the script, counted from 0, when that one is
    ///     numbered n, and otherwise the last chapter numbered n. Reported on every definition that is never
    ///     played; the finding names the line of the one that is.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DialogChapterNeverPlayed = new(DiagnosticGroup.Structure, 24);

    // ── CrossTag ──
    /// <summary>A game object's <c>Damage</c> of zero or less, which keeps the AI from using the object.</summary>
    /// <remarks>
    ///     The schema records <c>Damage</c> as a leftover tag that has to be greater than zero for the AI to use
    ///     the unit. An object without the tag is not reported.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DamageNonzero = new(DiagnosticGroup.CrossTag, 1);

    /// <summary>A <c>|</c> in a list of names whose tag does not read it as OR.</summary>
    /// <remarks>
    ///     Only tags made for prerequisite expressions, such as <c>Required_Special_Structures</c>, read <c>|</c>
    ///     as OR. Everywhere else it separates names like a comma, so every name listed is required. The finding
    ///     offers to write the list with commas.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId DisallowedOrOperator = new(DiagnosticGroup.CrossTag, 2);

    /// <summary>A hardpoint that enables an ability its owning object does not have.</summary>
    /// <remarks>
    ///     The ability named in <c>Special_Ability_Name</c> has to be declared on the hardpoint's owning object, or
    ///     on an object that one inherits from, or the ability never fires. The finding says whether no object
    ///     declares the ability or another object does.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId HardpointAbilityNotOnOwner = new(DiagnosticGroup.CrossTag, 3);

    /// <summary>A hardpoint naming a bone that its owner's model does not have.</summary>
    /// <remarks>
    ///     The bones are read from the model file. <c>Collision_Mesh</c> may also name a mesh, of the owner's model
    ///     or of the model the hardpoint attaches, and the finding offers a mesh of a similar name where there is
    ///     one. A warning, since a model read only in part would report bones that exist.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId HardpointBoneNotOnModel = new(DiagnosticGroup.CrossTag, 4);

    /// <summary>A destroyable hardpoint with no <c>Attachment_Bone</c>.</summary>
    /// <remarks>
    ///     Without the bone the game cannot attach the hardpoint to the model, so the hardpoint can never be shot
    ///     off although <c>Is_Destroyable</c> says it can. Checked without the model file.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId HardpointMissingAttachmentBone = new(DiagnosticGroup.CrossTag, 5);

    /// <summary>
    ///     A model whose bones could not be read, so the bones that hardpoints name on it are not checked.
    /// </summary>
    /// <remarks>
    ///     The model may be missing, unreadable, or of a model file version the server does not read. Reported so
    ///     that an unchecked bone is not taken for a checked one.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId HardpointModelBonesUnavailable = new(DiagnosticGroup.CrossTag, 6);

    /// <summary>
    ///     No longer raised: it was the fallback of the autoresolve exclusion check, whose every
    ///     finding carries its own ID. Kept so that a suppression naming it stays inert.
    /// </summary>
    [Obsolete("No longer emitted. Never reuse the number.")]
    public static readonly DiagnosticId PlanetModeExclusionList = new(DiagnosticGroup.CrossTag, 7);

    /// <summary>A squadron whose number of <c>Squadron_Offsets</c> differs from its number of units.</summary>
    /// <remarks>
    ///     Each unit in <c>Squadron_Units</c> takes one offset. A squadron with no <c>Squadron_Offsets</c> is not
    ///     reported, as shipped squadrons also have none. The finding says how many offsets to add or remove and
    ///     offers to do it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId SquadronOffsetsMismatch = new(DiagnosticGroup.CrossTag, 8);

    /// <summary>An autoresolve exclusion whose last planet has no mode after it.</summary>
    /// <remarks>
    ///     <c>Autoresolve_Exclusion_Locations</c> is a flat list of planets each followed by its mode,
    ///     so an odd number of items leaves the last planet without one. The finding is on that
    ///     planet. A mode that is neither <c>land</c> nor <c>space</c> is <c>aetswg-002-0015</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PlanetModeMissingMode = new(DiagnosticGroup.CrossTag, 9);

    // 11, not 10: DamageStageNotOnModel already holds 10, further down this file.

    /// <summary>A damage absorb ability whose percentage and amount leave it absorbing nothing.</summary>
    /// <remarks>
    ///     The amount absorbed is the damage times <c>Damage_Absorb_Percentage</c> plus
    ///     <c>Damage_Absorb_Amount</c>, so one of the two has to be other than zero. The finding names
    ///     the tag to set.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DamageAbsorbsNothing = new(DiagnosticGroup.CrossTag, 11);

    /// <summary>
    ///     A faction's standalone special weapon that names an object with neither the
    ///     <c>SPECIAL_WEAPON</c> nor the <c>LOBBING_SUPERWEAPON</c> behaviour.
    /// </summary>
    /// <remarks>
    ///     Checked in <c>Standalone_Space_Maps_Special_Weapon_A</c>. The game registers the weapon only
    ///     when the object has one of the two behaviours, and otherwise leaves the faction without it
    ///     in a standalone battle, saying nothing. A name that matches no object is
    ///     <c>aetswg-001-0021</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId SpecialWeaponBehavior = new(DiagnosticGroup.CrossTag, 12);

    /// <summary>A vehicle thief's clone without the <c>EJECT_VEHICLE_THIEF</c> ability.</summary>
    /// <remarks>
    ///     Checked in <c>Vehicle_Thief_Inside_Clone</c>. The game lets the thief out of the stolen vehicle only
    ///     through that ability. A clone keeping <c>GARRISON_VEHICLE</c> is <c>aetswg-007-0024</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId VehicleThiefCloneAbility = new(DiagnosticGroup.CrossTag, 13);

    // Two columns, not the three the tag family has. Land_Damage_SFX disagrees with the alternates on
    // 42 of foc's 219 objects and 37 of eaw's 161, so an id covering all three would be one the base
    // game trips - see LandDamageTableRule for the measurement.

    /// <summary>
    ///     <c>Land_Damage_Thresholds</c> and <c>Land_Damage_Alternates</c> with a different number of entries, so
    ///     the last entries of the longer one pair with nothing.
    /// </summary>
    /// <remarks>
    ///     The two tags pair by position, the first threshold with the first alternate. The finding names both
    ///     counts and the tag whose last entries pair with nothing. <c>Land_Damage_SFX</c> is not compared.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LandDamageTableMismatch = new(DiagnosticGroup.CrossTag, 14);

    /// <summary>A tag that the object's type cannot work without, left unset.</summary>
    /// <remarks>
    ///     <para>
    ///         Checked for a fixed set of owners, such as <c>Bomb_Type</c> on a demolition ability,
    ///         <c>Attack_Animation</c> on the attack abilities, the beam tags of a shield leech ability, and
    ///         <c>Fire_Cone_Width</c> and <c>Fire_Cone_Height</c> on a weapon hardpoint.
    ///     </para>
    ///     <para>
    ///         The game loads the object and reports the tag as unset, or puts a value of its own in its place,
    ///         which the finding names and offers to write.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId MissingRequiredTag = new(DiagnosticGroup.CrossTag, 15);

    /// <summary>Two tags whose values do not hold the order the game requires between them.</summary>
    /// <remarks>
    ///     Checked for <c>Damage_Radius</c> against <c>Chase_Radius</c>, and for <c>Min_Respawn_Time</c> against
    ///     <c>Max_Respawn_Time</c>. The game reports the pair at load. Where it corrects the pair by swapping the
    ///     two values, the finding offers to do the same.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId TagComparison = new(DiagnosticGroup.CrossTag, 16);

    /// <summary>A flag switched on without the tag the game requires beside it.</summary>
    /// <remarks>
    ///     Six pairs, such as <c>See_Fleet_Contents</c>, which needs <c>See_Num_Fleets</c> on, and
    ///     <c>Can_Halt_Credit_Production</c>, which needs <c>Duration_Of_Credit_Halt</c>. The game reports the pair
    ///     at load and puts a value of its own in place of the one written; the finding names it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId BooleanGatedRequirement = new(DiagnosticGroup.CrossTag, 17);

    // Separate from BooleanGatedRequirement: that one is a flag creating a requirement the engine then
    // REPAIRS, this one is an object the engine leaves inert. A modder silencing "my ability
    // deliberately covers neither case" must not thereby silence "the engine is about to overwrite
    // your value".

    /// <summary>Both tags of an either/or pair off or empty, so the ability loads and does nothing.</summary>
    /// <remarks>
    ///     Three pairs of flags, such as <c>Can_Assassinate_Minor_Heroes</c> and
    ///     <c>Can_Assassinate_Major_Heroes</c>, of which one has to be on. And on 30 ability types,
    ///     <c>Applicable_Unit_Categories</c> and <c>Applicable_Unit_Types</c>, of which one has to list at least
    ///     one unit category or type.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId EitherOrRequirement = new(DiagnosticGroup.CrossTag, 18);

    /// <summary>An ability with an automatic activation style that also causes its owner to despawn.</summary>
    /// <remarks>
    ///     The game turns <c>Causes_Despawn</c> off for every automatic <c>Activation_Style</c>, so the
    ///     owner stays. The finding offers to turn it off in the file as well.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId AutomaticAbilityDespawn = new(DiagnosticGroup.CrossTag, 19);

    // One id for both, because they are one concern from the author's side: that flag set where it
    // cannot mean anything. Someone silencing one would mean the other.

    /// <summary>A flag combination on an income stream that the game refuses and clears.</summary>
    /// <remarks>
    ///     <c>Split_Favors_Owner</c> does nothing without <c>Split_Income_With_Allies</c>: the game turns it off
    ///     and zeroes <c>Owner_Income_Percentage</c>. When it is set together with <c>Full_Amount_To_Everyone</c>,
    ///     the game turns both off. The finding offers the same correction.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId IncomeSplitConflict = new(DiagnosticGroup.CrossTag, 20);

    // Derived from the damage-routing pass rather than from an engine message, which is why it has its
    // own id: someone who trusts their own routing and wants this quiet should not have to silence the
    // rules the engine itself states.

    /// <summary>A destroyable hardpoint that nothing can hit.</summary>
    /// <remarks>
    ///     A hit reaches a hardpoint through its <c>Collision_Mesh</c>. A destroyable hardpoint with no
    ///     <c>Collision_Mesh</c>, or with one that another destroyable hardpoint of the same object
    ///     already claims, takes no hits and is never destroyed.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId HardpointCannotBeHit = new(DiagnosticGroup.CrossTag, 21);

    // One id for both arms of the branch. They are the same concern from the author's side - a
    // duration whose sign does not match the style - and someone silencing one would mean the other.

    /// <summary>
    ///     A system spy's <c>Duration_In_Secs</c> on the wrong side of zero for the
    ///     <c>Activation_Style</c> it declares.
    /// </summary>
    /// <remarks>
    ///     Each activation style of a system spy needs a duration of its own sign. The game overwrites
    ///     a duration of the wrong sign, and the finding names the value it writes.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId SystemSpyDurationSign = new(DiagnosticGroup.CrossTag, 22);

    // One id for both owners: it is one concern - the projectile is the wrong kind - and someone
    // silencing it for grenades would mean it for remote bombs.

    /// <summary>
    ///     A grenade or remote bomb ability naming a projectile whose <c>Projectile_Category</c> is
    ///     not <c>GRENADE</c>, which the ability refuses.
    /// </summary>
    /// <remarks>A name that matches no projectile is <c>aetswg-001-0021</c>.</remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId GrenadeProjectileCategory = new(DiagnosticGroup.CrossTag, 23);

    // Its own id rather than VehicleThiefCloneAbility: the ability half is an engine assert, this half
    // is the documented requirement plus a shared container, and two vanilla clones trip it - someone
    // silencing one should not lose the other.

    /// <summary>
    ///     A <c>Vehicle_Thief_Inside_Clone</c> that keeps <c>GARRISON_VEHICLE</c>, which the tag's
    ///     description says the clone must not have.
    /// </summary>
    /// <remarks>
    ///     The game puts the thief into the same container that garrisoned units go into. What a
    ///     garrison beside the thief does in play is not measured. A behaviour the clone inherits
    ///     counts, which is how two shipped clones keep it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId VehicleThiefCloneGarrison = new(DiagnosticGroup.CrossTag, 24);

    /// <summary>
    ///     <c>Fires_Forward</c> on an object with no <c>WEAPON</c> behaviour, where nothing reads it.
    /// </summary>
    /// <remarks>A hint: the tag does no harm, and has no effect.</remarks>
    [DefaultLevel(DiagnosticLevel.Hint)]
    public static readonly DiagnosticId FiresForwardWithoutWeapon = new(DiagnosticGroup.CrossTag, 25);

    // Separate from FiresForwardWithoutWeapon: one flags a flag doing nothing, the other two tags
    // overruling each other on purpose, as vanilla's own bombing run does.

    /// <summary>
    ///     <c>Fires_Forward</c> on a <c>WEAPON</c> object that also sets turret extents, which then no longer limit
    ///     the shot.
    /// </summary>
    /// <remarks>
    ///     <c>Fires_Forward</c> skips the firing arc check, so the extents may still turn a turret but no longer
    ///     limit where the object fires. A hint, since the shipped bombing run sets both.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Hint)]
    public static readonly DiagnosticId FiresForwardIgnoresArc = new(DiagnosticGroup.CrossTag, 26);

    /// <summary>
    ///     A unit without the <c>WEAPON</c> behaviour whose <c>Targeting_Max_Attack_Distance</c>
    ///     exceeds the longest <c>Fire_Range_Distance</c> of its weapon hardpoints.
    /// </summary>
    /// <remarks>
    ///     Such a unit fires from its hardpoints, and it closes in only as far as its attack distance.
    ///     It can stop where none of its hardpoints reaches the target, and then never fires.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId AttackDistanceBeyondHardpointRange = new(DiagnosticGroup.CrossTag, 27);

    /// <summary>
    ///     A <c>WEAPON</c> unit without the <c>TURRET</c> behaviour whose turret extent tags restrict the shot.
    /// </summary>
    /// <remarks>
    ///     Without a turret, the extent tags set the firing arc of the hull. A hint, since fighters set them.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Hint)]
    public static readonly DiagnosticId HullFiringArc = new(DiagnosticGroup.CrossTag, 28);

    /// <summary>
    ///     A faction's standalone special weapon that names an object whose <c>Special_Weapon_Index</c>
    ///     is unset or outside 0 to 2.
    /// </summary>
    /// <remarks>
    ///     The game registers the weapon only with an index from 0 to 2, so with any other the faction
    ///     has no special weapon in a standalone battle.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId SpecialWeaponIndex = new(DiagnosticGroup.CrossTag, 29);

    /// <summary>
    ///     A <c>Specific_Death_Anim_Type</c> naming a type the model has no clip for, or an index past its last
    ///     take, so no death animation plays.
    /// </summary>
    /// <remarks>With <c>Remove_Upon_Death</c> on as well, the unit vanishes the moment it dies.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DeathAnimationClip = new(DiagnosticGroup.CrossTag, 30);

    // #140. Shipped trees: 20 hardpoints carry such rows; no shipped hardpoint file raises this.

    /// <summary>
    ///     A unit mode row - a <c>*_Mode_Weapon_Delay_Multiplier</c> or a <c>Fire_When_In_*_Mode</c> flag - on a
    ///     hardpoint whose owner has no ability of the type the row needs in a slot the game consults, so the row
    ///     never applies.
    /// </summary>
    /// <remarks>
    ///     Measured in the game: the rows are read for the owner's first and second unit ability only, by that
    ///     ability's type, while it is active. The rocket flag is read against a <c>ROCKET_ATTACK</c> ability in
    ///     any slot. The slots follow the order of the ability list, and a variant's own list replaces its base's.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId HardpointModeRowWithoutAbility = new(DiagnosticGroup.CrossTag, 31);

    // #140.

    /// <summary>
    ///     A hardpoint whose rocket attack flags leave it no state to fire in: both flags off, or the normal flag
    ///     off on an object with no <c>ROCKET_ATTACK</c> ability.
    /// </summary>
    /// <remarks>
    ///     Measured in the game: with <c>Fire_When_In_Normal_Attack_Mode</c> off the hardpoint fires only while
    ///     <c>ROCKET_ATTACK</c> is active, and with the rocket flag off the hardpoint does not fire while
    ///     <c>ROCKET_ATTACK</c> is active. Both flags off is reported once per hardpoint, since it holds for any
    ///     owner.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId HardpointNeverFires = new(DiagnosticGroup.CrossTag, 32);

    // The cloak rules, #449.

    /// <summary>
    ///     A unit with a stealth or a Force cloak whose model has no part with <c>BASEMESH</c> in its name, so the
    ///     cloak hides no part.
    /// </summary>
    /// <remarks>
    ///     Measured in the game: a cloak hides every part whose name contains <c>BASEMESH</c>. A warning when the
    ///     cloak's look changes nothing either - a white opaque colour or no transition time - and information
    ///     otherwise. Reported on the unit.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId CloakHidesNothing = new(DiagnosticGroup.CrossTag, 33);

    /// <summary>
    ///     A unit with a stealth or a Force cloak whose model has no part with <c>STEALTH</c> in its
    ///     name, so the cloak shows no part.
    /// </summary>
    /// <remarks>
    ///     Measured in the game: a cloak shows every part whose name contains <c>STEALTH</c>. A
    ///     warning when the cloak's look changes nothing either - a white opaque colour or no
    ///     transition time - and information otherwise.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId CloakShowsNoShell = new(DiagnosticGroup.CrossTag, 34);

    /// <summary>
    ///     A unit with a Force cloak and a hardpoint that attaches a model, which the Force cloak
    ///     leaves drawn.
    /// </summary>
    /// <remarks>
    ///     Measured in the game: a stealth hides the models a hardpoint attaches, a Force cloak does
    ///     not.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId ForceCloakKeepsAttachedModel = new(DiagnosticGroup.CrossTag, 35);

    /// <summary>
    ///     A unit with a stealth or a Force cloak whose model draws parts the cloak neither hides nor shows, which
    ///     stay drawn under the cloak's look.
    /// </summary>
    /// <remarks>
    ///     Measured in the game: a cloak leaves every part whose name contains neither <c>BASEMESH</c> nor
    ///     <c>STEALTH</c> as it was. Counted are the parts the model file marks visible that are drawn: surfaces
    ///     and effects. A shadow volume does not count. Silent for a model whose parts the server does not know.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId CloakKeepsParts = new(DiagnosticGroup.CrossTag, 36);

    /// <summary>
    ///     A type without the <c>ION_STUN_EFFECT</c> behaviour whose model draws ion stun effects, which are then
    ///     drawn from the start and never hidden.
    /// </summary>
    /// <remarks>
    ///     Measured in the game: the <c>ION_STUN_EFFECT</c> behaviour hides every effect whose name starts with
    ///     <c>pi</c> when the object is created, shows them for a stun, and hides them at its end. Nothing else
    ///     hides them. Counted are the effects the model file marks visible. Information, since a wreck meant to
    ///     spark for as long as it lies there gives the same finding. Silent for a model whose parts the server
    ///     does not know.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId IonEffectsNeverHidden = new(DiagnosticGroup.CrossTag, 37);

    // Never the reverse - see PreviewDamageStageNotInModel, which is the same finding reported inside
    // the preview.

    /// <summary>A <c>Land_Damage_Alternates</c> stage the object's model tags nothing for.</summary>
    /// <remarks>
    ///     No bone or mesh in the model carries the stage's <c>_ALT&lt;n&gt;</c> tag; stage 0, the undamaged state,
    ///     is never asked for. A model may tag more stages than the object uses; that is never reported. The
    ///     finding names the stages the model does tag. The model preview reports the same finding as
    ///     <c>aetswg-014-0020</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DamageStageNotOnModel = new(DiagnosticGroup.CrossTag, 10);

    // ── Variants ──
    // Information, not a warning: setting an additive tag on a variant is legal and often intended,
    // so this states the consequence rather than calling it a mistake.

    /// <summary>A variant setting a tag whose value is added to the base's value.</summary>
    /// <remarks>
    ///     The variant keeps the entries it inherits and adds its own; the finding names the first inherited
    ///     entries. To drop an inherited entry, the base has to change. Reported once per tag, however many
    ///     occurrences the variant writes.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId VariantAdditiveMerge = new(DiagnosticGroup.Variants, 1);

    /// <summary>A variant whose chain of bases leads back to itself.</summary>
    /// <remarks>
    ///     Reported on <c>Variant_Of_Existing_Type</c>, naming the object where the chain loops. The
    ///     tags of such an object are not checked against an inherited value.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId VariantCycle = new(DiagnosticGroup.Variants, 2);

    // Kept although unreachable: no tag declares variantMode: ignored (measured over the schema: 53
    // merge, none ignored), so VariantIgnoredOverrideHandler, itself obsolete, never fires. It stays
    // for a tag the engine is found to refuse on variants.

    /// <summary>A variant setting a tag the schema marks as ignored on variants.</summary>
    /// <remarks>
    ///     The game does not apply such a tag on a variant, so the base's value stays. No tag in the current schema
    ///     is marked so.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId VariantIgnoredOverride = new(DiagnosticGroup.Variants, 3);

    /// <summary>A variant setting a tag to the value it already inherits.</summary>
    /// <remarks>
    ///     The values are compared exactly as written, apart from surrounding white space. The tag is shown faded,
    ///     and the finding offers to remove it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Hint)]
    public static readonly DiagnosticId VariantRedundantOverride = new(DiagnosticGroup.Variants, 4);

    // Error rather than warning because the engine gives the author no other signal at all: no
    // assert, no log line, only a unit behaving like a blank slate.

    /// <summary>
    ///     A <c>Variant_Of_Existing_Type</c> naming a base that does not resolve. The game ignores the tag without
    ///     a message, so the object loads with none of the base's values.
    /// </summary>
    /// <remarks>
    ///     The base is looked up among the objects of the variant's own type. The usual causes are a misspelt base,
    ///     a base in a file the game does not load, or a base whose own base does not resolve.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId VariantBaseUnresolved = new(DiagnosticGroup.Variants, 5);

    /// <summary>
    ///     A base chain longer than the ten sweeps the game gives variant resolution, which therefore resolves or
    ///     not depending on declaration order.
    /// </summary>
    /// <remarks>
    ///     A chain declared base first resolves in one sweep however long it is; declared the other way round it
    ///     needs one sweep per link. Such a chain fails without a message when it does not resolve. A warning,
    ///     since the outcome cannot be told from the files alone.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId VariantChainTooDeep = new(DiagnosticGroup.Variants, 6);

    /// <summary>
    ///     <c>Variant_Of_Existing_Type</c> on an object type that has no variant machinery, where the game parses
    ///     the tag, fails to recognise it, and logs an "Unprocessed entry" warning.
    /// </summary>
    /// <remarks>Only game objects inherit from a base. The object loads without the tag and inherits nothing.</remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId VariantTagNotSupported = new(DiagnosticGroup.Variants, 7);

    // ── Story ──
    /// <summary>
    ///     A break in the chain from a campaign to its plot manifests and story threads: a file the chain names
    ///     that no project layer and no baseline holds, or a plot manifest without its root element.
    /// </summary>
    /// <remarks>
    ///     The chain runs from a campaign's <c>*_Story_Name</c> tags to the plot manifest, from the manifest's
    ///     <c>Active_Plot</c> and <c>Suspended_Plot</c> entries to the story threads, and from a thread's tactical
    ///     references (<c>LINK_TACTICAL</c> and the <c>STORY_*_TACTICAL</c> types) to their plots. When a file of
    ///     the same name exists at another path, the finding names that path: the game opens only the path the
    ///     entry lists. A manifest needs <c>&lt;Story_Mode_Plots&gt;</c> as its root. The chain is checked when the
    ///     project loads, and an edit does not check it again. In a file the baseline ships, the finding is a
    ///     warning, because the shipped games contain broken links of their own.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId StoryChain = new(DiagnosticGroup.Story, 1);

    /// <summary>
    ///     A problem in the event graph of a campaign: an event name, a prerequisite chain, or a flag the game
    ///     cannot follow, or an event that never fires.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Each finding has its own level.
    ///     </para>
    ///     <para>
    ///         Error: a prerequisite, reset, or disable target that matches no event in the campaign.
    ///     </para>
    ///     <para>
    ///         Error: a target that names an event in another plot file. The game looks only in the event's own
    ///         file and asserts.
    ///     </para>
    ///     <para>
    ///         Error: an event name defined more than once in one plot file.
    ///     </para>
    ///     <para>
    ///         Error: a flag name longer than 31 characters. The game truncates it at 31.
    ///     </para>
    ///     <para>
    ///         Warning: a target that names more than one event in its plot file. The game's pick is undefined.
    ///     </para>
    ///     <para>
    ///         Warning: an event in a prerequisite cycle. No event of the cycle can arm.
    ///     </para>
    ///     <para>
    ///         Warning: an event with no satisfiable prerequisite line that nothing triggers.
    ///     </para>
    ///     <para>
    ///         Warning: a <c>STORY_GENERIC</c> listener for a name the game never raises and no
    ///         <c>TRIGGER_EVENT</c> pushes.
    ///     </para>
    ///     <para>
    ///         Warning: a <c>STORY_MISSION_LOST</c> listener that arms only after the battle summary closes. The
    ///         game delivers the loss before the summary closes, so the listener never fires.
    ///     </para>
    ///     <para>
    ///         Information: a suspended plot that no <c>STORY_ELEMENT</c> reward activates. A Lua script of the
    ///         same name counts as activating it.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId StoryGraph = new(DiagnosticGroup.Story, 2);

    /// <summary>
    ///     No longer raised: it was the fallback of the campaign story-attachment check, whose
    ///     every finding carries its own ID. Kept so that a suppression naming it stays inert.
    /// </summary>
    [Obsolete("No longer emitted. Never reuse the number.")]
    public static readonly DiagnosticId CampaignStoryAttachment = new(DiagnosticGroup.Story, 3);

    /// <summary>
    ///     An empty or missing <c>Event_Param</c> or <c>Reward_Param</c> slot that the event or reward type
    ///     requires.
    /// </summary>
    /// <remarks>
    ///     Each event and reward type reads its own set of parameter slots, and the schema marks which ones are
    ///     optional. The finding names the slot and, where the schema has one, its meaning, the same label the
    ///     story graph shows.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId StoryParamRequired = new(DiagnosticGroup.Story, 4);

    /// <summary>
    ///     A value in an <c>Event_Param</c> or <c>Reward_Param</c> slot that the event or reward type does not
    ///     read.
    /// </summary>
    /// <remarks>
    ///     The game ignores the value. A value in an unread slot often belongs in a neighbouring slot or with a
    ///     different type.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId StoryParamUnknownSlot = new(DiagnosticGroup.Story, 5);

    /// <summary>
    ///     An <c>Event_Param</c> or <c>Reward_Param</c> value that does not parse as the type its slot reads: an
    ///     integer, a number, a boolean, or a 3D vector.
    /// </summary>
    /// <remarks>
    ///     A boolean is <c>0</c>, <c>1</c>, <c>true</c>, or <c>false</c>. A 3D vector is three numbers separated by
    ///     spaces or commas. Names and enum values in a slot are checked by other rules.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId StoryParamValue = new(DiagnosticGroup.Story, 6);

    /// <summary>
    ///     A <c>Faction, PlotFile</c> tuple in a faction-specific <c>{Faction}_Story_Name</c> tag,
    ///     which takes a single plot manifest file.
    /// </summary>
    /// <remarks>
    ///     The tag already names the faction, so the whole value, comma included, is read as one file
    ///     name. Either the leading faction token goes, or the tuple moves into the generic
    ///     <c>Story_Name</c> tag.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId CampaignStoryTupleInFactionTag = new(DiagnosticGroup.Story, 7);

    /// <summary>
    ///     A campaign that attaches plots through both the faction-specific <c>{Faction}_Story_Name</c> tags and
    ///     the generic <c>Story_Name</c> tuple list.
    /// </summary>
    /// <remarks>
    ///     The game reads both forms into one list, so the campaign works. Only the generic form can attach a
    ///     faction that is not one of the major factions. Not reported when a faction is attached more than once,
    ///     where <c>aetswg-009-0009</c> or <c>aetswg-009-0010</c> applies instead.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId CampaignStoryMixedAuthoringForms = new(DiagnosticGroup.Story, 8);

    /// <summary>A faction attached to two or more different plot manifests in one campaign.</summary>
    /// <remarks>
    ///     The game merges every attachment of both authoring forms into one list, so the campaign file no longer
    ///     says which manifest the faction gets. Reported on every attachment of the faction, with the lines of the
    ///     others.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId CampaignStoryConflictingAttachment = new(DiagnosticGroup.Story, 9);

    /// <summary>A faction attached to the same plot manifest more than once in one campaign.</summary>
    /// <remarks>
    ///     One attachment is enough. Paths that differ only in letter case, in their separators, or in a leading
    ///     <c>Data/XML/</c> count as the same file.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId CampaignStoryRedundantAttachment = new(DiagnosticGroup.Story, 10);

    // ── Symbols ──
    /// <summary>
    ///     No longer raised since 0.5.0. It flagged one name defined twice on one project
    ///     layer as an error and said nothing across layers. The game has no layers: which definition
    ///     counts follows from the load order and the registry's rule, reported by
    ///     <see cref="DefinitionNotUsed" />, <see cref="DefinitionMerged" /> and
    ///     <see cref="DuplicateDefinition" />. A suppression naming this id now silences nothing.
    /// </summary>
    [Obsolete("Deprecated since 0.5.0: no longer emitted. See DefinitionNotUsed. Never reuse the number.")]
    public static readonly DiagnosticId DuplicateSymbol = new(DiagnosticGroup.Symbols, 1);

    /// <summary>
    ///     No longer raised since 0.5.0. It warned that a leaf project's definition
    ///     overrode a dependency's, unless an Override comment declared it. A dependency's copy of a
    ///     file the mod ships is never opened, and a definition in another file wins or loses by the
    ///     registry's rule, which <see cref="DefinitionNotUsed" /> reports on the loser. A suppression
    ///     or an Override comment naming this now does nothing.
    /// </summary>
    [Obsolete("Deprecated since 0.5.0: no longer emitted. See DefinitionNotUsed. Never reuse the number.")]
    public static readonly DiagnosticId CrossLayerShadow = new(DiagnosticGroup.Symbols, 2);

    /// <summary>
    ///     No longer raised since 0.5.0. It warned that an id defined in two types was
    ///     resolved by layer rank where no type was asked for. Every type is an id space of its own -
    ///     the metafile that lists a file types it - and every lookup now names the type it means, so
    ///     a faction and a unit of one name are two objects, as they are to the game, and nothing to
    ///     warn about. A suppression naming this id now silences nothing.
    /// </summary>
    [Obsolete(
        "Deprecated since 0.5.0: no longer emitted. Every type is an id space of its own. Never reuse the number.")]
    public static readonly DiagnosticId CrossTypeShadow = new(DiagnosticGroup.Symbols, 3);

    /// <summary>An object of a typed file with no name, or an empty one.</summary>
    /// <remarks>
    ///     <para>
    ///         Checked for each element directly under the root of a file whose type has a name attribute,
    ///         such as <c>Name</c> on a game object. Without a name the object cannot be referenced or
    ///         overridden.
    ///     </para>
    ///     <para>
    ///         No shipped object lacks a name: every <c>Name=""</c> in the shipped XML sits inside a comment.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId UnnamedObject = new(DiagnosticGroup.Symbols, 4);

    /// <summary>Two game objects whose different names share the CRC-32 the game files objects under.</summary>
    /// <remarks>
    ///     <para>
    ///         The game files a game object under the CRC-32 of its name in capitals, keeps the first one it loads
    ///         under each value, and cannot find the other. The same name in another letter case is one name, so it
    ///         is not reported here.
    ///     </para>
    ///     <para>
    ///         Reported on every object of the clash, naming the others, the game's own objects included: which one
    ///         loads first is not worked out here. No two of the 22,425 shipped objects share a value, so every
    ///         clash involves a mod's object.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ObjectNameCrcCollision = new(DiagnosticGroup.Symbols, 5);

    /// <summary>A definition the game never uses, because its registry keeps another one of the same name.</summary>
    /// <remarks>
    ///     <para>
    ///         Reported where both definitions load through one registry file. The files load in the order the
    ///         registry lists them, and the definitions of a file in the order they are written. Measured per
    ///         registry, the game keeps the first for game objects and SFX events, and the last for command bar
    ///         components, campaigns, hardpoints, trade routes, and mouse pointers. Of two factions, both stay in
    ///         the faction list, and a lookup by name finds the first.
    ///     </para>
    ///     <para>
    ///         Only the definition the game drops is reported, and the finding points to the one it keeps, which
    ///         can be the game's own. A project's copy of a shipped file replaces that file, so its definitions do
    ///         not count against the shipped ones. A duplicate of a placeholder name (<c>Default</c>, <c>Null</c>,
    ///         <c>None</c>) is reported as information, since the shipped files redefine those.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DefinitionNotUsed = new(DiagnosticGroup.Symbols, 6);

    /// <summary>A second targeting priority set of one name, which the game parses into the first.</summary>
    /// <remarks>
    ///     Measured in the game: every definition of one name in <c>TargetingPrioritySetFiles.xml</c> is parsed
    ///     into the first, as if its tags were repeated there. Reported on each later definition, and the finding
    ///     points to the first.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId DefinitionMerged = new(DiagnosticGroup.Symbols, 7);

    /// <summary>One name defined twice where no registry orders the definitions.</summary>
    /// <remarks>
    ///     <para>
    ///         Reported for two definitions of one type in the same project, such as two entries of one name in a
    ///         file the game opens by name (<c>MusicEvents.xml</c>, <c>HeroClash.xml</c>). Which one the game uses
    ///         is not measured, so the finding on each definition names the others.
    ///     </para>
    ///     <para>
    ///         Not reported for one name in two types, which are two objects to the game, or for story events and
    ///         flags, which the story checks cover per campaign. A duplicate of a placeholder name (<c>Default</c>,
    ///         <c>Null</c>, <c>None</c>) is reported as information.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DuplicateDefinition = new(DiagnosticGroup.Symbols, 8);

    // ── Engine ──
    // Values and code the engine expects of a file beyond what the schema can describe: its own
    // tables, the names it builds, and the contract of the game's Lua libraries.
    /// <summary>
    ///     No longer raised since 0.6.0. It required a <c>Damage_Types</c> list of at least 20
    ///     entries, claiming the game crashed on a shorter one. Measured in the game, no list length crashes: a
    ///     built-in damage type the list lacks is <c>aetswg-011-0019</c>. A suppression naming this id now silences
    ///     nothing.
    /// </summary>
    [Obsolete("Retired in 0.6.0: the game reads no fixed tail. See DamageTypeNotListed. Never reuse the number.")]
    public static readonly DiagnosticId DamageTypesIncomplete = new(DiagnosticGroup.Engine, 1);

    /// <summary>
    ///     No longer raised since 0.6.0. It required the built-in damage types as the last 20 entries
    ///     of <c>Damage_Types</c>, in a fixed order. Measured in the game, a built-in damage type finds its row by
    ///     its name wherever it stands; one the list lacks is <c>aetswg-011-0019</c>. A suppression naming this id
    ///     now silences nothing.
    /// </summary>
    [Obsolete(
        "Retired in 0.6.0: the game finds a damage type by name. See DamageTypeNotListed. Never reuse the number.")]
    public static readonly DiagnosticId DamageTypesOutOfOrder = new(DiagnosticGroup.Engine, 2);

    /// <summary>
    ///     No longer raised since schema 3.0.0. A token of a hardcoded set the set does not
    ///     know. The sets are schema-fixed enums now, and an unknown member reports
    ///     <see cref="DynamicEnumValue" /> as for any enum (#503). A suppression naming this id now
    ///     silences nothing, so the findings it hid show again; reusing it would silence the wrong thing.
    /// </summary>
    [Obsolete("Retired with schema 3.0.0: an unknown enum member reports DynamicEnumValue. Never reuse the number.")]
    public static readonly DiagnosticId UnknownHardcodedSetValue = new(DiagnosticGroup.Engine, 3);

    /// <summary>
    ///     No longer raised since schema 3.0.0. A deprecated token of a hardcoded set; a
    ///     deprecated enum member reports <see cref="EnumValueDeprecated" /> now (#503).
    /// </summary>
    [Obsolete(
        "Retired with schema 3.0.0: a deprecated enum member reports EnumValueDeprecated. Never reuse the number.")]
    public static readonly DiagnosticId DeprecatedHardcodedSetValue = new(DiagnosticGroup.Engine, 4);

    /// <summary>
    ///     A file-level local that a global function of the script uses, which makes it an upvalue of that
    ///     function.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Measured in Forces of Corruption: a saved game stores a Lua function's number of upvalues but not
    ///         the upvalues, and loading the game leaves them unset. After a load, the function holds an invalid
    ///         reference where the local was. Globals are saved with the rest of the script's state, and one
    ///         shipped script of 635 uses a file-level local this way.
    ///     </para>
    ///     <para>
    ///         Covers local variables and local functions declared outside any function. Reported once per local
    ///         and function, at the first use. A local the function declares itself, or takes as a parameter, is
    ///         its own and not reported. <c>---@upvalue-ok</c> on the line above the local's declaration marks it
    ///         as intended. The finding offers to add that mark and, where only one function uses a local declared
    ///         on one line, to move the declaration into that function.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaEngineUpvalue = new(DiagnosticGroup.Engine, 5);

    /// <summary>A story parameter value the game accepts and then ignores or mishandles.</summary>
    /// <remarks>
    ///     <para>
    ///         Reported where a story event or reward parameter names an enum member the schema marks as not
    ///         working in the game. The finding carries the schema's own words. <c>NOT_EQUAL_TO</c> of
    ///         <c>StoryFlagCompareMethod</c> is one: it parses, its branch of the comparison does nothing, and the
    ///         event never fires.
    ///     </para>
    ///     <para>
    ///         An error, because the file reads as correct and the game gives no sign of the problem.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId EnumValueBuggedInEngine = new(DiagnosticGroup.Engine, 6);

    /// <summary>
    ///     A task force of a plan script's <c>TaskForce</c> table with no <c>&lt;Name&gt;_Thread</c> function.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Measured in the game: when a plan loads, the game makes each entry of the table a global of type
    ///         TaskForce and starts a thread on the global function named after it with <c>_Thread</c> appended.
    ///         Without that function it logs that the thread function was not found, and the task force never runs.
    ///     </para>
    ///     <para>
    ///         Not reported in a library: the plans that require it use its table and define its thread functions.
    ///         Every shipped plan defines the function for each of its task forces.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaPlanThreadFunctionMissing = new(DiagnosticGroup.Engine, 7);

    // The game's state machine library (Library/PGStateMachine.lua, and PGStoryMode.lua on top of
    // it) keeps a fixed contract; these hold a script to it, and only where the script's state
    // loads a library that has that contract. Counted over the shipped scripts that use the machine
    // (EaW 62, FoC 151).

    /// <summary>A <c>Set_Next_State</c> call naming a state the script never registers.</summary>
    /// <remarks>
    ///     <para>
    ///         The game's state machine library ignores a transition to an unregistered state without a message, so
    ///         the machine stays where it is.
    ///     </para>
    ///     <para>
    ///         Checked only in a script whose Lua state loads the game's <c>PGStateMachine.lua</c>, or a
    ///         replacement with the same contract, and not in a library. Not checked in a script that registers a
    ///         state under a computed name, since which names it registers is not known. With
    ///         <c>PGStoryMode.lua</c>, the story library's own first state, <c>PG_Story_State_Init</c>, counts as
    ///         registered. No shipped script moves to an unregistered state.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaStateTransitionUnregistered = new(DiagnosticGroup.Engine, 8);

    /// <summary>A <c>Define_State</c> call registering a value that is not a function.</summary>
    /// <remarks>
    ///     The game's state machine library logs <c>Invalid State</c> when the machine reaches the state, and stops
    ///     the machine. A name of a function defined in another file the script's Lua state loads counts as a
    ///     function. Checked where <c>aetswg-011-0008</c> is.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaStateHandlerNotFunction = new(DiagnosticGroup.Engine, 9);

    /// <summary>
    ///     A <c>StoryModeEvents</c> entry that names an undefined function, or holds a value that is not a
    ///     function.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         An entry naming an undefined function is nil and so not in the table: the event is never registered
    ///         and does nothing. Any other value that is not a function is skipped with an <c>Invalid function
    ///         object</c> message box.
    ///     </para>
    ///     <para>
    ///         Checked only where the script's Lua state loads the game's <c>PGStoryMode.lua</c>, or a replacement
    ///         that registers <c>StoryModeEvents</c> the same way. A warning, because the shipped scripts do this:
    ///         8 entries in Empire at War and 202 in Forces of Corruption name a function defined nowhere.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaStoryEventHandlerMissing = new(DiagnosticGroup.Engine, 10);

    /// <summary>A state name registered a second time.</summary>
    /// <remarks>
    ///     The later function replaces the earlier one and keeps the earlier one's place in the order
    ///     <c>Advance_State</c> follows. Counts registrations through <c>Define_State</c> and, with
    ///     <c>PGStoryMode.lua</c>, the entries of <c>StoryModeEvents</c>. Checked where <c>aetswg-011-0008</c> is.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaStateRegisteredTwice = new(DiagnosticGroup.Engine, 11);

    /// <summary>A state handler that does not take exactly one parameter.</summary>
    /// <remarks>
    ///     The game's state machine library calls a handler with one argument, the message: <c>OnEnter</c> once,
    ///     <c>OnUpdate</c> every service tick, and <c>OnExit</c> once. A handler with none cannot tell them apart,
    ///     and further parameters are always nil. Every shipped handler but one per game takes exactly one. Checked
    ///     where <c>aetswg-011-0008</c> is.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaStateHandlerParameters = new(DiagnosticGroup.Engine, 12);

    /// <summary>
    ///     A state handler that compares its message with something other than <c>OnEnter</c>, <c>OnUpdate</c>, or
    ///     <c>OnExit</c>.
    /// </summary>
    /// <remarks>
    ///     Those three are the only values the game's state machine library passes, so a comparison with anything
    ///     else tests for a message the handler never receives. Comparisons with <c>==</c> and <c>~=</c> are
    ///     checked. Every shipped comparison uses one of the three. Checked where <c>aetswg-011-0008</c> is.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaStateMessageComparison = new(DiagnosticGroup.Engine, 13);

    // The game reuses a script's Lua state for the script's next instance unless the script sets
    // ScriptPoolCount = 0 (the story library does). On release the library's Flush_G deletes every
    // global table and every reference to a game object, keeps numbers, strings, booleans and
    // functions, and Base_Definitions runs again; on reuse the script starts at main. Counted over
    // the shipped EaW scripts.

    /// <summary>A host global read while <c>Definitions</c> or <c>Base_Definitions</c> runs.</summary>
    /// <remarks>
    ///     <para>
    ///         The host globals are <c>Object</c>, <c>PlayerObject</c>, <c>Target</c>, <c>AITarget</c>,
    ///         <c>Budget</c>, and <c>FreeStore</c>. The game sets them only after <c>Base_Definitions</c> returns,
    ///         so a read before then finds nil.
    ///     </para>
    ///     <para>
    ///         Reported in those two functions and in every function they call, including one the script's other
    ///         files call by name at that time. Setting one of them is not a read. Four shipped plans read
    ///         <c>PlayerObject</c> in <c>Definitions</c>, behind a check that then always takes the Easy branch.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaHostGlobalInDefinitions = new(DiagnosticGroup.Engine, 14);

    /// <summary>A global of a pooled script that its next instance starts with.</summary>
    /// <remarks>
    ///     <para>
    ///         A pooled script is one the game attaches per instance and reuses, as described for
    ///         <c>aetswg-011-0016</c>. Reported for a global the script sets at run time to a value <c>Flush_G</c>
    ///         keeps, and reads somewhere before setting it, when nothing sets it again before the next instance
    ///         runs. A set in <c>Definitions</c> or a function it calls, in what runs on release, or, in a state
    ///         machine script, in the <c>OnUpdate</c> branch of a state handler that runs before any event can,
    ///         counts as setting it again.
    ///     </para>
    ///     <para>
    ///         A value counts when it is written as a number, a string, a boolean, an expression, or a function. A
    ///         table is deleted on release, and the result of a call is not judged, since its type is not known.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaGlobalBleedsBetweenInstances = new(DiagnosticGroup.Engine, 15);

    /// <summary>A pooled script whose state holds no <c>Flush_G</c>.</summary>
    /// <remarks>
    ///     <para>
    ///         The game reuses a script's Lua state for the next instance of the script unless the script
    ///         sets <c>ScriptPoolCount = 0</c>, as the story library does. On release it calls
    ///         <c>Flush_G</c> by name, and skips it without a message when it is missing, so every global,
    ///         tables included, carries over to the next instance.
    ///     </para>
    ///     <para>
    ///         Checked for a script the game attaches per instance and no other script requires, once every
    ///         file it requires is found. <c>Flush_G</c> counts wherever the state defines it, such as in a
    ///         required library. No shipped pooled script lacks it.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaPooledScriptWithoutFlushG = new(DiagnosticGroup.Engine, 16);

    /// <summary>A pooled script whose state never calls <c>GetEvent.Reset()</c> on release.</summary>
    /// <remarks>
    ///     The game keeps a reused script's event queue, with the task force events not yet handled, and only the
    ///     script can empty it. The game's library does so in <c>Common_Base_Definitions</c>, which its
    ///     <c>Base_Definitions</c> calls. Checked where <c>aetswg-011-0016</c> is.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaPooledScriptEventsNotReset = new(DiagnosticGroup.Engine, 17);

    /// <summary>A call to an engine function that fits none of its call forms.</summary>
    /// <remarks>
    ///     <para>
    ///         Engine functions such as <c>Find_Nearest</c> and <c>FindDeadlyEnemy</c> tell their call forms apart
    ///         by the argument count and by the type they find at a position. The forms are measured from the order
    ///         in which the game tests them. A call that fits none is read as another form or rejected:
    ///         <c>Find_Nearest(obj, player)</c> searches without the player.
    ///     </para>
    ///     <para>
    ///         Judged only from what the text shows: the argument count, the kind of a literal, and the type of an
    ///         engine global the file does not set, such as <c>PlayerObject</c>. An argument of unknown type fits
    ///         any position, and a call or <c>...</c> as the last argument can supply any count, so neither is
    ///         judged. The Lua analyzer of the editor checks a call against the function's signature only, so it
    ///         passes such a call.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaNoCallFormFits = new(DiagnosticGroup.Engine, 18);

    // The damage lists of GameConstants.xml. Measured in FoC x64; the shipped file's comment asks for
    // the built-in types after a mod's own, a convention nothing in the game's code depends on.

    /// <summary>
    ///     A damage type the game builds in, or the default <c>Damage_Default</c>, that <c>Damage_Types</c> does
    ///     not hold by its exact name.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Measured in Forces of Corruption: abilities, <c>Squash_Damage_Type</c>, <c>Internal_Damage_Type</c>,
    ///         and similar tags name damage types the game builds in, such as <c>Damage_Fire</c>. Where such damage
    ///         is dealt, the game turns the type back into its name and finds the row of <c>Damage_Types</c> by a
    ///         checksum of that name, letter case included, among the first 128 entries. Where the name is missing,
    ///         the damage is not modified by any armour type, and every <c>Damage_To_Armor_Mod</c> row naming it is
    ///         ignored. The game reports neither.
    ///     </para>
    ///     <para>
    ///         An object type and an ability start with the damage type <c>Damage_Default</c>. Which of their tags
    ///         replaces it is inferred. The game looks the name up the same way, so without it in the list that
    ///         default damage is not modified by armour either.
    ///     </para>
    ///     <para>
    ///         The position of a name in the list makes no difference, and no lookup falls back to the first entry.
    ///         The shipped file asks for the built-in types after a mod's own types. The game does not depend on
    ///         that order. An entry that differs only in letter case is named, and the finding sits on it.
    ///     </para>
    ///     <para>
    ///         Empire at War builds in 17 of these types; <c>Damage_Infection</c>, <c>Damage_Remote_Bomb</c>, and
    ///         <c>Damage_Drain_Life</c> are required in a Forces of Corruption project only. Empire at War's types
    ///         are measured in its executable. That it reads the list as Forces of Corruption does is assumed.
    ///         Every shipped list holds the types of its game.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DamageTypeNotListed = new(DiagnosticGroup.Engine, 19);

    /// <summary>A <c>Damage_Types</c> or <c>Armor_Types</c> list of more than 128 entries.</summary>
    /// <remarks>
    ///     Measured in Forces of Corruption: of each list, the first 128 entries are read, and the rest have no row
    ///     in the damage-to-armour table. A damage type past them is not modified by armour, an armour type past
    ///     them takes every damage type unmodified, and the <c>Damage_To_Armor_Mod</c> rows naming either are
    ///     ignored. Reported on the first entry ignored. The shipped Forces of Corruption lists hold 99 damage
    ///     types and 53 armour types.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DamageListOverflow = new(DiagnosticGroup.Engine, 20);

    /// <summary>
    ///     A default armour type, <c>Armor_Default</c> or <c>Shield_Default</c>, missing from <c>Armor_Types</c>.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Measured in Forces of Corruption: an object type starts with the armour type <c>Armor_Default</c>
    ///         and the shield armour type <c>Shield_Default</c>, which its <c>Armor_Type</c> and
    ///         <c>Shield_Armor_Type</c> replace when set. Which tag replaces which name is inferred from the order
    ///         the type stores them. The game keeps a checksum of the name and finds the row of <c>Armor_Types</c>
    ///         by it, letter case included, among the first 128 entries. Where the name is missing, damage to a
    ///         type that sets no armour of its own is not modified by armour, and the game reports nothing.
    ///     </para>
    ///     <para>
    ///         Position makes no difference: no lookup falls back to the first entry. An entry that differs only in
    ///         letter case is named, and the finding sits on it. The shipped lists of both games hold both names.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId ArmorDefaultNotListed = new(DiagnosticGroup.Engine, 21);

    // ── Syntax ──
    // Lua's parse errors come from Loretta already numbered and are mapped across by
    // LorettaDiagnosticIds, which owns 1-2999 of this group. Anything declared here must start at
    // LorettaDiagnosticIds.FirstOwnSyntaxNumber so the two can never collide.

    /// <summary>
    ///     A story dialog script the game cannot read: a broken chapter header, or a command before the first.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Measured in Forces of Corruption: the game reads a dialog script as one stream of words, split at
    ///         space, tab, CR, LF, and <c>]</c>. A line break only separates words. A chapter header is the word
    ///         <c>[CHAPTER</c>, in any letter case, followed by its number as the next word; the closing <c>]</c>
    ///         only ends the number. A word starting with <c>[</c> that is not exactly <c>[CHAPTER</c>, such as
    ///         <c>[ CHAPTER</c>, <c>[CHAPTER1</c>, or <c>[FOO]</c>, is no keyword, and the game stops reading and
    ///         drops the whole script without a message. Every chapter of it is then missing in the game.
    ///     </para>
    ///     <para>
    ///         A command before the first chapter header is added to a chapter that does not exist: the game reads
    ///         through an unset pointer, which is inferred to crash it.
    ///     </para>
    ///     <para>
    ///         Any other word that is no command is <c>aetswg-002-0016</c>. This server reports each such word and
    ///         reads on from the next line, so the rest of the script is still checked.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId DialogParseError = new(DiagnosticGroup.Syntax, 3000);

    // An XML file the game's own reader rejects: the game drops the whole file, every object in it
    // with it. Where EaW and FoC differ (a mismatched end tag) the stricter FoC rule applies.

    /// <summary>A file whose first <c>&lt;</c> does not open an XML declaration.</summary>
    /// <remarks>
    ///     Measured in the game's XML reader: everything before the first <c>&lt;</c> is skipped, and that
    ///     <c>&lt;</c> must be followed by <c>?</c>. The declaration is then skipped to the next <c>&gt;</c>,
    ///     so its content is not checked. Without it the game drops the whole file and every object in it.
    ///     A quick fix inserts <c>&lt;?xml version="1.0"?&gt;</c> after any byte order mark, or moves a
    ///     declaration that stands behind a comment or other markup to the top.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId XmlMissingDeclaration = new(DiagnosticGroup.Syntax, 3001);

    /// <summary>An end tag that names an element other than the one its start tag opens.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured in the game's XML reader: an end tag must repeat the name of the element it closes. Forces
    ///         of Corruption drops the whole file and every object in it, so the finding is an error. Empire at War
    ///         reads the file and logs a message, so in an Empire at War project the finding is a warning.
    ///     </para>
    ///     <para>
    ///         Where the end tag names an element still open further up, the elements between the two were never closed:
    ///         the finding sits on the innermost of them, and a quick fix closes them. Otherwise a quick fix
    ///         renames the end tag or removes it, whichever lets the game read further into the file. An end tag
    ///         that differs from its start tag only in letter case is <c>aetswg-012-3003</c>.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId XmlEndTagMismatch = new(DiagnosticGroup.Syntax, 3002);

    /// <summary>An end tag differing from its start tag in letter case only.</summary>
    /// <remarks>
    ///     Measured in the game's XML reader: the end tag is compared with the start tag byte for byte, so
    ///     <c>&lt;/name&gt;</c> does not close <c>&lt;Name&gt;</c>. As for any other mismatched end tag, Forces of
    ///     Corruption drops the whole file and every object in it, and Empire at War reads the file with a message,
    ///     so the finding is a warning in an Empire at War project. Its own ID because the cause and the fix
    ///     differ: a quick fix renames the end tag to the start tag's spelling.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId XmlEndTagCaseMismatch = new(DiagnosticGroup.Syntax, 3003);

    /// <summary>An end tag outside any element, or where a start tag is expected.</summary>
    /// <remarks>
    ///     Measured in the game's XML reader: an end tag before the root element or after it closes
    ///     nothing, and the game drops the whole file and every object in it. A quick fix removes the end
    ///     tag.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId XmlStrayEndTag = new(DiagnosticGroup.Syntax, 3004);

    /// <summary>No root element, or a root element without child elements.</summary>
    /// <remarks>
    ///     Measured in the game's XML reader: a file needs one root element, and the root needs at least
    ///     one child element. A file with neither, a root that closes itself, or a root holding only text
    ///     or comments is dropped as a whole.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId XmlEmptyRoot = new(DiagnosticGroup.Syntax, 3005);

    /// <summary>A second root element.</summary>
    /// <remarks>
    ///     Measured in the game's XML reader: a file holds one root element. An element after the root has
    ///     closed makes the game drop the whole file, the first root's objects included.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId XmlMultipleRoots = new(DiagnosticGroup.Syntax, 3006);

    /// <summary>An attribute the game's reader cannot read.</summary>
    /// <remarks>
    ///     Measured in the game's XML reader: an attribute is <c>name="value"</c>, with an <c>=</c> and
    ///     double quotes. An attribute without <c>=</c>, a value without an opening double quote, a value in
    ///     single quotes, and a <c>/</c> in a start tag not followed by <c>&gt;</c> each make the game drop
    ///     the whole file. For single quotes a quick fix uses double quotes, unless the value holds a double
    ///     quote itself.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId XmlAttributeSyntax = new(DiagnosticGroup.Syntax, 3007);

    /// <summary><c>--</c> inside a comment, or a comment never closed.</summary>
    /// <remarks>
    ///     Measured in the game's XML reader: a comment ends at the first <c>--</c>, which must be followed by
    ///     <c>&gt;</c>. Two hyphens anywhere else in a comment, or a comment without its end, make the game
    ///     drop the whole file. Commenting out a block that holds a comment of its own does this. A quick fix
    ///     separates the hyphens.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId XmlCommentSyntax = new(DiagnosticGroup.Syntax, 3008);

    /// <summary>A file that ends inside markup or before an element is closed.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured in the game's XML reader: a file that ends inside the declaration, a start tag, an
    ///         attribute, or other markup, that ends in an end tag without its <c>&gt;</c>, or that leaves an
    ///         element open is dropped as a whole.
    ///     </para>
    ///     <para>
    ///         An element never closed is found at the end of the file, where the game notices it. Where an element
    ///         below the root sits inside another of its own name, the end tag went missing there: the game pairs
    ///         every later end tag one level off, and the finding names that element. A quick fix closes it.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId XmlUnexpectedEndOfFile = new(DiagnosticGroup.Syntax, 3009);

    /// <summary>A Lua script that does not parse.</summary>
    /// <remarks>
    ///     <para>
    ///         Reported by the Lua analyzer while it runs. Without it, this server's own parser reports the same
    ///         errors under the numbers below 3000 of this group, so one parser speaks on syntax at a time. Both
    ///         parsers read Lua 5.1; syntax the game's Lua 5.0 does not parse is <c>aetswg-012-3011</c>.
    ///     </para>
    ///     <para>
    ///         Measured in the game: a script that fails to parse fails to load, and the game attaches no script.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaSyntaxError = new(DiagnosticGroup.Syntax, 3010);

    /// <summary>
    ///     Lua syntax that the game's Lua 5.0 does not parse and this server's parser or the Lua analyzer accepts.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Measured on the game's own Lua 5.0.2 lexer and parser: the length operator <c>#</c>, the modulo
    ///         operator <c>%</c>, <c>...</c> as an expression, and long strings with <c>=</c> levels such as
    ///         <c>[=[</c> do not parse. A script holding one fails to load, and the game attaches no script.
    ///     </para>
    ///     <para>
    ///         A long comment with <c>=</c> levels, <c>--[=[</c>, is a line comment to Lua 5.0. On one line nothing
    ///         changes; over several, every line after the first is read as code.
    ///     </para>
    ///     <para>
    ///         A label, <c>::name::</c>, is Lua 5.2. The game's parser takes a statement to start with <c>(</c> or
    ///         a name, so a label does not parse. The Lua 5.0 manual allows <c>break</c> and <c>return</c> only as
    ///         the last statement of a block. That a statement after one keeps the script from loading follows from
    ///         the manual and is not measured in the game.
    ///     </para>
    ///     <para>
    ///         This server's parser and the analyzer read Lua 5.1. Both accept everything above except a label,
    ///         which only the analyzer accepts, and a statement after <c>return</c>, which only this server's
    ///         parser accepts. This rule is the only one to report the rest. A label and a statement after
    ///         <c>return</c> are each reported here while the parser that accepts them speaks on syntax, and by the
    ///         other parser as a syntax error otherwise. None of the shipped Empire at War or Forces of Corruption
    ///         scripts uses any of this syntax.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaSyntaxNotInLua50 = new(DiagnosticGroup.Syntax, 3011);

    /// <summary>A line of a story dialog script that the game skips as part of the comment before it.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured in Forces of Corruption: where the game expects a command, a word starting with <c>#</c>
    ///         starts a comment, and the game skips the rest of the line by reading to the next CR or LF. Line
    ///         breaks before that text are skipped first. When nothing but the line break follows the comment's
    ///         first word, the skip finds the line empty and takes the next line instead. <c>#</c> or <c>#note</c>
    ///         alone on a line, or with one space after it, does this. Blank lines between the two make no
    ///         difference. This follows from the C library's <c>strtok</c>, which the game reads the script with.
    ///     </para>
    ///     <para>
    ///         Reported on the skipped line when it holds more than another comment. A comment with a second word,
    ///         such as <c># note</c>, skips only its own line. One shipped Forces of Corruption script has comments
    ///         that skip the next line, each of them another comment.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId DialogCommentSwallowsLine = new(DiagnosticGroup.Syntax, 3012);

    // ── XML strictness ──
    // The game reads the file. Either standard XML tools reject it, or the game reads less or
    // something else than the document shows. Warnings, so silencing the group keeps every lost
    // file above visible.

    /// <summary>An XML declaration that ends in <c>&gt;</c> instead of <c>?&gt;</c>.</summary>
    /// <remarks>
    ///     Measured in the game's XML reader: the declaration is skipped to its first <c>&gt;</c>, so the game
    ///     reads the file either way. Standard XML tools reject it. A quick fix adds the <c>?</c>, which
    ///     changes nothing the game reads. Three shipped files of each game have it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId XmlMalformedDeclaration = new(DiagnosticGroup.XmlStrictness, 1);

    /// <summary>An <c>&amp;</c> that starts no entity reference.</summary>
    /// <remarks>
    ///     The game reads a value as the text written, with no entity decoding, so the <c>&amp;</c> is a plain
    ///     character to it. Standard XML tools reject the file. Escaping it as <c>&amp;amp;</c> would make the
    ///     game read those five characters instead, so there is no quick fix. No shipped file has one.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId XmlStrayAmpersand = new(DiagnosticGroup.XmlStrictness, 2);

    /// <summary>Any other construct the game reads and standard XML tools reject.</summary>
    /// <remarks>
    ///     A file the game reads is also read by a standard XML reader, and the first error of that reader is
    ///     reported here with its own wording, unless it is <c>aetswg-015-0001</c> or <c>aetswg-015-0002</c>. Only
    ///     the first is reported, since a standard reader stops at it. No shipped file has one.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId XmlStrictOnly = new(DiagnosticGroup.XmlStrictness, 3);

    /// <summary>Text after a child element, which the game skips.</summary>
    /// <remarks>
    ///     Measured in the game's XML reader: an element's value is the text before its first child element. Text
    ///     after a child is skipped with a log message, so the game reads no value from it. A quick fix removes it.
    ///     Two shipped Empire at War files and eight Forces of Corruption files have it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId XmlCharacterDataAfterChild = new(DiagnosticGroup.XmlStrictness, 4);

    /// <summary>A value ending in a whitespace character the game does not trim.</summary>
    /// <remarks>
    ///     Measured in the game's XML reader: a value is trimmed of space, tab, CR, and LF only. Any other
    ///     whitespace at its end, such as a no-break space or a form feed, stays part of the value, so a name
    ///     ending in one names another object. A quick fix removes the character. One shipped Forces of Corruption
    ///     file has one.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId XmlUntrimmedValueCharacter = new(DiagnosticGroup.XmlStrictness, 5);

    /// <summary>A comment inside a value.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured in the game's XML reader: a comment between two parts of a value is cut out and the
    ///         text on both sides joined, so the game reads the value as if the comment were not there. A
    ///         standard XML reader returns two text nodes, so another tool may read only one of them. A quick
    ///         fix moves the comment above the element, which changes nothing the game reads.
    ///     </para>
    ///     <para>
    ///         Common practice in mods, and eight times in the shipped files of each game, so off by default:
    ///         a project's <c>.aetswg/suppressions.json</c> holds an entry for it from the start, and deleting
    ///         that entry turns it on.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId XmlCommentInsideValue = new(DiagnosticGroup.XmlStrictness, 6);

    // ── Suppression ──
    // Suppression reporting on itself. These are the only diagnostics a user can silence into
    // silence about silencing, which is why they are worth having: without them a mistyped
    // directive looks exactly like a diagnostic that refuses to go away.

    /// <summary>An entry in a suppression directive that is no rule ID or group wildcard.</summary>
    /// <remarks>
    ///     <para>
    ///         A suppression directive is a comment in an XML file, a Lua script, or a story dialog script. It
    ///         starts with <c>aetswg:suppress</c>, <c>aetswg:suppress-object</c>, or <c>aetswg:suppress-file</c>,
    ///         followed by a comma-separated list of rules and optionally <c>reason::</c> and a text. Each entry is
    ///         a rule ID such as <c>aetswg-004-0001</c> or a group wildcard such as <c>aetswg-004-*</c>.
    ///     </para>
    ///     <para>
    ///         An entry in neither form silences nothing, and is reported once on the directive's line; the other
    ///         entries of the list still apply. An entry in the right form that names no rule, no group, or a
    ///         retired rule is <c>aetswg-013-0003</c>. Like every rule, this one can be suppressed, and
    ///         <c>aetswg-013-*</c> silences the whole group.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId SuppressionUnknownRule = new(DiagnosticGroup.Suppression, 1);

    /// <summary>A suppression directive that names no rule.</summary>
    /// <remarks>
    ///     A comment holding <c>aetswg:suppress</c>, <c>aetswg:suppress-object</c>, or <c>aetswg:suppress-file</c>
    ///     with no entry before the end of the comment or before <c>reason::</c> silences nothing. A directive
    ///     whose entries are all invalid is reported as <c>aetswg-013-0001</c>, once per entry.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId SuppressionNoRules = new(DiagnosticGroup.Suppression, 2);

    /// <summary>A suppression entry naming no rule, no group, or a retired rule.</summary>
    /// <remarks>
    ///     <para>
    ///         An entry in the form of a rule ID or a group wildcard silences nothing when no rule has that ID, no
    ///         group that number, or the rule is retired. A retired rule is reported nowhere, and its number is
    ///         never given to another rule. The finding says which of the three it is. A retired rule's description
    ///         says why it was retired.
    ///     </para>
    ///     <para>
    ///         The entry stays in the directive and the other entries of the list still apply. Reported once per
    ///         entry, on the directive's line. Such an entry in <c>.aetswg/suppressions.json</c> is held to the
    ///         same check and reported, with its cause, in a notification once per session.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId SuppressionNoSuchRule = new(DiagnosticGroup.Suppression, 3);

    // ── Preview ──
    // What the model preview found while assembling a subject. Keyed by problem KIND rather than
    // by the site that reports it: two places report "this .alo would not parse", and a reader
    // silencing that is silencing one thing, not two. A preview problem has no line in a file, so
    // only .aetswg/suppressions.json silences it, in the panel and in the Problems view alike.

    /// <summary>A preview subject that resolves to nothing.</summary>
    /// <remarks>
    ///     The preview opens an object by name, a model file, or an animation file. Reported when no object of that
    ///     name is indexed, when no catalogued model's skeleton fits the animation, or when the request names none
    ///     of the three. The preview then has nothing to draw.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PreviewSubjectNotFound = new(DiagnosticGroup.Preview, 1);

    /// <summary>A model the preview subject names that is in none of the places files are read from.</summary>
    /// <remarks>
    ///     The object's tactical model, or the model file opened directly, is in neither the project nor the game
    ///     data the server reaches. The finding names the places files are read from. A hardpoint's missing model
    ///     is <c>aetswg-014-0008</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PreviewModelNotFound = new(DiagnosticGroup.Preview, 2);

    /// <summary>A file opened as a model that is neither an Alamo model nor a particle system.</summary>
    /// <remarks>
    ///     The file's root chunk ID is neither a model's nor a particle system's, so nothing in it can be
    ///     drawn. A renamed or truncated file looks like this.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PreviewNotAModel = new(DiagnosticGroup.Preview, 3);

    /// <summary>A model or particle file that is there but cannot be read.</summary>
    /// <remarks>
    ///     The file is found and has the right kind, but its chunks do not parse; the finding gives the reader's
    ///     error. An error where the file itself is the subject, such as a particle file of the project in the
    ///     editor's Problems view. A warning where only part of the preview is lost: the camera presets the model
    ///     carries, or the effects on a model whose geometry is reported on its own.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PreviewModelUnreadable = new(DiagnosticGroup.Preview, 4);

    /// <summary>A preview subject whose variant chain runs in a cycle.</summary>
    /// <remarks>
    ///     The object's <c>Variant_Of_Existing_Type</c> chain leads back to an object already in it, so the
    ///     merged object, and with it the assembled scene, may be incomplete. The message names the object
    ///     the cycle runs through.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PreviewInheritanceCycle = new(DiagnosticGroup.Preview, 5);

    /// <summary>A preview subject that declares no tactical model.</summary>
    /// <remarks>
    ///     Neither the object nor its variant chain names a tactical model, and no map environment the
    ///     preview was opened for gives one, so there is nothing to draw. A galactic model alone does not
    ///     count: the preview assembles the tactical unit.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PreviewNoTacticalModel = new(DiagnosticGroup.Preview, 6);

    /// <summary>A hardpoint the preview subject lists that is defined nowhere.</summary>
    /// <remarks>
    ///     The object's hardpoint list names a hardpoint that no <c>HardPoint</c> in the project or the
    ///     game data defines, so the preview draws nothing for it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId PreviewHardpointNotDefined = new(DiagnosticGroup.Preview, 7);

    /// <summary>A hardpoint whose <c>Model_To_Attach</c> is in none of the places files are read from.</summary>
    /// <remarks>
    ///     The hardpoint stays in the scene, marked as unresolved, so the missing part is visible where it belongs.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId PreviewHardpointModelNotFound =
        new(DiagnosticGroup.Preview, 8);

    /// <summary>A hardpoint naming no <c>Attachment_Bone</c> and losing its model or its place as a result.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured in the game (Forces of Corruption x64, 2024 release): a hardpoint with no attachment bone
    ///         is attached to nothing. It is placed at its <c>Fire_Bone_A</c>, or at the map origin when that is
    ///         unset too, and its <c>Model_To_Attach</c> is never attached.
    ///     </para>
    ///     <para>
    ///         Reported when the hardpoint names a model, or names no fire bone either. One placed at its fire bone
    ///         with no model loses nothing and is not reported: every shipped hardpoint without an attachment bone
    ///         has that shape, 45 in Empire at War and 88 in Forces of Corruption. A targetable hardpoint without
    ///         one is <c>aetswg-014-0019</c>.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PreviewHardpointNoBone = new(DiagnosticGroup.Preview, 9);

    /// <summary>A hardpoint naming an <c>Attachment_Bone</c> the hull's model does not have.</summary>
    /// <remarks>
    ///     The hardpoint's <c>Attachment_Bone</c> is no bone of the hull's model, so the preview cannot place the
    ///     hardpoint on it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId PreviewHardpointBoneMissing =
        new(DiagnosticGroup.Preview, 10);

    /// <summary>A death clone the preview subject names that is defined nowhere.</summary>
    /// <remarks>
    ///     A <c>Death_Clone</c> entry names an object that the project and the game data do not define, so the
    ///     preview shows no wreck for the entry's damage type. An entry naming no object is skipped.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId PreviewDeathCloneNotDefined =
        new(DiagnosticGroup.Preview, 11);

    /// <summary>A breakoff prop a hardpoint names that is defined nowhere.</summary>
    /// <remarks>
    ///     A hardpoint's <c>Death_Breakoff_Prop</c> names an object that the project and the game data do
    ///     not define, so the preview shows no wreckage breaking off for it. Reported once per prop, however
    ///     many hardpoints name it.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId PreviewBreakoffPropNotDefined =
        new(DiagnosticGroup.Preview, 12);

    /// <summary>A projectile the preview subject fires that is defined nowhere.</summary>
    /// <remarks>
    ///     A weapon of the object or of one of its hardpoints names a projectile type that the project and
    ///     the game data do not define, so the preview has no projectile to show for it. Reported once per
    ///     projectile.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId PreviewProjectileNotDefined =
        new(DiagnosticGroup.Preview, 13);

    /// <summary>
    ///     An effect whose bone name carries the prefix of an ability the preview subject does not declare.
    /// </summary>
    /// <remarks>
    ///     A particle effect in the model whose bone name starts with an ability's prefix belongs to that ability.
    ///     When the object declares no such ability, the effect is bound to nothing. Information only: a model
    ///     carrying effects for abilities the object does not use is common, and <c>Ev_mdu_fieldgen</c> in the
    ///     shipped files is one.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId PreviewUnboundAbilityEffect =
        new(DiagnosticGroup.Preview, 14);

    /// <summary>A hardpoint type with no targeting reticle in GameConstants.</summary>
    /// <remarks>
    ///     Checked for the types of the targetable hardpoints the object has. GameConstants maps reticle art
    ///     to hardpoint types, and maps none to this one, so the preview draws no reticle over those
    ///     hardpoints.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId PreviewNoReticleForType = new(DiagnosticGroup.Preview, 15);

    /// <summary>An animation override whose model's skeleton differs from the hull's.</summary>
    /// <remarks>
    ///     <para>
    ///         The object takes its animations from another model, and the two models' bone lists differ. Measured
    ///         in the game (Forces of Corruption x64, 2024 release): a clip's tracks are bound to bones by
    ///         position, and no bone name is compared. The clips play either way, and where the two skeletons put
    ///         different bones at one position, a clip moves whichever bone the hull has there.
    ///     </para>
    ///     <para>
    ///         Information only, since many shipped units animate correctly this way. Compared only when both
    ///         models are catalogued. <c>aetswg-004-0027</c> checks each clip the game loads against the hull.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId PreviewAnimationSkeletonMismatch =
        new(DiagnosticGroup.Preview, 16);

    /// <summary>An object with a <c>WEAPON</c> behaviour whose model has no <c>MuzzleA</c> bone.</summary>
    /// <remarks>
    ///     Nothing in the XML says where such an object's shot leaves from: the preview takes the hull's
    ///     <c>MuzzleA_#</c> bones, one per volley. With none, the preview shows no weapon for the object.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId PreviewNoMuzzleBones = new(DiagnosticGroup.Preview, 17);

    /// <summary>An ability icon that is in neither the mega texture nor the loose icon sources.</summary>
    /// <remarks>
    ///     The ability names its icon with <c>Alternate_Icon_Name</c>, and no icon of that name is in the
    ///     project's mega texture or its icon sources. The preview draws a missing-art marker in its place.
    ///     An ability that names no icon is not checked, since the name the game derives for it is not
    ///     known for certain.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId PreviewAbilityIconNotFound =
        new(DiagnosticGroup.Preview, 18);

    /// <summary>A targetable hardpoint naming no <c>Attachment_Bone</c>.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured in the game (Forces of Corruption x64, 2024 release): the hardpoint is attached to nothing.
    ///         Its targeting reticle consults only the attachment bone and is drawn in the top-left corner of the
    ///         screen. Damage reads no bone, so the hardpoint is hit only where the game places it: at its
    ///         <c>Fire_Bone_A</c>, or at the map origin when that is unset too. No shot reaches the origin, so a
    ///         unit that dies only once its hardpoints are destroyed cannot be killed.
    ///     </para>
    ///     <para>
    ///         Its own ID, apart from <c>aetswg-014-0009</c>, so that suppressing a sloppily placed hardpoint does
    ///         not silence a unit that cannot be killed.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PreviewTargetableHardpointNoBone =
        new(DiagnosticGroup.Preview, 19);

    /// <summary>A damage stage the preview subject declares that its model tags nothing for.</summary>
    /// <remarks>
    ///     <para>
    ///         No bone or mesh in the hull's model carries the <c>_ALT&lt;n&gt;</c> tag of a stage in
    ///         <c>Land_Damage_Alternates</c>. Read from the model catalogue the editor's <c>aetswg-007-0010</c>
    ///         reads too, so the two cannot disagree; silent for a model that is not catalogued.
    ///     </para>
    ///     <para>
    ///         One direction only: a model tagging more stages than the object declares is not reported. The hull
    ///         only: a hardpoint's model does not answer for a stage.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId PreviewDamageStageNotInModel =
        new(DiagnosticGroup.Preview, 20);

    /// <summary>A destroyable hardpoint with no <c>Collision_Mesh</c>, which no shot can reach.</summary>
    /// <remarks>
    ///     <para>
    ///         Measured in the game: damage finds the hardpoint it hits by name, comparing the name of the mesh hit
    ///         with each hardpoint's <c>Collision_Mesh</c> without regard to letter case. An empty
    ///         <c>Collision_Mesh</c> fails before that comparison, whether or not the shot was aimed at the
    ///         hardpoint, so the hardpoint is never destroyed. A unit that dies with its hardpoints then never dies
    ///         through them: the check that all are destroyed counts every destroyable one, and does not ask
    ///         whether it can be reached.
    ///     </para>
    ///     <para>
    ///         A <c>Collision_Mesh</c> the model lacks is not this rule: a shot aimed at the hardpoint uses the
    ///         hardpoint's own value, so it still lands. The editor reports that case as <c>aetswg-007-0004</c>, a
    ///         warning. Not reported for a unit that does not die with its hardpoints.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId PreviewHardpointUnreachable =
        new(DiagnosticGroup.Preview, 21);

    /// <summary>A particle file holding a chunk or property the game's reader has no case for.</summary>
    /// <remarks>
    ///     Measured in the game's reader: the system, each emitter, and the property block skip an unknown ID, so
    ///     the file loads and the setting does nothing. What the setting is meant to be is not known, so the
    ///     finding is a warning. Reported once per chunk or property, naming the emitters that carry it, in the
    ///     preview and, for a particle file in the project, in the editor's Problems view. Two shipped files carry
    ///     one such property.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId PreviewParticleUnreadByGame =
        new(DiagnosticGroup.Preview, 22);

    /// <summary>A particle file holding known data the game does not apply.</summary>
    /// <remarks>
    ///     Measured in the game's reader: the Particle Editor's link group is skipped like an unknown chunk, and
    ///     property 0x06 is read past by its length. Both are Particle Editor state and do nothing in the game, so
    ///     this is information. Reported once per chunk or property, naming the emitters that carry it, in the
    ///     preview and, for a particle file in the project, in the editor's Problems view.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Information)]
    public static readonly DiagnosticId PreviewParticleIgnoredByGame =
        new(DiagnosticGroup.Preview, 23);

    /// <summary>Animation files the game data lists for the previewed model that cannot be read.</summary>
    /// <remarks>
    ///     The asset catalogue lists the clips, and no project, game folder, or archive the server reaches holds
    ///     them, so the model opens without them. Reported once per subject, naming the files and the places files
    ///     are read from: a clip that is not offered otherwise looks like one that never existed.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId PreviewAnimationFilesUnread =
        new(DiagnosticGroup.Preview, 24);

    // ── Lua analyzer ──
    // What the Lua analyzer (emmylua_ls) reports that holds for any Lua, whatever the engine binds:
    // one id per analyzer rule, numbered in the order a rule was adopted, never renumbered. A rule
    // that rests on the engine stubs' types stays out until the stubs carry it (measured on vanilla
    // FoC: those are the bulk, and noise). LuaAnalyzerRulePolicy holds the mapping.

    /// <summary>A local, local function, parameter, or loop variable that is never used.</summary>
    /// <remarks>
    ///     Reported by the Lua analyzer, with its own message. Covers the parameters of a global function and the
    ///     implicit <c>self</c> of a function defined with a colon. A name starting with an underscore is never
    ///     reported, and neither is a local that is only assigned again: an assignment counts as a use.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Hint)]
    public static readonly DiagnosticId LuaAnalyzerUnused = new(DiagnosticGroup.LuaAnalyzer, 1);

    /// <summary>A local declared with the name of a local already in scope.</summary>
    /// <remarks>
    ///     Reported by the Lua analyzer, with its own message. Covers a second local in the same block, a
    ///     local in an inner block, a local in a function body named like a parameter, and one in a loop body
    ///     named like the loop variable. Lua accepts each; the new local hides the old one from that point on.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Hint)]
    public static readonly DiagnosticId LuaAnalyzerRedefinedLocal = new(DiagnosticGroup.LuaAnalyzer, 2);

    /// <summary>A label declared twice.</summary>
    /// <remarks>
    ///     Reported by the Lua analyzer, with its own message. Labels are not Lua 5.0, which the game runs, or Lua
    ///     5.1, which the analyzer reads; every label is <c>aetswg-012-3011</c>. Measured on <c>emmylua_ls</c>
    ///     0.25.1: no duplicate label was reported, at the top of a script, in a function, or in a block, with the
    ///     rule on or off.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaAnalyzerRedefinedLabel = new(DiagnosticGroup.LuaAnalyzer, 3);

    /// <summary>Code after a statement that always leaves its block.</summary>
    /// <remarks>
    ///     Reported by the Lua analyzer, with its own message. Measured on <c>emmylua_ls</c> 0.25.1: nothing was
    ///     reported after <c>do return end</c>, <c>error</c>, <c>while true do end</c>, an <c>if</c> whose every
    ///     branch returns, or <c>break</c>, with the rule on or off. A statement directly after <c>return</c> or
    ///     <c>break</c> does not parse in Lua 5.0 and is a syntax error, <c>aetswg-012-3010</c> or
    ///     <c>aetswg-012-3011</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Hint)]
    public static readonly DiagnosticId LuaAnalyzerUnreachableCode = new(DiagnosticGroup.LuaAnalyzer, 4);

    /// <summary>A multiple assignment with more targets than values.</summary>
    /// <remarks>
    ///     Reported by the Lua analyzer, with its own message. Lua assigns <c>nil</c> to the targets left over. A
    ///     call as the last value returns any count, so <c>local a, b = f()</c> is not reported; neither are more
    ///     values than targets, whose extra values Lua discards. Covers local and global targets.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaAnalyzerUnbalancedAssignments = new(DiagnosticGroup.LuaAnalyzer, 5);

    /// <summary>A table constructor giving one key twice.</summary>
    /// <remarks>
    ///     Reported by the Lua analyzer, with its own message, on each occurrence. Covers a named field and a
    ///     bracketed string of the same name, such as <c>k = 1</c> and <c>["k"] = 2</c>, and the same bracketed key
    ///     twice. Where a positional field also fills a bracketed number, as in <c>{ [1] = "y", "x" }</c>, only the
    ///     bracketed one is marked. The Lua 5.0 manual does not say which value a repeated key keeps.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaAnalyzerDuplicateIndex = new(DiagnosticGroup.LuaAnalyzer, 6);

    /// <summary>A for loop's control variable assigned inside the loop.</summary>
    /// <remarks>
    ///     Reported by the Lua analyzer, with its own message, on every assignment to a control variable. The Lua
    ///     5.0 manual leaves the behaviour undefined, for numeric and generic loops. The rule is off by default in
    ///     <c>emmylua_ls</c> 0.25.1 and turned on by this server. None of the shipped Empire at War or Forces of
    ///     Corruption scripts assigns to a loop's control variable.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaAnalyzerIterVariableReassign = new(DiagnosticGroup.LuaAnalyzer, 7);

    /// <summary>A malformed annotation comment (<c>---@</c>).</summary>
    /// <remarks>
    ///     Reported by the Lua analyzer, with its own message. Examples are a <c>---@param</c> with no name and a
    ///     function type in <c>---@type</c> that is not closed. A <c>---@class</c> with no name is reported as a
    ///     syntax error, <c>aetswg-012-3010</c>. Annotations are read by the analyzer only; the game reads them as
    ///     comments.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Error)]
    public static readonly DiagnosticId LuaAnalyzerDocSyntaxError = new(DiagnosticGroup.LuaAnalyzer, 8);

    /// <summary>A <c>---@param</c> naming no parameter of the function.</summary>
    /// <remarks>
    ///     Reported by the Lua analyzer, with its own message, on the annotation's name. A
    ///     <c>---@param ...</c> on a function without <c>...</c> is not reported. Annotations are read by the
    ///     analyzer only; the game reads them as comments.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaAnalyzerUndefinedDocParam = new(DiagnosticGroup.LuaAnalyzer, 9);

    /// <summary>A <c>---@field</c> declared twice on one class.</summary>
    /// <remarks>
    ///     Reported by the Lua analyzer, with its own message, on both declarations. Annotations are read by
    ///     the analyzer only; the game reads them as comments.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaAnalyzerDuplicateDocField = new(DiagnosticGroup.LuaAnalyzer, 10);

    /// <summary>An argument past the parameters of the Lua function called.</summary>
    /// <remarks>
    ///     <para>
    ///         Reported by the Lua analyzer, with its own message, on each surplus argument. Lua cuts the arguments
    ///         to the parameters, so the surplus is dropped without a message; a function with <c>...</c> takes any
    ///         count. The shipped scripts pass <c>SpawnList</c> a callback it never takes.
    ///     </para>
    ///     <para>
    ///         Kept only on a call that names a function plainly, and only a function the game does not bind. An
    ///         engine function's calls are <c>aetswg-011-0018</c>. A call through a table member or a method is
    ///         left out, since its receiver may be an engine object.
    ///     </para>
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaAnalyzerRedundantParameter = new(DiagnosticGroup.LuaAnalyzer, 11);

    /// <summary>A member an engine type does not have.</summary>
    /// <remarks>
    ///     Reported by the Lua analyzer, with its own message, and kept only where the analyzer gives the receiver
    ///     an engine type. The game defines all members of an engine type, while a script defines the members of a
    ///     Lua table. The shipped Empire at War scripts have two, <c>Is_Evil</c> on a <c>Player</c> and
    ///     <c>GetFloat</c> on <c>GameRandom</c>.
    /// </remarks>
    [DefaultLevel(DiagnosticLevel.Warning)]
    public static readonly DiagnosticId LuaAnalyzerUndefinedField = new(DiagnosticGroup.LuaAnalyzer, 12);
}
