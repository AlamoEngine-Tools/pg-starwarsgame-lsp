// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Schema;

public enum TagSemanticType
{
    /// <summary>Default: no refinement. Behaviour is identical to the base ValueType alone.</summary>
    Default = 0,

    /// <summary>
    ///     Pipe-separated bitfield combination of enum values (e.g. "Infantry | Vehicle | LandHero").
    ///     Applies to DynamicEnumValue tags that are category/flag masks (DatabaseMapExport Type 14 subset).
    /// </summary>
    FlagList,

    /// <summary>
    ///     Boolean prerequisite expression over game-object references.
    ///     Applies to GameObjectTypeReferenceList tags that support AND/OR/NOT operators.
    ///     Validator implementation deferred until expression syntax is confirmed.
    /// </summary>
    PrerequisiteExpression,

    /// <summary>
    ///     Groups the parent XML objects that share this tag's value under a common key.
    ///     <c>referenceKind</c> and <c>referenceType</c> in YAML identify the type of objects being grouped.
    ///     No unresolved-reference diagnostic is emitted; instead a
    ///     <see cref="PG.StarWarsGame.LSP.Core.Symbols.GroupMembership" />
    ///     entry is produced linking the group key to the parent object's definition position.
    /// </summary>
    ReferenceGroup,

    /// <summary>
    ///     Declares that the enclosing GameObject is a variant of an existing object: the tag's value
    ///     is the id of the base object (which must be the same GameObject type). The variant inherits
    ///     the base's tags, then applies its own per the each tag's <see cref="VariantMode" />.
    ///     <c>referenceKind</c> is <c>xmlObject</c>; the target type is the enclosing object's own type,
    ///     resolved from the ancestor chain rather than a fixed <c>referenceType</c>.
    /// </summary>
    VariantParent,

    /// <summary>
    ///     The reference target is scoped to the enclosing game object: the parser prefixes the target
    ///     name with the owning object's ID and a <c>$</c> separator (e.g. <c>MY_UNIT$Medic_Healing</c>).
    ///     Used by <c>GUI_Activated_Ability_Name</c> to cross-reference an ability defined in the same
    ///     game object's <c>Abilities</c> list without colliding with same-named abilities in other units.
    ///     Display layers strip the owner prefix when showing the value to the user.
    /// </summary>
    OwnerScopedReference,

    /// <summary>
    ///     The mirror image of <see cref="OwnerScopedReference" />: the tag names an owner-scoped symbol
    ///     (an ability) by its bare name, and the engine accepts any ability with that name regardless of
    ///     which object defines it. Used by the galactic ability lists in GameConstants
    ///     (<c>Activated_Sabotage_Ability_Names</c> and friends) and <c>BlackMarketItem.Ability_Names</c>.
    ///     Because abilities are indexed as <c>{ownerId}$Name</c>, a bare name resolves against nothing,
    ///     so the parser records these references with the
    ///     <see cref="PG.StarWarsGame.LSP.Core.Symbols.OwnerAgnosticReferenceId" /> marker and resolution
    ///     goes through <see cref="PG.StarWarsGame.LSP.Core.Symbols.GameIndex.ResolveOwnerAgnostic" />.
    /// </summary>
    OwnerAgnosticReference,

    /// <summary>
    ///     The list holds repeated (object, mode) pairs flattened into one comma-separated value,
    ///     e.g. <c>Fondor, land, Geonosis, land, Jabiim, space</c>: every even slot names an object
    ///     (<c>referenceType</c>), every odd slot the literal <c>land</c> or <c>space</c> it applies
    ///     in (<c>AutoresolveExclusionMode</c> - the engine compares with those two words only, not
    ///     with the story battle modes). Used by <c>Campaign.Autoresolve_Exclusion_Locations</c>.
    ///     Refines the canonical <see cref="XmlValueType.TypeReferenceList" /> rather than being a
    ///     value type of its own - the engine has no such type, only a list whose tokens alternate in
    ///     meaning.
    /// </summary>
    PlanetModePairList,

    /// <summary>
    ///     A <see cref="ReferenceKind.WorkspaceFile" /> tag whose value is an additive, flat
    ///     comma-separated <c>Faction, PlotFile[, Faction, PlotFile ...]</c> tuple list: every even
    ///     slot names a faction (not a file), every odd slot is a plot-manifest file reference.
    ///     Used by <c>Campaign.Story_Name</c> (the engine's <c>Get_Faction_Story_Name</c>). Unlike
    ///     the space-normalising list split, this splits on commas ONLY, so file paths with
    ///     <c>\</c> or <c>/</c> separators stay intact.
    /// </summary>
    FactionPlotFilePairList,

    /// <summary>
    ///     A <c>Faction, MarkupName</c> pair where only the leading faction is an indexable object.
    ///     Used by <c>Campaign.Markup_Filename</c>: slot 0 names a <c>Faction</c>; slot 1 names the
    ///     AI galactic perception markup the engine loads from
    ///     <c>Data/XML/AI/GalacticMarkup/&lt;MarkupName&gt;.xml</c>. The AI tree is not indexed yet,
    ///     so slot 1 is left unmodelled rather than reported as a missing reference. Refines
    ///     <see cref="XmlValueType.NameReferenceList" />.
    /// </summary>
    FactionMarkupPairList,

    /// <summary>
    ///     A <c>Faction, AIPlayerType</c> pair: slot 0 names a <c>Faction</c> object, slot 1
    ///     the AI player type the faction is played by. Used by <c>Campaign.AI_Player_Control</c>,
    ///     which repeats - one tag per faction - rather than carrying several pairs in one value.
    ///     The engine reads the value as a plain name list (<see cref="XmlValueType.NameReferenceList" />)
    ///     and pairs it up where it is used. Measured across both shipped corpora this tag is a pair
    ///     in all 484 occurrences (178 eaw, 306 foc) and never longer, which is what makes reading
    ///     slot 1 positionally safe.
    /// </summary>
    FactionAiPlayerPairList,

    /// <summary>
    ///     A <c>Planet, Number</c> pair carried by the per-faction reader. Used by
    ///     <c>Campaign.Corruption_Level_Override</c>: the engine parses it with the same reader as
    ///     <c>Starting_Credits</c> (<see cref="XmlValueType.PerFactionValue" />), but its only
    ///     consumer looks slot 0 up as an object type and requires a planet. So slot 0 resolves
    ///     against the tag's own <c>referenceType</c>, never against the Faction pool.
    /// </summary>
    PlanetValuePair,

    /// <summary>
    ///     The enclosing object becomes a copy of the object the value names, of its own type, at the
    ///     tag's place in the object: every tag before it is discarded, a single value after it replaces
    ///     the copy's, and a list tag after it follows its repeat rule against the copy's. The object
    ///     keeps its own name. A second such tag copies again. Used by <c>SFXEvent.Use_Preset</c>.
    ///     Measured in the 2024 engine: the copy is made while the event is parsed, from events already
    ///     registered, and a name that resolves to nothing leaves the event as parsed so far.
    /// </summary>
    PresetCopy,

    /// <summary>
    ///     Marks an object as a preset to copy from. A copy made through a <see cref="PresetCopy" /> tag
    ///     does not carry it: the engine clears it on the copy, and only a tag written after the copy
    ///     sets it again. Used by <c>SFXEvent.Is_Preset</c>.
    /// </summary>
    PresetFlag
}