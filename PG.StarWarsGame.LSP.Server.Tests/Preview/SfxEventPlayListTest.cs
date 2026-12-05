// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Localisation;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Server.Preview;

namespace PG.StarWarsGame.LSP.Server.Tests.Preview;

/// <summary>
///     What the sound player plays for an SFX event (#499): its effective lists, in the order written,
///     and the two switches the play rules read.
/// </summary>
public sealed class SfxEventPlayListTest
{
    private static EffectiveTag Tag(string name, string value)
    {
        return new EffectiveTag(name, value, $"<{name}>{value}</{name}>", VariantProvenance.Own, "E", null);
    }

    private static EffectiveObject Event(params EffectiveTag[] tags)
    {
        return new EffectiveObject("E", "SFXEvent", true, false, null, ["E"], [.. tags]);
    }

    [Fact]
    public void From_ReadsEveryList_InTheOrderWritten_RepeatsKept()
    {
        var list = SfxEventPlayList.From(Event(
            Tag("Pre_Samples", "pre.wav"),
            Tag("Samples", "a.wav, b.wav  c.wav,a.wav"),
            Tag("Post_Samples", "post_1.wav, post_2.wav"),
            Tag("Text_ID", "TEXT_SFX_A, TEXT_SFX_B")), true, TestCatalogues.English);

        Assert.True(list.Found);
        Assert.Null(list.Reason);
        Assert.Equal(["pre.wav"], list.PreSamples);
        Assert.Equal(["a.wav", "b.wav", "c.wav", "a.wav"], list.Samples);
        Assert.Equal(["post_1.wav", "post_2.wav"], list.PostSamples);
        Assert.Equal(["TEXT_SFX_A", "TEXT_SFX_B"], list.TextIds);
    }

    [Fact]
    public void From_ReadsTheTwoSwitchesThePlayRulesNeed()
    {
        var on = SfxEventPlayList.From(Event(Tag("Localize", "Yes"), Tag("Play_Sequentially", "Yes")), true,
            TestCatalogues.English);
        var off = SfxEventPlayList.From(Event(Tag("Samples", "a.wav")), true, TestCatalogues.English);

        Assert.True(on.Localize);
        Assert.True(on.PlaySequentially);
        Assert.False(off.Localize);
        Assert.False(off.PlaySequentially);
    }

    [Fact]
    public void From_NamesThePresetsAnEventCopies()
    {
        var copied = new EffectiveObject("E", "SFXEvent", true, false, null, ["E", "P", "Q"],
            [Tag("Samples", "a.wav")]) { CopiesPreset = true };

        Assert.Equal(["P", "Q"], SfxEventPlayList.From(copied, true, TestCatalogues.English).Presets);
        Assert.Empty(SfxEventPlayList.From(Event(Tag("Samples", "a.wav")), true, TestCatalogues.English).Presets);
    }

    [Fact]
    public void From_AnEventWhoseTagsAreNotKnown_SaysSo_AndListsNothing()
    {
        var shipped = new EffectiveObject("Unit_Fire", "SFXEvent", true, false, null, ["Unit_Fire"],
            ImmutableArray<EffectiveTag>.Empty);

        var list = SfxEventPlayList.From(shipped, false, TestCatalogues.English);

        Assert.True(list.Found);
        Assert.Empty(list.Samples);
        Assert.NotNull(list.Reason);
        Assert.Contains("Unit_Fire", list.Reason);
    }

    [Fact]
    public void From_AnEventNotFound_SaysSo()
    {
        var missing = new EffectiveObject("Nope", null, false, false, null, [], []);

        var list = SfxEventPlayList.From(missing, false, TestCatalogues.English);

        Assert.False(list.Found);
        Assert.Contains("Nope", list.Reason);
    }

    // ── a sample's text (FR-13) ──────────────────────────────────────────────
    //
    // Measured: the game reads Text_ID only at load, and only for a localized event, where it checks the
    // count against Samples. Petroglyph's own tool shows Samples[i] beside Text_ID[i]; the player does
    // the same, and only where the game's check would pass.

    private sealed class Texts(Dictionary<string, string> values) : ILocalisationIndex
    {
        public IEnumerable<string> Keys => values.Keys;
        public bool ContainsKey(string key) => values.ContainsKey(key);
        public string? GetValue(string key) => values.GetValueOrDefault(key);
    }

    private static readonly Texts Alpha = new(new Dictionary<string, string> { ["TEXT_SFX_A"] = "Alpha" });

    [Fact]
    public void From_ALocalizedEvent_PairsEachSampleWithItsText_TheTextWhereTheKeyHasOne()
    {
        var list = SfxEventPlayList.From(Event(
                Tag("Localize", "Yes"), Tag("Samples", "a.wav, b.wav"), Tag("Text_ID", "TEXT_SFX_A, TEXT_SFX_B")),
            true, TestCatalogues.English, Alpha);

        Assert.Equal([new SampleText("TEXT_SFX_A", "Alpha"), new SampleText("TEXT_SFX_B", null)],
            list.SampleTexts);
    }

    [Fact]
    public void From_AnEventNotLocalized_OrWithCountsThatDiffer_PairsNothing()
    {
        var plain = SfxEventPlayList.From(Event(Tag("Samples", "a.wav"), Tag("Text_ID", "TEXT_SFX_A")), true,
            TestCatalogues.English, Alpha);
        var uneven = SfxEventPlayList.From(Event(
                Tag("Localize", "Yes"), Tag("Samples", "a.wav, b.wav"), Tag("Text_ID", "TEXT_SFX_A")),
            true, TestCatalogues.English, Alpha);

        Assert.Empty(plain.SampleTexts);
        Assert.Empty(uneven.SampleTexts);
    }
}