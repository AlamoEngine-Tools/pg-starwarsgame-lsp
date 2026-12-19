// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Xml.Parsing;
using PG.StarWarsGame.LSP.Xml.Tests.Fakes;
using PG.StarWarsGame.LSP.Xml.Tests.Util;

namespace PG.StarWarsGame.LSP.Xml.Tests.Parsing;

public sealed class XmlStorySymbolCollectionTest
{
    private const string Uri = "file:///ws/data/xml/story_test.xml";

    private static async Task<DocumentIndex> ParseAsync(string xml, bool typedAsStoryParser = true)
    {
        var registry = new StubRegistry(typedAsStoryParser ? ["StoryParser"] : []);
        var parser = new XmlGameDocumentParser(new FileHelper(new MockFileSystem()),
            StoryEnumSchemaProvider.Build(), registry, NullLogger<XmlGameDocumentParser>.Instance,
            TestParseCache.For(new FakeGameWorkspaceHost()), new AllowAllEaWContext());
        return await parser.ParseAsync(Uri, xml, 1, CancellationToken.None);
    }

    // ── Definitions ──────────────────────────────────────────────────────────

    [Fact]
    public async Task EventName_EmitsStoryEventSymbol_AtNameValue()
    {
        var index = await ParseAsync("<Story>\n<Event Name=\"Rebel_M01_Start\">\n</Event>\n</Story>");

        var symbol = Assert.Single(index.Symbols, s => s.TypeName == "StoryEvent");
        Assert.Equal("Rebel_M01_Start", symbol.Id);
        Assert.Equal(GameSymbolKind.XmlObject, symbol.Kind);
        var origin = Assert.IsType<FileOrigin>(symbol.Origin);
        Assert.Equal(1, origin.Line);
        Assert.Equal("<Event Name=\"".Length, origin.Column);
    }

    [Fact]
    public async Task SetFlagParam_EmitsStoryFlagSymbol()
    {
        var index = await ParseAsync(
            "<Story><Event Name=\"E\"><Reward_Type>SET_FLAG</Reward_Type>" +
            "<Reward_Param1>REBEL_TRAP_SET</Reward_Param1></Event></Story>");

        var flag = Assert.Single(index.Symbols, s => s.TypeName == "StoryFlag");
        Assert.Equal("REBEL_TRAP_SET", flag.Id);
    }

    /// <summary>A name in a comment is none the game reads, and the one beside it keeps its place.</summary>
    [Fact]
    public async Task AParamWithAComment_NamesWhatTheGameReads_WhereItIsWritten()
    {
        foreach (var written in CommentedValues.Of("Alpha"))
        {
            var xml = "<Story>\r\n<Event Name=\"E\">\r\n<Reward_Type>SPAWN_UNIT</Reward_Type>\r\n" +
                      $"<Reward_Param1>{written}</Reward_Param1>\r\n</Event>\r\n</Story>";
            var index = await ParseAsync(xml);

            var reference = Assert.Single(index.References);
            Assert.Equal("Alpha", reference.TargetId);
            Assert.Equal("Alpha",
                CommentedValues.TextAt(xml, reference.Line, reference.Column, reference.Length));
        }
    }

    // TRIGGER_AI's first parameter names an AI story trigger, which the game keeps apart from the
    // flags SET_FLAG creates: the reward sets it on the faction's AI player, and Lua's
    // Check_Story_Flag reads only those. The vanilla games set 35 such names each and never one
    // of them as a flag, so the trigger is a symbol of its own type rather than a flag.
    [Fact]
    public async Task TriggerAiParam_EmitsAiStoryTriggerSymbol()
    {
        var index = await ParseAsync(
            "<Story><Event Name=\"E\"><Reward_Type>TRIGGER_AI</Reward_Type>" +
            "<Reward_Param1>MANDO_CONSTRUCTION_01_BARRACKS</Reward_Param1>" +
            "<Reward_Param2>UNDERWORLD</Reward_Param2></Event></Story>");

        var trigger = Assert.Single(index.Symbols, s => s.TypeName == "StoryAiTrigger");
        Assert.Equal("MANDO_CONSTRUCTION_01_BARRACKS", trigger.Id);
        Assert.DoesNotContain(index.Symbols, s => s.TypeName == "StoryFlag");
    }

    // ── References ───────────────────────────────────────────────────────────

    [Fact]
    public async Task TacticalPlotFileParam_EmitsWorkspaceFileReference()
    {
        // STORY_SPACE_TACTICAL Event_Param1 references a tactical plot manifest file; it must
        // navigate/rename like the campaign and manifest plot tags (same storyplotmanifest: key).
        var index = await ParseAsync(
            "<Story>\n<Event Name=\"E\">\n<Event_Type>STORY_SPACE_TACTICAL</Event_Type>\n" +
            "<Event_Param1>Story_Plots_M1_Space.xml</Event_Param1>\n</Event>\n</Story>");

        var reference = Assert.Single(index.References, r => r.ExpectedKind == GameSymbolKind.WorkspaceFile);
        Assert.Equal("storyplotmanifest:story_plots_m1_space.xml", reference.TargetId);
        Assert.Equal("StoryPlotManifest", reference.ExpectedTypeName);
        Assert.Equal(3, reference.Line);
        Assert.Equal("<Event_Param1>".Length, reference.Column);
    }

    [Fact]
    public async Task TriggerEventParam_EmitsStoryEventReference()
    {
        var index = await ParseAsync(
            "<Story>\n<Event Name=\"Src\">\n<Reward_Type>TRIGGER_EVENT</Reward_Type>\n" +
            "<Reward_Param1>Target_Event</Reward_Param1>\n</Event>\n</Story>");

        var reference = Assert.Single(index.References, r => r.ExpectedTypeName == "StoryEvent");
        Assert.Equal("Target_Event", reference.TargetId);
        Assert.Equal(3, reference.Line);
        Assert.Equal("<Reward_Param1>".Length, reference.Column);
        Assert.Equal("Target_Event".Length, reference.Length);
    }

    [Fact]
    public async Task PrereqTokens_EmitColumnAccurateStoryEventReferences()
    {
        var index = await ParseAsync(
            "<Story>\n<Event Name=\"E\">\n<Prereq>Alpha Beta</Prereq>\n</Event>\n</Story>");

        var refs = index.References.Where(r => r.ExpectedTypeName == "StoryEvent").ToList();
        Assert.Equal(["Alpha", "Beta"], refs.Select(r => r.TargetId));
        Assert.Equal("<Prereq>Alpha ".Length, refs[1].Column);
        Assert.Equal(2, refs[1].Line);
    }

    [Fact]
    public async Task AiNotificationParam_EmitsStoryNotificationReferences_PerToken()
    {
        var index = await ParseAsync(
            "<Story><Event Name=\"E\"><Event_Type>STORY_AI_NOTIFICATION</Event_Type>" +
            "<Event_Param2>Ping_A Ping_B</Event_Param2></Event></Story>");

        var refs = index.References.Where(r => r.ExpectedTypeName == "StoryNotification").ToList();
        Assert.Equal(["Ping_A", "Ping_B"], refs.Select(r => r.TargetId));
    }

    /// <summary>The shape of a shipped event with two types: the game keeps the last.</summary>
    [Fact]
    public async Task AnEventWithTwoTypes_ReadsItsParamsAsTheLast()
    {
        var index = await ParseAsync(
            "<Story><Event Name=\"Empire_A02M06_Encourage_Pod_Walker_Highlight\">" +
            "<Event_Type>STORY_TRIGGER</Event_Type><Event_Type>STORY_AI_NOTIFICATION</Event_Type>" +
            "<Event_Param2>A02M06_ENCOURAGE_POD_WALKER</Event_Param2></Event></Story>");

        var reference = Assert.Single(index.References, r => r.ExpectedTypeName == "StoryNotification");
        Assert.Equal("A02M06_ENCOURAGE_POD_WALKER", reference.TargetId);
    }

    [Fact]
    public async Task ARewardWithTwoTypes_ReadsItsParamsAsTheLast()
    {
        var index = await ParseAsync(
            "<Story><Event Name=\"E\"><Reward_Type>SET_FLAG</Reward_Type><Reward_Type>TBD</Reward_Type>" +
            "<Reward_Type>TRIGGER_EVENT</Reward_Type><Reward_Param1>Target</Reward_Param1></Event></Story>");

        Assert.DoesNotContain(index.Symbols, s => s.TypeName == "StoryFlag");
        Assert.Equal("Target", Assert.Single(index.References, r => r.ExpectedTypeName == "StoryEvent").TargetId);
    }

    /// <summary>The flag the game sets is the one it keeps; the overwritten name still renames where it is written.</summary>
    [Fact]
    public async Task ASetFlagParamWrittenTwice_DefinesTheLast()
    {
        var index = await ParseAsync(
            "<Story><Event Name=\"E\"><Reward_Type>SET_FLAG</Reward_Type>" +
            "<Reward_Param1>OLD_FLAG</Reward_Param1><Reward_Param1>NEW_FLAG</Reward_Param1></Event></Story>");

        Assert.Equal("NEW_FLAG", Assert.Single(index.Symbols, s => s.TypeName == "StoryFlag").Id);
        Assert.Equal("OLD_FLAG", Assert.Single(index.References, r => r.ExpectedTypeName == "StoryFlag").TargetId);
    }

    [Fact]
    public async Task ObjectTypedParam_KnownObjectType_EmitsTypedReference()
    {
        // A Planet-typed reward param navigates with the concrete type (mismatch checks apply).
        var index = await ParseAsync(
            "<Story><Event Name=\"E\"><Reward_Type>SPAWN_UNIT</Reward_Type>" +
            "<Reward_Param1>Mon_Calamari_Cruiser</Reward_Param1>" +
            "<Reward_Param2>Kuat</Reward_Param2></Event></Story>");

        var planet = Assert.Single(index.References, r => r.TargetId == "Kuat");
        Assert.Equal("Planet", planet.ExpectedTypeName);
        Assert.Equal("Kuat".Length, planet.Length);
    }

    [Fact]
    public async Task ObjectTypedParam_UmbrellaType_EmitsUntypedReference()
    {
        // "GameObjectType" matches no concrete symbol TypeName - the reference resolves untyped
        // so any unit/structure/hero counts and no bogus type-mismatch fires.
        var index = await ParseAsync(
            "<Story><Event Name=\"E\"><Reward_Type>SPAWN_UNIT</Reward_Type>" +
            "<Reward_Param1>Mon_Calamari_Cruiser</Reward_Param1></Event></Story>");

        var unit = Assert.Single(index.References, r => r.TargetId == "Mon_Calamari_Cruiser");
        Assert.Null(unit.ExpectedTypeName);
    }

    [Fact]
    public async Task IncrementFlagParam_IsAReference_NotADefinition()
    {
        var index = await ParseAsync(
            "<Story><Event Name=\"E\"><Reward_Type>INCREMENT_FLAG</Reward_Type>" +
            "<Reward_Param1>COUNTER</Reward_Param1></Event></Story>");

        Assert.DoesNotContain(index.Symbols, s => s.TypeName == "StoryFlag");
        var reference = Assert.Single(index.References, r => r.ExpectedTypeName == "StoryFlag");
        Assert.Equal("COUNTER", reference.TargetId);
    }

    // ── Gating ───────────────────────────────────────────────────────────────

    [Fact]
    public async Task DocumentNotTypedStoryParser_EmitsNoStorySymbols()
    {
        var index = await ParseAsync(
            "<Story><Event Name=\"E\"><Prereq>A</Prereq></Event></Story>",
            false);

        Assert.DoesNotContain(index.Symbols, s => s.TypeName == "StoryEvent");
        Assert.DoesNotContain(index.References, r => r.ExpectedTypeName == "StoryEvent");
    }

    // ── fakes ────────────────────────────────────────────────────────────────

    private sealed class StubRegistry(string[] types) : IFileTypeRegistry
    {
        public ImmutableArray<string> GetTypesForFile(string fileUri)
        {
            return [.. types];
        }

        public void RegisterFile(string fileUri, ImmutableArray<string> typeNames)
        {
        }

        public void UnregisterFile(string fileUri)
        {
        }

        public IReadOnlyDictionary<string, ImmutableArray<string>> All =>
            new Dictionary<string, ImmutableArray<string>>();
    }

    private static class StoryEnumSchemaProvider
    {
        private static readonly EnumDefinition Events = new()
        {
            Name = "StoryEventType",
            Values =
            [
                new EnumValueDefinition { Name = "STORY_AI_NOTIFICATION", Params = [Param(1, "StoryNotification")] },
                new EnumValueDefinition { Name = "STORY_FLAG", Params = [Param(0, "StoryFlag")] },
                new EnumValueDefinition { Name = "STORY_SPACE_TACTICAL", Params = [Param(0, "StoryPlotFile")] }
            ]
        };

        private static readonly EnumDefinition Rewards = new()
        {
            Name = "StoryRewardType",
            Values =
            [
                new EnumValueDefinition { Name = "TRIGGER_EVENT", Params = [Param(0, "StoryEventName")] },
                new EnumValueDefinition { Name = "SET_FLAG", Params = [Param(0, "StoryFlag")] },
                new EnumValueDefinition { Name = "INCREMENT_FLAG", Params = [Param(0, "StoryFlag")] },
                new EnumValueDefinition { Name = "TRIGGER_AI", Params = [Param(0, "StoryAiTrigger")] },
                new EnumValueDefinition
                {
                    Name = "SPAWN_UNIT",
                    Params = [Param(0, "GameObjectType"), Param(1, "Planet")]
                }
            ]
        };

        private static ParamDefinition Param(int position, string referenceType)
        {
            return new ParamDefinition
            {
                Position = position, ValueType = XmlValueType.NameReference,
                ReferenceTypeName = referenceType
            };
        }

        public static FakeSchemaProvider Build()
        {
            // "Planet" is a real types.yaml object type; "GameObjectType" is an umbrella that no
            // concrete symbol carries - mirrors the production schema.
            return new SchemaProviderBuilder()
                .WithEnum(Events)
                .WithEnum(Rewards)
                .WithObjectType(new GameObjectTypeDefinition { TypeName = "Planet" })
                .Build();
        }
    }
}