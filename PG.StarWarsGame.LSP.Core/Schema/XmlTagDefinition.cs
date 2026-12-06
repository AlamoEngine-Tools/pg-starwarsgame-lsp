// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Core.Schema;

public record XmlTagDefinition
{
    public required string Tag { get; init; }
    public required XmlValueType ValueType { get; init; }

    /// <summary>What this tag semantically references. <see cref="ReferenceKind.None" /> for non-reference types.</summary>
    public ReferenceKind ReferenceKind { get; init; }

    /// <summary>Non-null when ReferenceKind is XmlObject - the resolved target type (e.g. Faction, SFXEvent).</summary>
    public GameObjectTypeDefinition? ObjectType { get; init; }

    /// <summary>
    ///     The raw <c>referenceType</c> string from the schema. For <see cref="ReferenceKind.WorkspaceFile" />
    ///     this names the target file-type (e.g. <c>StoryPlotManifest</c>, <c>StoryParser</c>,
    ///     <c>LuaScript</c>) used to build the <see cref="Symbols.WorkspaceFileKey" />. Null when unset.
    /// </summary>
    public string? ReferenceTypeName { get; init; }

    /// <summary>Non-null when ReferenceKind is HardcodedSet - the resolved hardcoded reference set.</summary>
    public HardcodedReferenceSet? HardcodedSet { get; init; }

    /// <summary>Non-null when ReferenceKind is Enum - the resolved enum definition.</summary>
    public EnumDefinition? Enum { get; init; }

    /// <summary>
    ///     Non-null when the <c>referenceType</c> names an object KIND rather than a type: what the
    ///     slot accepts is then a predicate over an object's content, not a type name.
    /// </summary>
    /// <remarks>
    ///     A kind and a type are mutually exclusive - a kind may not share a type's name, which the
    ///     schema tests enforce - so a resolved kind here means <see cref="ObjectType" /> is null
    ///     and the slot narrows by behaviour instead. <see cref="ReferenceTypeName" /> keeps the raw
    ///     name either way, which is what the story graph keys its edges on.
    /// </remarks>
    public ObjectKindDefinition? Kind { get; init; }

    /// <summary>
    ///     The type whose id space this tag's object reference is looked up in: the referenced type,
    ///     or <see cref="GameTypeNames.GameObjectType" /> for a kind, which is a predicate over game
    ///     objects. Null when the tag references no object type.
    /// </summary>
    public string? TargetTypeName => ObjectType?.TypeName ?? (Kind is not null ? GameTypeNames.GameObjectType : null);

    /// <summary>
    ///     Optional semantic refinement of the base <see cref="ValueType" />.
    ///     <see cref="TagSemanticType.Default" /> when no refinement is specified.
    /// </summary>
    public TagSemanticType SemanticType { get; init; }

    /// <summary>
    ///     Ordered list of group keys restricting which hardcoded-set or enum values are valid for this tag.
    ///     Empty means "no restriction." When non-empty, completion providers rank values by their position
    ///     in this list (first group = highest priority) and diagnostics reject values that belong to none
    ///     of the listed groups (values with empty <see cref="HardcodedReferenceSetValue.Groups" /> are always accepted).
    /// </summary>
    public IReadOnlyList<string> ValueGroups { get; init; } = [];

    /// <summary>
    ///     A subset of <see cref="Enum" />'s values that this OWNER accepts. Empty means the whole
    ///     enum, which is the case for every tag that does not narrow it.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         The restriction belongs to the owning type, not to the enum: eleven ability classes
    ///         accept exactly one <c>Activation_Style</c> and say so in their own
    ///         the engine's load-time validation ("The only currently supported Activation_Style is
    ///         Galactic_Automatic."), while the same nine-value enum stays correct everywhere else
    ///         it appears.
    ///     </para>
    ///     <para>
    ///         Narrower than the enum and checked before it, so a value that is legal in the enum
    ///         but not for this owner is still reported. Matched case-insensitively, which is what
    ///         the engine does.
    ///     </para>
    /// </remarks>
    public IReadOnlyList<string> AllowedValues { get; init; } = [];

    /// <summary>Locale → description text (e.g. "en" → "Max hit points…").</summary>
    public IReadOnlyDictionary<string, string> Description { get; init; } = new Dictionary<string, string>();

    /// <summary>Locale → secondary caveat text (e.g. "en" → "Deprecated; use Foo instead.").</summary>
    public IReadOnlyList<SchemaNote> Notes { get; init; } = [];

    /// <summary>If true, this tag may appear more than once under the same parent element; the engine merges all occurrences.</summary>
    public bool MultipleAllowed { get; init; }

    /// <summary>
    ///     The engine matches this tag's name letter by letter. Every other tag matches in any case: the
    ///     engine's tag tables upper-case the name before they look it up. A tag is case-sensitive only
    ///     where a parser of its own compares the name exactly - <c>Active_Plot</c> in a plot manifest.
    /// </summary>
    public bool CaseSensitive { get; init; }

    /// <summary>
    ///     How this tag composes with the same tag on a base object when the enclosing GameObject is a
    ///     variant (declares <c>Variant_Of_Existing_Type</c>). Defaults to <see cref="VariantMode.Replace" />.
    /// </summary>
    public VariantMode VariantMode { get; init; }

    /// <summary>
    ///     What a second occurrence of this tag does outside the variant overlay - repeated inside one
    ///     object, or parsed again into a merged definition. Defaults to <see cref="RepeatMode.REPLACE" />.
    /// </summary>
    public RepeatMode RepeatMode { get; init; }

    /// <summary>
    ///     Optional override that controls how custom named validation handlers compose with the default type handler.
    ///     <c>null</c> means "run all registered handlers for this fact type" (default behaviour).
    /// </summary>
    public TagValidationOverride? ValidationOverride { get; init; }

    /// <summary>
    ///     What each item of a repeating tuple value is, in order; empty for any tag whose value is
    ///     not such a list. The value reads as consecutive groups of this many comma-separated items.
    /// </summary>
    /// <remarks>
    ///     The value type alone cannot say this: <see cref="XmlValueType.TupleList" /> is the engine's
    ///     generic pair list, and its three users hold music events in one case and terrain/model
    ///     pairs in another.
    /// </remarks>
    public IReadOnlyList<TupleSlotDefinition> Slots { get; init; } = [];
}