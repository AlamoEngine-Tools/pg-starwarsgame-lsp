// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Story.Graph;
using PG.StarWarsGame.LSP.Story.Model;

namespace PG.StarWarsGame.LSP.Story.Tests.Graph;

/// <summary>
///     What a story's events name (#497): its flags, notifications and AI triggers, each with the
///     events that use it, and for one event what it waits for, what waits for it and the objects
///     it names. One projection, so the Mod Browser's tree and the numbers measured on the games
///     cannot disagree.
/// </summary>
public sealed class StoryNamesTest
{
    private const string UriA = "file:///ws/data/xml/story_a.xml";
    private const string UriB = "file:///ws/data/xml/story_b.xml";
    private const string LuaUri = "file:///ws/data/scripts/story/story_a.lua";

    private static ISchemaProvider Schema { get; } = new SchemaProviderBuilder().WithEnums(
        new EnumDefinition
        {
            Name = "StoryEventType",
            Values =
            [
                Value("STORY_TRIGGER"),
                Value("STORY_FLAG", Param(0, "StoryFlag")),
                Value("STORY_AI_NOTIFICATION", Param(0, "StoryNotification")),
                Value("STORY_ENTER", Param(0, "Planet"), Param(1, "GameObjectType"))
            ]
        },
        new EnumDefinition
        {
            Name = "StoryRewardType",
            Values =
            [
                Value("TRIGGER_EVENT", Param(0, "StoryEventName")),
                Value("SET_FLAG", Param(0, "StoryFlag")),
                Value("TRIGGER_AI", Param(0, "StoryAiTrigger")),
                Value("LINK_TACTICAL", Param(6, "StoryPlotFile")),
                Value("DISABLE_BRANCH", Param(0, "StoryBranch")),
                Value("UNIQUE_UNIT", Param(0, "GameObjectType"))
            ]
        }).Build();

    private static EnumValueDefinition Value(string name, params ParamDefinition[] parameters)
    {
        return new EnumValueDefinition { Name = name, Params = parameters.Length > 0 ? parameters : null };
    }

    private static ParamDefinition Param(int position, string referenceTypeName)
    {
        return new ParamDefinition
        {
            Position = position, ValueType = XmlValueType.NameReference, ReferenceTypeName = referenceTypeName
        };
    }

    private static StoryThread Thread(string uri, string inner)
    {
        return StoryThreadParser.Parse($"<Story>{inner}</Story>", uri);
    }

    private static StoryNames Names(IReadOnlyList<LuaStoryMachine> machines, params StoryThread[] threads)
    {
        return StoryNames.Of(new StoryGraphBuilder(Schema).Build(threads, null, machines), machines, Schema);
    }

    private static StoryNames Names(params StoryThread[] threads)
    {
        return Names([], threads);
    }

    private static string EventId(string uri, string name)
    {
        return StoryGraphBuilder.EventNodeId(uri, name);
    }

    private static string Event(string name, string body = "")
    {
        return $"<Event Name=\"{name}\">{body}</Event>";
    }

    private static string Sets(string flag)
    {
        return $"<Reward_Type>SET_FLAG</Reward_Type><Reward_Param1>{flag}</Reward_Param1>";
    }

    private static string Reads(string flag)
    {
        return $"<Event_Type>STORY_FLAG</Event_Type><Event_Param1>{flag}</Event_Param1>";
    }

    private static string ListensFor(string notification)
    {
        return $"<Event_Type>STORY_AI_NOTIFICATION</Event_Type><Event_Param1>{notification}</Event_Param1>";
    }

    // A script with one state that emits the given notifications on entering it.
    private static LuaStoryMachine Emitting(params string[] notifications)
    {
        var enter = new LuaStoryPhase([.. notifications.Select(n => new LuaStoryEmission(n, 0))], [], [], []);
        return new LuaStoryMachine(LuaUri, "story_a",
            [new LuaStoryState("Start", "State_Start", enter, LuaStoryPhase.Empty, LuaStoryPhase.Empty)]);
    }

    [Fact]
    public void AThreadsEvents_AreItsOwn_InDocumentOrder()
    {
        var names = Names(Thread(UriA, Event("Second") + Event("First")), Thread(UriB, Event("Other")));

        Assert.Equal(["Second", "First"], names.EventsOf(UriA).Select(e => e.Label));
        Assert.Equal(["Other"], names.EventsOf(UriB).Select(e => e.Label));
        Assert.Empty(names.EventsOf("file:///ws/data/xml/none.xml"));
    }

    [Fact]
    public void AnEvent_IsFoundByItsNodeId_AndAJunctionIsNot()
    {
        var names = Names(Thread(UriA, Event("A") + Event("B") + Event("C", "<Prereq>A B</Prereq>")));

        Assert.Equal("C", names.Event(EventId(UriA, "C"))?.Label);
        Assert.Null(names.Event(EventId(UriA, "C") + "#g0"));
        Assert.Null(names.Event(EventId(UriA, "Nothing")));
    }

    [Fact]
    public void AFlag_IsListedOnce_WithTheEventsThatSetItAndThoseThatReadIt()
    {
        var names = Names(
            Thread(UriA, Event("Setter", Sets("Won")) + Event("Reader", Reads("WON"))),
            Thread(UriB, Event("Elsewhere", Reads("won"))));

        var flag = Assert.Single(names.All(StoryNameKind.Flag));
        // Named as it is first written; a flag is one whatever its case.
        Assert.Equal("Won", flag.Name);
        Assert.Equal([("Setter", true), ("Reader", false), ("Elsewhere", false)],
            flag.Uses.Select(u => (u.Event.Label, u.Writes)));
        Assert.True(flag.Resolves);
        Assert.Same(flag, names.Find(StoryNameKind.Flag, "wON"));
    }

    [Fact]
    public void AFlagNoEventSets_DoesNotResolve()
    {
        var names = Names(Thread(UriA, Event("Reader", Reads("Never_Set"))));

        Assert.False(Assert.Single(names.All(StoryNameKind.Flag)).Resolves);
    }

    [Fact]
    public void ANotification_ListsItsListeners_AndResolvesWhenAScriptOfTheStoryEmitsIt()
    {
        var names = Names([Emitting("Fleet_Ready")],
            Thread(UriA, Event("Heard", ListensFor("fleet_ready")) + Event("Deaf", ListensFor("Never_Raised"))));

        var notifications = names.All(StoryNameKind.Notification);
        Assert.Equal(["fleet_ready", "Never_Raised"], notifications.Select(n => n.Name));
        Assert.Equal(["Heard"], notifications[0].Uses.Select(u => u.Event.Label));
        Assert.Equal([LuaUri], notifications[0].EmittedBy);
        Assert.True(notifications[0].Resolves);
        Assert.Empty(notifications[1].EmittedBy);
        Assert.False(notifications[1].Resolves);
    }

    [Fact]
    public void AnAiTrigger_ListsTheEventsThatSetIt()
    {
        var names = Names(Thread(UriA,
            Event("Go", "<Reward_Type>TRIGGER_AI</Reward_Type><Reward_Param1>Attack_Now</Reward_Param1>")));

        var trigger = Assert.Single(names.All(StoryNameKind.AiTrigger));
        Assert.Equal("Attack_Now", trigger.Name);
        Assert.Equal([("Go", true)], trigger.Uses.Select(u => (u.Event.Label, u.Writes)));
    }

    [Fact]
    public void WhatAnEventNames_IsEachNameOnce_WithWhetherItWritesIt()
    {
        var names = Names(Thread(UriA,
            Event("Both", Reads("Seen, Won") + Sets("Won")) + Event("Other", Sets("Unrelated"))));
        var both = names.Event(EventId(UriA, "Both"))!;

        Assert.Equal([("Seen", false), ("Won", false), ("Won", true)],
            names.NamedBy(both, StoryNameKind.Flag).Select(u => (u.Name.Name, u.Writes)));
        Assert.Empty(names.NamedBy(both, StoryNameKind.Notification));
    }

    [Fact]
    public void WhatAnEventWaitsFor_IsResolvedInItsOwnThread_AndANameNoEventOfItHasStaysAName()
    {
        // Elsewhere is an event, of another thread: a prerequisite never reaches it.
        var names = Names(
            Thread(UriA, Event("A") + Event("C", "<Prereq>A Elsewhere</Prereq><Prereq>a</Prereq>")),
            Thread(UriB, Event("Elsewhere")));

        var waits = names.WaitsFor(names.Event(EventId(UriA, "C"))!);

        Assert.Equal(["A", "Elsewhere"], waits.Select(w => w.Name));
        Assert.Equal([EventId(UriA, "A")], waits[0].Events.Select(e => e.Id));
        Assert.Empty(waits[1].Events);
    }

    [Fact]
    public void WhatWaitsForAnEvent_AreTheEventsOfItsThreadWhosePrerequisitesNameIt()
    {
        var names = Names(
            Thread(UriA,
                Event("A") + Event("B", "<Prereq>A</Prereq>") + Event("C", "<Prereq>X</Prereq><Prereq>a</Prereq>")),
            Thread(UriB, Event("Far", "<Prereq>A</Prereq>")));

        Assert.Equal(["B", "C"], names.WaitedBy(names.Event(EventId(UriA, "A"))!).Select(e => e.Label));
        Assert.Empty(names.WaitedBy(names.Event(EventId(UriA, "B"))!));
    }

    [Fact]
    public void TheObjectsAnEventNames_AreItsReferenceParameters_AndNoneOfTheStorysOwnNames()
    {
        var names = Names(Thread(UriA,
            Event("Arrive",
                "<Event_Type>STORY_ENTER</Event_Type><Event_Param1>Hoth, Yavin</Event_Param1>" +
                "<Event_Param2>Star_Destroyer</Event_Param2>" +
                "<Reward_Type>UNIQUE_UNIT</Reward_Type><Reward_Param1>Star_Destroyer</Reward_Param1>") +
            Event("Own", Sets("A_Flag")) +
            Event("Plot",
                "<Reward_Type>LINK_TACTICAL</Reward_Type><Reward_Param7>Story_Plots_Battle.xml</Reward_Param7>")));

        Assert.Equal([("Hoth", "Planet"), ("Yavin", "Planet"), ("Star_Destroyer", "GameObjectType")],
            names.Objects(names.Event(EventId(UriA, "Arrive"))!).Select(o => (o.Name, o.ReferenceType)));
        Assert.Empty(names.Objects(names.Event(EventId(UriA, "Own"))!));
        Assert.Empty(names.Objects(names.Event(EventId(UriA, "Plot"))!));
    }
}
