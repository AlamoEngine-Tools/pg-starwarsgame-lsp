// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using HtmlAgilityPack;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Xml;

namespace PG.StarWarsGame.LSP.Xml.Validation.CrossTagRules;

/// <summary>
///     Notices an object that writes an animation override tag, and hands its id and the tag to
///     <c>AnimationOverrideHandler</c>.
/// </summary>
/// <remarks>
///     The rule stops at noticing: the model the override animates is routinely inherited, so whether its
///     clips exist and fit is the handler's, against the effective object.
/// </remarks>
public sealed class AnimationOverrideRule : IXmlCrossTagRule
{
    public IEnumerable<XmlFact> Evaluate(
        HtmlNode objectNode,
        IReadOnlyDictionary<string, IReadOnlyList<HtmlNode>> childrenByName,
        string documentUri,
        LineOffsetIndex lineIndex)
    {
        var id = XmlUtility.GetNameAttributeValue(objectNode);
        if (id is null) yield break; // an unnamed object is reported elsewhere, and cannot be resolved

        foreach (var (overrideTag, _) in AnimationOverrideTags.Pairs)
        {
            if (!childrenByName.TryGetValue(overrideTag, out var nodes)) continue;

            var anchor = nodes.LastOrDefault(n => n.InnerText.Trim().Length > 0);
            if (anchor is null) continue;

            var (line, column, length) = XmlUtility.GetValuePosition(anchor, lineIndex);
            yield return new AnimationOverrideFact(documentUri, line, column, length, id, overrideTag);
        }
    }
}
