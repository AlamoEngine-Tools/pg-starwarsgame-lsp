// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     Checks an object's animation override against what the game loads for it: the clips the override's
///     name finds, the model the name stands for, and whether each clip fits the object's own model.
/// </summary>
/// <remarks>
///     <para>
///         Measured in the game (FoC x64, 2024 release). The override's base name finds
///         <c>&lt;base&gt;_&lt;TYPE&gt;_&lt;NN&gt;.ALA</c> in the folder of the object's own model
///         (<see cref="AnimationClipFiles" />), and the model's own clips are not tried, so an override that
///         finds none leaves the object with no animation. The override's <c>.alo</c> is not loaded; it is
///         still reported missing, at a lower level, because the tag reads as a model name.
///     </para>
///     <para>
///         A clip drives the model's bones by POSITION - track i moves bone i + 1 - and no bone name is
///         compared. A clip whose track at a position names another bone moves that bone anyway. A model with
///         more bones than the clip moves is read past the clip's last track, unchecked; what that shows is
///         not measured. Tracks past the model's last bone are never read. The shipped overrides all fit.
///     </para>
/// </remarks>
public sealed class AnimationOverrideHandler : XmlDiagnosticsHandler<AnimationOverrideFact>
{
    private static readonly string[] ModelExtensions = [".alo"];

    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.AnimationOverrideNoClips;

    protected override IEnumerable<XmlDiagnosticResult> Handle(AnimationOverrideFact fact, DiagnosticsContext ctx)
    {
        if (ctx.Objects is null) return [];

        var unit = ctx.Objects.Resolve(fact.ObjectId, GameTypeNames.GameObjectType);
        if (!unit.Found) return [];

        var overrideName = unit.ValueOf(fact.OverrideTag)?.Trim();
        var modelTag = AnimationOverrideTags.ModelTagOf(fact.OverrideTag);
        var model = modelTag is null ? null : unit.ValueOf(modelTag)?.Trim();
        if (string.IsNullOrEmpty(overrideName) || string.IsNullOrEmpty(model)) return [];

        var baseName = AnimationClipFiles.BaseName(overrideName);
        var folder = AnimationClipFiles.FolderOf(model);
        var clips = AnimationClipFiles.Loaded(ctx.Names, folder, baseName);
        var hasModel = ctx.Names.Find(overrideName, ModelExtensions, AssetLookup.Model) is not null;
        var pattern = AnimationClipFiles.FileName(baseName, "<type>", 0);

        if (clips.Count == 0)
            return
            [
                hasModel
                    ? new XmlDiagnosticResult(
                        ctx.Messages.Format("AnimationOverride_NoClips", pattern, folder, fact.ObjectId),
                        Id: DiagnosticIds.AnimationOverrideNoClips)
                    : new XmlDiagnosticResult(
                        ctx.Messages.Format("AnimationOverride_Nothing", overrideName, pattern, folder,
                            fact.ObjectId),
                        Id: DiagnosticIds.AnimationOverrideNothing)
            ];

        var results = new List<XmlDiagnosticResult>();
        if (!hasModel)
            results.Add(new XmlDiagnosticResult(
                ctx.Messages.Format("AnimationOverride_ModelMissing", overrideName, clips.Count, baseName),
                Id: DiagnosticIds.AnimationOverrideModelMissing));

        if (Misfit(ctx, model, clips) is { } misfit)
            results.Add(misfit);

        return results;
    }

    /// <summary>
    ///     How many of the clips do not fit the object's model, with the first one's reason; null when all
    ///     fit, or when the model's bones or the clips cannot be read.
    /// </summary>
    private static XmlDiagnosticResult? Misfit(DiagnosticsContext ctx, string model, IReadOnlyList<string> clips)
    {
        if (ctx.AnimationTracks is null) return null;
        if (ctx.Names.Find(model, ModelExtensions, AssetLookup.Model) is not { } modelPath) return null;
        if (!ctx.Index.ModelBones.TryGetValue(ModelBoneKey.From(modelPath), out var bones) || bones.IsDefaultOrEmpty)
            return null;

        string? first = null;
        var misfits = 0;
        foreach (var clip in clips)
        {
            if (ctx.AnimationTracks.TrackNamesOf(clip) is not { } tracks) continue;
            if (Reason(ctx, clip, tracks, bones) is not { } reason) continue;

            misfits++;
            first ??= reason;
        }

        return first is null
            ? null
            : new XmlDiagnosticResult(
                ctx.Messages.Format("AnimationOverride_ClipsDoNotFit", misfits, clips.Count, model, first),
                Id: DiagnosticIds.AnimationOverrideSkeletonMismatch);
    }

    private static string? Reason(DiagnosticsContext ctx, string clip, IReadOnlyList<string> tracks,
        IReadOnlyList<string> bones)
    {
        var name = clip[(clip.LastIndexOf('/') + 1)..];

        // Track i moves bone i + 1; the root has no track.
        if (tracks.Count + 1 < bones.Count)
            return ctx.Messages.Format("AnimationOverride_ClipMovesFewerBones", name, tracks.Count, bones.Count);

        for (var track = 0; track < tracks.Count && track + 1 < bones.Count; track++)
            if (!string.Equals(tracks[track], bones[track + 1], StringComparison.OrdinalIgnoreCase))
                return ctx.Messages.Format("AnimationOverride_ClipMovesAnotherBone", name, track + 1, tracks[track],
                    bones[track + 1]);

        return null;
    }
}
