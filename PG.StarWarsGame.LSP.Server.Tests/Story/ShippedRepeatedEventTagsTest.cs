// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Schema.Providers;
using PG.StarWarsGame.LSP.Story.Model;
using PG.StarWarsGame.LSP.Testing;
using PG.StarWarsGame.LSP.Xml.Validation;

namespace PG.StarWarsGame.LSP.Server.Tests.Story;

/// <summary>
///     The shipped events that write a tag twice, read from the games' own files: the story model
///     and the checks hold what the game holds. The parser and producer tests carry the same shapes
///     for a clone without the games. Skipped when the corpus is not next to the repo.
/// </summary>
public sealed class ShippedRepeatedEventTagsTest
{
    private static readonly string Schema = Path.Combine(RepositoryFiles.Root, "schema", "eaw");

    public static bool CorpusPresent =>
        Directory.Exists(Schema) && File.Exists(Corpus("eaw", "Story_tutorial_m07_space.xml")) &&
        File.Exists(Corpus("foc", "Story_tutorial_m07_space.xml"));

    [Theory(SkipUnless = nameof(CorpusPresent),
        Skip = "Game corpus (eaw/, foc/) or schema/eaw not found next to the repo.")]
    [InlineData("eaw", "Story_tutorial_m07_space.xml", "Tutorial_M07_Mining_Facility_06", "STORY_SPEECH_DONE")]
    [InlineData("foc", "Story_tutorial_m07_space.xml", "Tutorial_M07_Mining_Facility_06", "STORY_SPEECH_DONE")]
    [InlineData("eaw", "Story_empire_actii_m06_land.xml", "Empire_A02M06_Encourage_Pod_Walker_Highlight",
        "STORY_AI_NOTIFICATION")]
    [InlineData("foc", "Story_empire_actii_m06_land.xml", "Empire_A02M06_Encourage_Pod_Walker_Highlight",
        "STORY_AI_NOTIFICATION")]
    public void AnEventWithTwoTypes_IsTheLast(string game, string file, string eventName, string type)
    {
        var (text, uri, storyEvent) = Read(game, file, eventName);
        Assert.Equal(type, storyEvent.EventType);

        var typeLines = storyEvent.Tags.Where(t => t.Name.Equals("Event_Type", StringComparison.OrdinalIgnoreCase))
            .Select(t => t.ValueRange.StartLine).ToList();
        Assert.Equal(2, typeLines.Count);
        var checkedTypes = Facts(text, uri).OfType<StoryEventFact>()
            .Where(f => !f.IsReward && typeLines.Contains(f.Line)).Select(f => f.EventType);
        Assert.Equal([type], checkedTypes);
    }

    [Theory(SkipUnless = nameof(CorpusPresent),
        Skip = "Game corpus (eaw/, foc/) or schema/eaw not found next to the repo.")]
    [InlineData("eaw")]
    [InlineData("foc")]
    public void ARewardParamWrittenTwice_IsTheLast(string game)
    {
        var (text, uri, storyEvent) =
            Read(game, "Story_rebel_actiii_m07_space.xml", "Rebel_A3_M07_Pirate_Escaped_01");
        var param = Assert.Single(storyEvent.RewardParams);
        Assert.Equal((0, "Empire"), (param.Position, param.RawValue));

        var checkedParams = Facts(text, uri).OfType<StoryParamFact>()
            .Where(f => f.IsReward && f.SlotPosition == 0 && f.Line >= storyEvent.Range.StartLine &&
                        f.Line <= storyEvent.Range.EndLine);
        Assert.Equal(["Empire"], checkedParams.Select(f => f.RawValue));
    }

    private static string Corpus(string game, string file)
    {
        return Path.Combine(RepositoryFiles.Root, game, "Data", "XML", file);
    }

    private static (string Text, string Uri, StoryEvent Event) Read(string game, string file, string eventName)
    {
        var path = Corpus(game, file);
        var text = File.ReadAllText(path);
        var uri = new Uri(path).AbsoluteUri;
        return (text, uri, Assert.Single(StoryThreadParser.Parse(text, uri).Events, e => e.Name == eventName));
    }

    private static IReadOnlyList<XmlFact> Facts(string text, string uri)
    {
        using var schema = new LocalFileSchemaProvider(Schema, new FileSystem(),
            NullLogger<LocalFileSchemaProvider>.Instance);
        return new StoryFactProducer(schema, new FakeFileTypeRegistry(), new FileHelper(new FileSystem()))
            .Produce(text, uri);
    }
}