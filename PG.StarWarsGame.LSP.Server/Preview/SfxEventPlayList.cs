// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Localisation;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Server.Preview;

/// <summary>
///     What the sound player plays for an SFX event (#499), read from the event's effective object - its
///     presets copied as the engine copies them: the pre, primary and post sample lists, each in the order
///     written with its repeats, the text keys, and the <c>Localize</c> and <c>Play_Sequentially</c>
///     switches the play rules read.
/// </summary>
/// <remarks>
///     The public baseline carries the game's object names, never their tags, so a shipped event's lists are
///     not known: it is answered with the reason rather than as an event that plays nothing.
/// </remarks>
public static class SfxEventPlayList
{
    // The separators a name list is written with: commas and white space, as the effective object merges.
    private static readonly char[] Separators = [',', ' ', '\t', '\n', '\r'];

    /// <param name="effective">The event's effective object.</param>
    /// <param name="known">Whether the event's tags are known: false for a shipped event the baseline names only.</param>
    /// <param name="messages">The server's texts.</param>
    /// <param name="texts">The project's localisation, for the samples' texts; none reads no text.</param>
    public static GetSfxEventResult From(EffectiveObject effective, bool known, IMessageCatalog messages,
        ILocalisationIndex? texts = null)
    {
        if (!effective.Found)
            return Empty(effective.ObjectId, false,
                messages.Format("PreviewHandlers_SfxEventNotFound", effective.ObjectId));

        if (!known)
            return Empty(effective.ObjectId, true,
                messages.Format("PreviewHandlers_SfxEventTagsNotKnown", effective.ObjectId));

        var samples = Names(effective, "Samples");
        var textIds = Names(effective, "Text_ID");
        var localize = effective.BoolOf("Localize");
        // Paired only where the game's load check passes: a localized event, one key a sample.
        IReadOnlyList<SampleText> sampleTexts = localize && textIds.Count == samples.Count
            ? [.. textIds.Select(key => new SampleText(key, texts?.GetValue(key)))]
            : [];

        return new GetSfxEventResult(
            true,
            effective.ObjectId,
            null,
            effective.CopiesPreset ? [.. effective.Chain.Skip(1)] : [],
            localize,
            effective.BoolOf("Play_Sequentially"),
            Names(effective, "Pre_Samples"),
            samples,
            Names(effective, "Post_Samples"),
            textIds) { SampleTexts = sampleTexts };
    }

    private static GetSfxEventResult Empty(string name, bool found, string reason)
    {
        return new GetSfxEventResult(found, name, reason, [], false, false, [], [], [], []);
    }

    // Every name a list tag holds, across its occurrences, in the order written; a repeat is kept, since
    // the game draws from the list as written.
    private static IReadOnlyList<string> Names(EffectiveObject effective, string tagName)
    {
        return
        [
            .. effective.Tags
                .Where(t => string.Equals(t.TagName, tagName, StringComparison.OrdinalIgnoreCase))
                .SelectMany(t => t.Value.Split(Separators, StringSplitOptions.RemoveEmptyEntries))
        ];
    }
}