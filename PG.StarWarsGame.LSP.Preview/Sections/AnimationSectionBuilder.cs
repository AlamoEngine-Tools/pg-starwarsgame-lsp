// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Preview.Sections;

/// <summary>
///     The clips a model plays and the model a unit borrows them from: the animation set of a
///     model reference, and the <c>*_Model_Anim_Override_Name</c> that redirects it (#314).
/// </summary>
public sealed class AnimationSectionBuilder(IMessageCatalog messages)
{
    /// <summary>
    ///     The animations that belong to a model, by filename.
    /// </summary>
    /// <remarks>
    ///     An <c>.ala</c> names no model, so the pairing is the filename: the clips sit beside their
    ///     model under a <c>&lt;model&gt;_</c> prefix, which is the same rule
    ///     <see cref="ModelSceneBuilder.BuildForAnimation" /> uses in reverse. The separator matters -
    ///     <c>Ei_bobafettish_wave.ala</c> is not Boba Fett's.
    ///     Offered, not verified: each is checked against the skeleton when it is actually loaded,
    ///     and 50 of the shipped animations sit beside a model they do not fit. Listing one that
    ///     turns out not to match costs an entry in a picker; listing none at all - which is what
    ///     happened while nothing could enumerate them - reads as a model with no animations.
    ///     <para>
    ///         The matching lives in <see cref="ModelAnimationClips" />, shared with the death animation
    ///         diagnostic. The longest model name prefixing a clip owns it there: without that a hull
    ///         collected its own death clone's clips - <c>rv_gargantuan_</c> prefixes
    ///         <c>rv_gargantuan_dc_die_00</c> - and since a clip binds by INDEX and carries VISIBILITY tracks,
    ///         the clone's clip switched off whichever hull bones sat at the indices its own skeleton hides.
    ///         Two of the Gargantuan's turrets were mounted on those bones and went with them.
    ///     </para>
    /// </remarks>
    public static IReadOnlyList<string> AnimationsFor(GameIndex index, AssetNameTable names, string modelReference)
    {
        return ModelAnimationClips.For(index, names, PreviewModelReference.Normalise(modelReference));
    }

    /// <summary>How many unread animation files are named before the rest are counted.</summary>
    private const int NamedUnreadClips = 5;

    /// <summary>
    ///     The finding for the clips of <paramref name="clips" /> that nothing can read, or null when every
    ///     one resolves (#465).
    /// </summary>
    /// <remarks>
    ///     The list comes from the asset catalog, which carries the shipped game's file NAMES whether or not
    ///     its files are reachable: with no game folder set, or one that does not hold them, a clip is listed
    ///     and its bytes are nowhere. The conversion leaves such a clip out without a note - it has no file to
    ///     speak of - so a model of the base game that a mod ships under its own name opened with no
    ///     animations and not a word. Said here, where the list is made, once per subject, with where files
    ///     are read from - the sentence a missing model gets.
    /// </remarks>
    /// <param name="assets">Resolves a clip the way the conversion reads it.</param>
    /// <param name="messages">The catalogue the finding is worded from.</param>
    /// <param name="modelReference">The model the clips belong to, as the finding names it.</param>
    /// <param name="clips">The clips offered for it, as <see cref="AnimationsFor" /> lists them.</param>
    public static PreviewProblem? UnreadClips(IGameAssetResolver assets, IMessageCatalog messages,
        string modelReference, IReadOnlyList<string> clips)
    {
        var unread = clips
            .Where(clip => assets.Locate(PreviewModelReference.ModelPath(clip)) is null)
            .ToList();
        if (unread.Count == 0)
            return null;

        var named = string.Join(", ", unread.Take(NamedUnreadClips));
        if (unread.Count > NamedUnreadClips)
            named = messages.Format("PreviewScene_AnimationFilesAndMore", named, unread.Count - NamedUnreadClips);

        return PreviewProblem.Of(DiagnosticIds.PreviewAnimationFilesUnread,
            messages.Format("PreviewScene_AnimationFilesUnread", unread.Count, clips.Count, modelReference, named,
                assets.Tiers.Explain(messages)));
    }

    /// <summary>
    ///     The model whose animations this object actually plays, or null when it uses its own.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         The override borrows another model's animation set. This used to insist the two
    ///         skeletons be IDENTICAL and report a difference as a warning, on the reasoning that the
    ///         engine could not otherwise bind the tracks. The user reported that the message fires
    ///         all over the BASE GAME, on units that animate correctly in the engine - so the rule
    ///         was simply wrong, and the clips are loaded and bound by index either way.
    ///     </para>
    ///     <para>
    ///         It is still reported, as INFORMATION rather than a warning: where the two skeletons
    ///         disagree about what a bone is called, the clip drives whatever sits at that index, and
    ///         a reader watching a model move oddly deserves to know that is possible. Measured in the
    ///         game (FoC x64, 2024 release): a clip's tracks are bound by position, track i to bone i + 1,
    ///         and no bone name is compared. This compares the two MODELS; the XML check
    ///         (<c>AnimationOverrideHandler</c>) holds each clip the game loads against the hull.
    ///     </para>
    /// </remarks>
    public string? ResolveAnimationOverride(GameIndex index,
        EffectiveObject effective, string? hull, List<PreviewProblem> problems, bool onLand = false)
    {
        var overrideModel = OverrideFor(effective, hull, onLand)?.Model;

        if (overrideModel is null)
            return null;

        if (hull is null)
            return overrideModel;

        var hullBones = index.ModelBones.GetValueOrDefault(ModelBoneKey.From(hull));
        var overrideBones = index.ModelBones.GetValueOrDefault(ModelBoneKey.From(overrideModel));

        // Only compare when both are catalogued; an unknown model is already reported elsewhere.
        if (!hullBones.IsDefaultOrEmpty && !overrideBones.IsDefaultOrEmpty
                                        && !hullBones.SequenceEqual(overrideBones, StringComparer.OrdinalIgnoreCase))
            problems.Add(PreviewProblem.Of(DiagnosticIds.PreviewAnimationSkeletonMismatch,
                messages.Format("PreviewScene_AnimationSkeletonDiffers", effective.ObjectId, overrideModel, hull,
                    overrideBones.Length, hullBones.Length)));

        return overrideModel;
    }

    /// <summary>
    ///     The animation override that goes with the model on stage, and the tag that names it; null
    ///     where the object names none for that model.
    /// </summary>
    /// <remarks>
    ///     Measured in the game: the land override is taken with the land model and the space override
    ///     with the space model. A model neither model tag of the pairs names - one from
    ///     <c>Model_Name</c>, or no model at all - keeps the first override written, as it had before
    ///     the pairing was known; that case is not measured.
    /// </remarks>
    /// <param name="effective">The object.</param>
    /// <param name="hull">The model on stage, or null where the object has none.</param>
    /// <param name="onLand">
    ///     True when the model on stage is one a map environment puts in the land model's place, which
    ///     no model tag names.
    /// </param>
    public static (string Model, string Tag)? OverrideFor(EffectiveObject effective, string? hull,
        bool onLand = false)
    {
        var pairs = AnimationOverrideTags.Pairs;
        var own = pairs
            .Where(pair => onLand
                ? pair.Model.Equals(AnimationOverrideTags.LandModel, StringComparison.OrdinalIgnoreCase)
                : hull is not null && effective.ValueOf(pair.Model) is { } model && SameSet(model, hull))
            .ToList();

        foreach (var pair in own.Count > 0 ? own : pairs)
            if (effective.ValueOf(pair.Override) is { } named && !string.IsNullOrWhiteSpace(named))
                return (named, pair.Override);

        return null;
    }

    /// <summary>
    ///     The set a scene plays beside the two the game would take (#164): the override where the
    ///     object names one for the model on stage, else that model's own, unless the request names
    ///     another.
    /// </summary>
    /// <param name="index">The known models, for the clips' owners.</param>
    /// <param name="names">The resolver's name table, which lists the clips.</param>
    /// <param name="own">The model on stage.</param>
    /// <param name="declared">The object's override for it, as <see cref="OverrideFor" /> gives it.</param>
    /// <param name="chosen">The model the request names, or null for the game's choice.</param>
    public static PreviewAnimationSets Sets(GameIndex index, AssetNameTable names, string own,
        (string Model, string Tag)? declared, string? chosen)
    {
        var played = declared?.Model ?? own;
        var isChoice = !string.IsNullOrWhiteSpace(chosen) && !SameSet(chosen, played);

        return new PreviewAnimationSets(
            isChoice ? chosen!.Trim() : played,
            new PreviewAnimationSet(own, AnimationsFor(index, names, own).Count),
            declared is { } named
                ? new PreviewAnimationSet(named.Model, AnimationsFor(index, names, named.Model).Count, named.Tag)
                : null,
            isChoice);
    }

    /// <summary>
    ///     The model whose name stands in for the hull's on the scene's clips: the set's where it is
    ///     another model's, null where the scene plays the hull's own.
    /// </summary>
    /// <param name="sets">The scene's sets.</param>
    /// <param name="declared">The object's override, which is named even where it names the hull.</param>
    public static string? SourceOf(PreviewAnimationSets sets, string? declared)
    {
        if (!sets.Chosen)
            return declared;

        return SameSet(sets.Current, sets.Own.Model) ? null : sets.Current;
    }

    /// <summary>Whether two model references name the same set: one file name, whatever folder, extension or case.</summary>
    private static bool SameSet(string one, string other)
    {
        return AnimationClipFiles.BaseName(one)
            .Equals(AnimationClipFiles.BaseName(other), StringComparison.OrdinalIgnoreCase);
    }
}