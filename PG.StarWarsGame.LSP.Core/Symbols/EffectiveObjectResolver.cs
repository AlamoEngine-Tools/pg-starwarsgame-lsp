// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Core.Symbols;

/// <summary>
///     Merges an object with its <c>Variant_Of_Existing_Type</c> base chain into a single effective object.
///     Source-agnostic: workspace tags come from the injected <see cref="IVariantTagSource" /> and shadow
///     baseline tags from <see cref="BaselineIndex.ObjectTags" />. Detects cycles in the base chain.
///     An object that copies a preset (<see cref="TagSemanticType.PresetCopy" />, <c>SFXEvent.Use_Preset</c>)
///     is composed the way the engine parses it instead: the preset's tags, then its own after the copy.
/// </summary>
public sealed class EffectiveObjectResolver : IEffectiveObjectSource
{
    private static readonly char[] ListSeparators = [',', ' ', '\t', '\n', '\r'];

    private readonly GameIndex _index;
    private readonly ISchemaProvider _schema;
    private readonly IVariantTagSource _workspaceSource;

    public EffectiveObjectResolver(GameIndex index, ISchemaProvider schema, IVariantTagSource workspaceSource)
    {
        _index = index;
        _schema = schema;
        _workspaceSource = workspaceSource;
    }

    public EffectiveObject Resolve(string objectId)
    {
        var root = _index.Resolve(objectId);
        if (root is null)
            return new EffectiveObject(objectId, null, false, false, null,
                ImmutableArray<string>.Empty, ImmutableArray<EffectiveTag>.Empty);

        return Resolve(root);
    }

    /// <summary>
    ///     The effective object named <paramref name="objectId" /> in the id space of
    ///     <paramref name="typeName" />; not found when that type defines no such object, whatever
    ///     other types do.
    /// </summary>
    public EffectiveObject Resolve(string objectId, string typeName)
    {
        var root = _index.ResolveOfType(objectId, typeName);
        if (root is null)
            return new EffectiveObject(objectId, null, false, false, null,
                ImmutableArray<string>.Empty, ImmutableArray<EffectiveTag>.Empty);

        return Resolve(root);
    }

    /// <summary>
    ///     The effective object of this very definition: its own tags, then its base chain by id. For
    ///     a caller that already holds the symbol, because an id alone may name objects of different
    ///     kinds - a faction and a unit both called Sarlacc.
    /// </summary>
    public EffectiveObject Resolve(GameSymbol root)
    {
        if (TagsFor(root).Any(IsPresetCopy))
            return ResolvePreset(root);

        var (chain, cyclic, cycleAt) = BuildChain(root);

        // Apply innermost base first so derived layers override; preserve first-seen tag order.
        var state = new Dictionary<string, Accum>(StringComparer.OrdinalIgnoreCase);
        var order = new List<string>();

        for (var i = chain.Count - 1; i >= 0; i--)
        {
            var layer = chain[i];
            var isRootLayer = i == chain.Count - 1;
            // The tags this layer has already written: a second occurrence is parsed without the
            // overlay, so it follows the tag's repeat rule, not its variant rule.
            var written = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var tag in TagsFor(layer))
            {
                var schemaTag = _schema.GetTag(tag.TagName);
                if (schemaTag?.SemanticType == TagSemanticType.VariantParent)
                    continue; // the variant-declaration tag is metadata, not part of the effective object

                // The game's field mapper returns before converting an empty value, and its parser
                // withholds a value of exactly TBD: neither writes the field, so the earlier
                // occurrence - or the inherited value - stays. Han_Solo names its icon and then
                // repeats Icon_Name empty, and the game shows the icon; so does this. A sub-object
                // list has no text value and is read another way, so it is not touched.
                if (EngineTagValue.WritesNothing(tag.Value, tag.Fragment))
                    continue;

                var mode = schemaTag?.VariantMode ?? VariantMode.Replace;

                // An additive tag that may appear several times (Death_Clone and friends) is a list
                // of independent elements, not one list-valued element: each occurrence carries its
                // own tuple. Unioning their tokens would drop a repeated leading token - e.g. a
                // second Damage_Fire - as a "duplicate" and detach the rest of that entry from it.
                // Keep every occurrence as its own tag instead.
                if (mode == VariantMode.Merge && (schemaTag?.MultipleAllowed ?? false))
                {
                    AppendOccurrence(state, order, layer.Id, tag);
                    continue;
                }

                if (!written.Add(tag.TagName))
                {
                    if (mode != VariantMode.Ignored || isRootLayer)
                        ApplyRepeat(state, tag, schemaTag?.RepeatMode ?? RepeatMode.REPLACE,
                            schemaTag?.MultipleAllowed ?? false);
                }
                else
                {
                    ApplyTag(state, order, layer.Id, tag, mode, isRootLayer);
                }
            }
        }

        var single = chain.Count == 1;
        var tags = order
            .SelectMany(key => state[key].Occurrences is { } occurrences
                ? occurrences.Select(o => ToEffectiveTag(o, root.Id, single))
                : [ToEffectiveTag(state[key], root.Id, single)])
            .ToImmutableArray();

        return new EffectiveObject(root.Id, root.TypeName, true, cyclic, cycleAt,
            chain.Select(c => c.Id).ToImmutableArray(), tags);
    }

    // ── presets: a copy at the tag ───────────────────────────────────────────

    private bool IsPresetCopy(VariantTag tag)
    {
        return _schema.GetTag(tag.TagName)?.SemanticType == TagSemanticType.PresetCopy;
    }

    private bool IsPresetFlag(VariantTag tag)
    {
        return _schema.GetTag(tag.TagName)?.SemanticType == TagSemanticType.PresetFlag;
    }

    /// <summary>
    ///     The effective object of an object that copies a preset, as the engine parses it: the tags are
    ///     read in order into one object, the copy tag replaces everything read so far with the preset,
    ///     and every tag after it is read on top - a single value replacing the copy's, a list following
    ///     its repeat rule. Measured in the 2024 engine.
    /// </summary>
    /// <remarks>
    ///     The engine copies from events already registered when the copy tag is parsed, so a preset
    ///     defined later in load order is not found there. The load order of SFX event files is not
    ///     modelled here: a preset is found wherever the index has it. The shipped games hold no such
    ///     forward reference (measured on eaw/ and foc/: 0).
    /// </remarks>
    private EffectiveObject ResolvePreset(GameSymbol root)
    {
        var chain = new List<string>();
        var visited = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        string? cycleAt = null;
        var items = PresetLayers(root, visited, chain, ref cycleAt);

        var state = new Dictionary<string, Accum>(StringComparer.OrdinalIgnoreCase);
        var order = new List<string>();
        foreach (var (layerId, tag) in items)
        {
            if (EngineTagValue.WritesNothing(tag.Value, tag.Fragment))
                continue;

            var schemaTag = _schema.GetTag(tag.TagName);
            if (!state.TryGetValue(tag.TagName, out var earlier))
            {
                order.Add(tag.TagName);
                state[tag.TagName] = new Accum(tag.TagName, tag.Value, tag.Fragment, layerId, tag.Origin,
                    VariantMode.Replace, false, null);
                continue;
            }

            state[tag.TagName] = ReadAgain(earlier, layerId, tag, schemaTag?.RepeatMode ?? RepeatMode.REPLACE,
                schemaTag?.MultipleAllowed ?? false);
        }

        var single = chain.Count == 1;
        var tags = order
            .SelectMany(key => state[key].Occurrences is { } occurrences
                ? occurrences.Select(o => ToEffectiveTag(o, root.Id, single))
                : [ToEffectiveTag(state[key], root.Id, single)])
            .ToImmutableArray();

        return new EffectiveObject(root.Id, root.TypeName, true, cycleAt is not null, cycleAt,
            [.. chain], tags) { CopiesPreset = true };
    }

    /// <summary>
    ///     The tags the engine reads into <paramref name="symbol" />, each with the object it was written
    ///     in: the tags of the preset its last copy that resolves names - without the preset's own flag,
    ///     which the copy does not carry - then its own after that copy. With no copy that resolves, its
    ///     own tags as written. Copy tags are metadata and are left out.
    /// </summary>
    private List<(string LayerId, VariantTag Tag)> PresetLayers(GameSymbol symbol, HashSet<string> visited,
        List<string> chain, ref string? cycleAt)
    {
        visited.Add(symbol.Id);
        chain.Add(symbol.Id);
        var tags = TagsFor(symbol);

        for (var i = tags.Count - 1; i >= 0; i--)
        {
            if (!IsPresetCopy(tags[i]))
                continue;

            var preset = symbol.TypeName is null
                ? _index.Resolve(tags[i].Value.Trim())
                : _index.ResolveOfType(tags[i].Value.Trim(), symbol.TypeName);
            if (preset is null)
                continue;

            if (visited.Contains(preset.Id))
            {
                cycleAt ??= preset.Id;
                continue;
            }

            var copied = PresetLayers(preset, visited, chain, ref cycleAt)
                .Where(item => !IsPresetFlag(item.Tag));
            var after = tags.Skip(i + 1).Where(t => !IsPresetCopy(t)).Select(t => (symbol.Id, t));
            return [.. copied, .. after];
        }

        return [.. tags.Where(t => !IsPresetCopy(t)).Select(t => (symbol.Id, t))];
    }

    /// <summary>
    ///     A tag read again onto a value already there. In the same object it is a repeat: a list gains
    ///     its entries, a single value is replaced, and the first occurrence keeps the provenance. Read
    ///     after a copy it is the object's own write over the preset's, so it carries the object as its
    ///     origin and the preset's value as the one it displaced.
    /// </summary>
    private static Accum ReadAgain(Accum earlier, string layerId, VariantTag tag, RepeatMode repeatMode,
        bool multipleAllowed)
    {
        var sameLayer = string.Equals(earlier.OriginObjectId, layerId, StringComparison.OrdinalIgnoreCase);

        if (repeatMode == RepeatMode.ADD && multipleAllowed)
        {
            var occurrence = new Accum(tag.TagName, tag.Value, tag.Fragment, layerId, tag.Origin,
                VariantMode.Merge, !sameLayer || earlier.EverInBase, earlier.Value);
            if (earlier.Occurrences is { } occurrences)
            {
                occurrences.Add(occurrence);
                return earlier;
            }

            return earlier with { Occurrences = [earlier, occurrence] };
        }

        if (repeatMode == RepeatMode.ADD)
        {
            var merged = MergeValues(earlier.Value, tag.Value);
            var fragment = $"<{tag.TagName}>{merged}</{tag.TagName}>";
            return sameLayer
                ? earlier with { Value = merged, Fragment = fragment }
                : new Accum(tag.TagName, merged, fragment, layerId, tag.Origin, VariantMode.Merge, true,
                    earlier.Value);
        }

        return sameLayer
            ? earlier with { Value = tag.Value, Fragment = tag.Fragment, Origin = tag.Origin }
            : new Accum(tag.TagName, tag.Value, tag.Fragment, layerId, tag.Origin, VariantMode.Replace, true,
                earlier.Value);
    }

    private (List<GameSymbol> Chain, bool Cyclic, string? CycleAt) BuildChain(GameSymbol root)
    {
        var chain = new List<GameSymbol>();
        var visited = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        var current = root;
        while (current is not null)
        {
            if (!visited.Add(current.Id))
                return (chain, true, current.Id);

            chain.Add(current);
            current = _index.VariantBaseOf(current);
        }

        return (chain, false, null);
    }

    private IReadOnlyList<VariantTag> TagsFor(GameSymbol symbol)
    {
        // A registry that merges - the targeting sets - parses every definition of the name into one
        // object, in load order, as if they were one definition's tags.
        var definitions = _index.MergedDefinitionsOf(symbol);
        return definitions.Count == 1 ? OwnTagsOf(symbol) : [.. definitions.SelectMany(OwnTagsOf)];
    }

    private IReadOnlyList<VariantTag> OwnTagsOf(GameSymbol symbol)
    {
        var workspace = _workspaceSource.TryGetTags(symbol);
        if (workspace is not null)
            return workspace;

        if (!_index.Baseline.ObjectTags.TryGetValue(symbol.Id, out var baselineTags))
            return [];

        return baselineTags
            .Select(bt => new VariantTag(bt.TagName, bt.Value, bt.Fragment, bt.StartLine,
                TagOrigin(symbol.Origin, bt.StartLine)))
            .ToList();
    }

    private static SymbolOrigin TagOrigin(SymbolOrigin objectOrigin, int startLine)
    {
        return objectOrigin switch
        {
            FileOrigin fo => fo with { Line = startLine, Column = null },
            MegArchiveOrigin mo => mo with { Line = startLine, Column = null },
            _ => objectOrigin
        };
    }

    /// <summary>
    ///     Records one occurrence of a repeatable additive tag, preserving the order every layer
    ///     contributed them in (base's first, then the variant's).
    /// </summary>
    private static void AppendOccurrence(Dictionary<string, Accum> state, List<string> order,
        string layerId, VariantTag tag)
    {
        if (!state.TryGetValue(tag.TagName, out var existing))
        {
            order.Add(tag.TagName);
            existing = new Accum(tag.TagName, tag.Value, tag.Fragment, layerId, tag.Origin,
                VariantMode.Merge, false, null) { Occurrences = [] };
            state[tag.TagName] = existing;
        }

        // What this occurrence is being added to: the first entry an earlier layer contributed. An
        // additive entry displaces nothing of its own, so without this it would report no base at all.
        var occurrences = existing.Occurrences!;
        var firstExisting = occurrences.FirstOrDefault();

        occurrences.Add(new Accum(tag.TagName, tag.Value, tag.Fragment, layerId, tag.Origin,
            VariantMode.Merge, occurrences.Count > 0, firstExisting?.Value));
    }

    private static void ApplyTag(Dictionary<string, Accum> state, List<string> order, string layerId,
        VariantTag tag, VariantMode mode, bool isRootLayer)
    {
        var hadPrev = state.TryGetValue(tag.TagName, out var prev);

        // Ignored tags can be inherited from a base but a variant layer can neither override nor add them.
        if (mode == VariantMode.Ignored && !isRootLayer)
            return;

        string value;
        string fragment;
        if (mode == VariantMode.Merge && hadPrev)
        {
            value = MergeValues(prev!.Value, tag.Value);
            fragment = $"<{tag.TagName}>{value}</{tag.TagName}>";
        }
        else
        {
            value = tag.Value;
            fragment = tag.Fragment;
        }

        if (!hadPrev)
            order.Add(tag.TagName);

        // The value being displaced by this layer. Deliberately the immediately-preceding one, not
        // the chain's oldest: for A > B > C the UX must report what A actually inherited (B's), and
        // a layer that adds a tag no earlier layer had displaces nothing.
        var displaced = hadPrev ? prev!.Value : null;

        state[tag.TagName] = new Accum(tag.TagName, value, fragment, layerId, tag.Origin, mode,
            hadPrev || (prev?.EverInBase ?? false), displaced);
    }

    /// <summary>
    ///     A second occurrence of a tag in one layer: a list field gains its entries, a single value is
    ///     replaced by it. What the occurrence displaced from a base, and its provenance, stay those of
    ///     the layer's first occurrence. A list tag that may appear several times keeps each occurrence
    ///     as an entry of its own, since each carries its own tuple.
    /// </summary>
    private static void ApplyRepeat(Dictionary<string, Accum> state, VariantTag tag, RepeatMode repeatMode,
        bool multipleAllowed)
    {
        if (!state.TryGetValue(tag.TagName, out var earlier))
            return;

        if (repeatMode == RepeatMode.ADD && multipleAllowed)
        {
            var occurrence = earlier with { Value = tag.Value, Fragment = tag.Fragment, Origin = tag.Origin };
            if (earlier.Occurrences is { } occurrences)
                occurrences.Add(occurrence with { Occurrences = null });
            else
                state[tag.TagName] = earlier with { Occurrences = [earlier, occurrence] };
            return;
        }

        state[tag.TagName] = repeatMode == RepeatMode.ADD
            ? earlier with
            {
                Value = MergeValues(earlier.Value, tag.Value),
                Fragment = $"<{tag.TagName}>{MergeValues(earlier.Value, tag.Value)}</{tag.TagName}>"
            }
            : earlier with { Value = tag.Value, Fragment = tag.Fragment, Origin = tag.Origin };
    }

    private static EffectiveTag ToEffectiveTag(Accum a, string topId, bool single)
    {
        VariantProvenance provenance;
        if (single)
            provenance = VariantProvenance.Own;
        else if (string.Equals(a.OriginObjectId, topId, StringComparison.OrdinalIgnoreCase))
            provenance = a is { Mode: VariantMode.Merge, EverInBase: true } ? VariantProvenance.Merged
                : a.EverInBase ? VariantProvenance.Overridden
                : VariantProvenance.Added;
        else
            provenance = VariantProvenance.Inherited;

        // Only the provenances that actually displaced something carry the old value.
        var baseValue = provenance is VariantProvenance.Overridden or VariantProvenance.Merged
            ? a.DisplacedValue
            : null;

        return new EffectiveTag(a.TagName, a.Value, a.Fragment, provenance, a.OriginObjectId, a.Origin,
            baseValue);
    }

    /// <summary>
    ///     Concatenates the base's tokens and the variant's, in that order, keeping repeats.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         An additive tag APPENDS - this is not a union. Measured in
    ///         the engine's tag-value mapper: the 17 additive type codes push into a
    ///         plain vector with no reset and no membership test on either path, and nothing in the
    ///         engine ever removes a repeat. Deduplicating here would make the effective object
    ///         disagree with the game, and for the spawn tables - where repeating an entry is how
    ///         you ask for two of that unit - it would get the count wrong.
    ///     </para>
    ///     <para>
    ///         Only reached for tags the schema marks <c>variantMode: merge</c>; every other tag
    ///         replaces, including nearly all the list-shaped ones.
    ///     </para>
    /// </remarks>
    private static string MergeValues(string baseValue, string variantValue)
    {
        return string.Join(", ",
            baseValue.Split(ListSeparators, StringSplitOptions.RemoveEmptyEntries)
                .Concat(variantValue.Split(ListSeparators, StringSplitOptions.RemoveEmptyEntries)));
    }

    private sealed record Accum(
        string TagName,
        string Value,
        string Fragment,
        string OriginObjectId,
        SymbolOrigin? Origin,
        VariantMode Mode,
        bool EverInBase,
        string? DisplacedValue
    )
    {
        /// <summary>
        ///     Set only on the placeholder entry for a repeatable additive tag; holds one Accum per
        ///     occurrence, in contribution order. Null for ordinary single-valued tags.
        /// </summary>
        public List<Accum>? Occurrences { get; init; }
    }
}
