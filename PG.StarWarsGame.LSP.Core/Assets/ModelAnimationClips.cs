// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Core.Assets;

/// <summary>
///     Which animation files belong to a model, and how many takes of an animation type it has.
/// </summary>
/// <remarks>
///     <para>
///         A clip is <c>&lt;model&gt;_&lt;type&gt;_&lt;nn&gt;.ala</c> beside the model. Built for the preview's
///         animation picker and shared so a diagnostic asks the question the same way - two copies of "which
///         clips are this model's" would disagree exactly where it matters, on a variant model whose name
///         prefixes another's.
///     </para>
///     <para>
///         The LONGEST model name that prefixes a clip owns it: <c>rv_gargantuan_</c> prefixes
///         <c>rv_gargantuan_dc_die_00</c>, and that clip is the death clone's, not the hull's. The separator
///         after the model name is required - <c>Ei_bobafettish_wave</c> is not Boba Fett's.
///     </para>
/// </remarks>
public static partial class ModelAnimationClips
{
    /// <summary>The clip file names that belong to <paramref name="modelReference" />, in name order.</summary>
    /// <param name="index">The models' bones, which say which other models' names start this one's.</param>
    /// <param name="names">The resolver's name table, which lists the clips (#498).</param>
    /// <param name="modelReference">A model name, with or without a path or extension, in any case.</param>
    public static IReadOnlyList<string> For(GameIndex index, AssetNameTable names, string modelReference)
    {
        var stem = Stem(modelReference);
        if (stem.Length == 0) return [];

        // Every OTHER model whose name also starts this one's - the variants that would otherwise have
        // their clips taken.
        var longer = index.ModelBones.Keys
            .Select(Stem)
            .Where(other => other.Length > stem.Length
                            && other.StartsWith(stem + "_", StringComparison.OrdinalIgnoreCase))
            .Select(other => other + "_")
            .ToList();

        return
        [
            .. names
                .Enumerate(".ala")
                .Select(Path.GetFileName)
                .Where(name => name is not null
                               && name.StartsWith(stem + "_", StringComparison.OrdinalIgnoreCase)
                               && !longer.Any(other => name.StartsWith(other, StringComparison.OrdinalIgnoreCase)))
                .Select(name => name!)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Order(StringComparer.OrdinalIgnoreCase)
        ];
    }

    /// <summary>
    ///     Every model that has clips, with how many <see cref="For" /> lists for it, in name order.
    /// </summary>
    /// <param name="index">The known models: a clip belongs to the longest of their names that starts its own.</param>
    /// <param name="names">The resolver's name table, which lists the clips.</param>
    public static IReadOnlyList<(string Model, int Clips)> Sets(GameIndex index, AssetNameTable names)
    {
        // Each model once, by the name its clips carry.
        var models = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var key in index.ModelBones.Keys.Order(StringComparer.OrdinalIgnoreCase))
            models.TryAdd(Stem(key), key);

        var clips = names
            .Enumerate(".ala")
            .Select(Path.GetFileName)
            .Where(name => name is not null)
            .Select(name => name!)
            .Distinct(StringComparer.OrdinalIgnoreCase);

        var counts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        foreach (var clip in clips)
            // From the last separator back, so the first model found is the longest name: the owner.
            for (var cut = clip.LastIndexOf('_'); cut > 0; cut = clip.LastIndexOf('_', cut - 1))
            {
                if (!models.TryGetValue(clip[..cut], out var model))
                    continue;

                counts[model] = counts.GetValueOrDefault(model) + 1;
                break;
            }

        return [.. counts.OrderBy(c => c.Key, StringComparer.OrdinalIgnoreCase).Select(c => (c.Key, c.Value))];
    }

    /// <summary>
    ///     How many takes of <paramref name="animationType" /> the clips hold - what
    ///     the animation-count lookup answers for the model.
    /// </summary>
    /// <param name="clipNames">The model's clips, as <see cref="For" /> lists them.</param>
    /// <param name="modelReference">The model they belong to.</param>
    /// <param name="animationType">An animation type name, e.g. <c>DIE</c> or <c>DEPLOYED_DIE</c>, in any case.</param>
    public static int CountOfType(IEnumerable<string> clipNames, string modelReference, string animationType)
    {
        var stem = Stem(modelReference);
        var type = animationType.Trim();
        if (stem.Length == 0 || type.Length == 0) return 0;

        return clipNames.Count(name =>
        {
            if (!name.StartsWith(stem + "_", StringComparison.OrdinalIgnoreCase)) return false;

            var take = TakeSuffix().Match(name);
            if (!take.Success) return false;

            // Between "<model>_" and "_<nn>.ala", so DIE never counts a DEPLOYED_DIE take.
            var clipType = name[(stem.Length + 1)..take.Index];
            return clipType.Equals(type, StringComparison.OrdinalIgnoreCase);
        });
    }

    /// <summary>
    ///     The name an animation type's clips are filed under, for the name XML writes: the member's value where
    ///     the schema gives one - <c>Choke_Die</c> is filed as <c>CHOKEDEATH</c> - else the name itself.
    /// </summary>
    /// <param name="animationTypes">The enum the tag is typed with; null when the schema does not say.</param>
    /// <param name="xmlName">The value as the XML writes it, matched ignoring case and the ends' spaces.</param>
    public static string FileNameOf(EnumDefinition? animationTypes, string xmlName)
    {
        var name = xmlName.Trim();
        return animationTypes?.Values
            .FirstOrDefault(v => v.Name.Equals(name, StringComparison.OrdinalIgnoreCase))?.EngineValue ?? name;
    }

    /// <summary>The model's file name without its extension, from a bare name or a path with either slash.</summary>
    private static string Stem(string reference)
    {
        var fileName = ModelBoneKey.From(reference);
        var dot = fileName.LastIndexOf('.');
        return dot > 0 ? fileName[..dot] : fileName;
    }

    [GeneratedRegex(@"_\d+\.ala$", RegexOptions.IgnoreCase)]
    private static partial Regex TakeSuffix();
}