// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Story.Graph;
using PG.StarWarsGame.LSP.Story.Model;

namespace PG.StarWarsGame.LSP.Story.Tests.Graph;

public sealed class StoryGraphDiagnosticsProducerTest
{
    private const string UriA = "file:///ws/data/xml/story_a.xml";
    private const string UriB = "file:///ws/data/xml/story_b.xml";

    private static readonly ISchemaProvider Schema = DiagnosticsSchemaProvider.Build();

    private static StoryCampaignModel Model(
        IReadOnlyList<(string Uri, string Inner)> threads,
        IReadOnlyList<string>? suspendedUris = null,
        IReadOnlyList<string>? luaScripts = null)
    {
        var parsed = threads
            .Select(t => StoryThreadParser.Parse($"<Story>{t.Inner}</Story>", t.Uri))
            .ToList();
        return new StoryCampaignModel("GC", "Rebel", parsed,
            (suspendedUris ?? []).ToHashSet(StringComparer.Ordinal),
            new StoryGraphBuilder(Schema).Build(parsed)) { LuaScripts = luaScripts ?? [] };
    }

    private static IReadOnlyList<StoryGraphDiagnostic> Produce(StoryCampaignModel model, string uri = UriA)
    {
        return new StoryGraphDiagnosticsProducer(Schema, ResxMessageCatalog.Server("en")).Produce(model, uri);
    }

    // A listener the game never reaches is a warning on its name: the file is valid, the event is dead.
    [Fact]
    public void GenericListener_TheGameNeverRaises_WarnsOnTheName()
    {
        var model = Model([
            (UriA,
                "<Event Name=\"Dead\"><Event_Type>STORY_GENERIC</Event_Type><Event_Param1>right_click</Event_Param1></Event>")
        ]);

        var dead = Assert.Single(Produce(model), d => d.Message.Contains("never fires"));

        Assert.Equal(DiagnosticLevel.Warning, dead.Severity);
    }

    /// <summary>A file opened under another spelling of its path is the same file, with the same problems.</summary>
    [Fact]
    public void AThreadOpenedUnderAnotherSpelling_GetsItsDiagnostics()
    {
        var model = Model([
            (UriA,
                "<Event Name=\"Dead\"><Event_Type>STORY_GENERIC</Event_Type><Event_Param1>right_click</Event_Param1></Event>")
        ]);

        Assert.Equal(Produce(model).Select(d => d.Message),
            Produce(model, "file:///ws/Data/XML/Story_A.xml").Select(d => d.Message));
        Assert.NotEmpty(Produce(model));
    }

    [Fact]
    public void DuplicateEventNames_ErrorOnEveryOccurrence()
    {
        var model = Model([(UriA, "<Event Name=\"Twice\"/><Event Name=\"twice\"/>")]);

        var duplicates = Produce(model)
            .Where(d => d.Message.Contains("defined 2 times")).ToList();

        Assert.Equal(2, duplicates.Count);
        Assert.All(duplicates, d => Assert.Equal(DiagnosticLevel.Error, d.Severity));
    }

    [Fact]
    public void PrereqCycle_WarnsOnMembersInThisDocumentOnly()
    {
        var model = Model([
            (UriA, "<Event Name=\"A\"><Prereq>B</Prereq></Event>"),
            (UriB, "<Event Name=\"B\"><Prereq>A</Prereq></Event>")
        ]);

        var cycleWarnings = Produce(model).Where(d => d.Message.Contains("prerequisite cycle")).ToList();

        var warning = Assert.Single(cycleWarnings);
        Assert.Contains("'A'", warning.Message);
        Assert.Equal(DiagnosticLevel.Warning, warning.Severity);
    }

    [Fact]
    public void UnreachableEvent_Warns()
    {
        var model = Model([(UriA, "<Event Name=\"B\"><Prereq>Ghost</Prereq></Event>")]);

        var diags = Produce(model);

        Assert.Contains(diags, d => d.Message.Contains("can never fire"));
        // The dangling prereq itself surfaces as an error too.
        Assert.Contains(diags, d => d.Message.Contains("'Ghost'") && d.Severity == DiagnosticLevel.Error);
    }

    [Fact]
    public void UnreachableEvents_AreNotFlaggedInSuspendedThreads()
    {
        var model = Model([(UriA, "<Event Name=\"B\"><Prereq>Ghost</Prereq></Event>")],
            [UriA]);

        Assert.DoesNotContain(Produce(model), d => d.Message.Contains("can never fire"));
    }

    [Fact]
    public void SuspendedThread_NothingActivatesIt_InformationDiagnostic()
    {
        var model = Model([
            (UriA, "<Event Name=\"B\"/>"),
            (UriB, "<Event Name=\"Main\"/>")
        ], [UriA]);

        var diag = Assert.Single(Produce(model), d => d.Message.Contains("suspended"));
        Assert.Equal(DiagnosticLevel.Information, diag.Severity);
        Assert.Equal(0, diag.Line);
    }

    [Fact]
    public void SuspendedThread_ActivatedByStoryElement_NoDiagnostic()
    {
        var model = Model([
            (UriA, "<Event Name=\"B\"/>"),
            (UriB, "<Event Name=\"Main\"><Reward_Type>STORY_ELEMENT</Reward_Type>" +
                   "<Reward_Param1>story_a</Reward_Param1></Event>")
        ], [UriA]);

        Assert.DoesNotContain(Produce(model), d => d.Message.Contains("suspended"));
    }

    [Fact]
    public void SuspendedThread_DrivenByAttachedLuaScript_NoDiagnostic()
    {
        var model = Model([(UriA, "<Event Name=\"B\"/>")],
            [UriA], ["Story_A"]);

        Assert.DoesNotContain(Produce(model), d => d.Message.Contains("suspended"));
    }

    // The scripting document lists the event tags in one order, and a warning used to hold every
    // event to it. The game reads each tag by name into its own slot and builds the event from the
    // slots afterwards, so the order in the file changes nothing: 216 of EaW's 5,390 shipped events
    // and 263 of FoC's 9,873 deviate from the document and run as written.
    [Theory]
    [InlineData("<Reward_Type>STORY_ELEMENT</Reward_Type><Event_Type>STORY_TRIGGER</Event_Type>")]
    [InlineData("<Event_Type>STORY_TRIGGER</Event_Type><Reward_Param1>x</Reward_Param1>" +
                "<Reward_Type>STORY_ELEMENT</Reward_Type>")]
    [InlineData("<Event_Type>STORY_TRIGGER</Event_Type><Story_Dialog_Popup>Yes</Story_Dialog_Popup>" +
                "<Prereq>E</Prereq><Story_Tag>T</Story_Tag>")]
    [InlineData("<Event_Type>STORY_TRIGGER</Event_Type><Reward_Type>STORY_ELEMENT</Reward_Type>" +
                "<Reward_Param1>x</Reward_Param1><Prereq>E</Prereq><Branch>B1</Branch><Perpetual>true</Perpetual>")]
    public void TagOrder_IsNotChecked_TheGameReadsEveryTagByName(string tags)
    {
        var model = Model([(UriA, $"<Event Name=\"E\">{tags}</Event>")]);

        Assert.DoesNotContain(Produce(model), d => d.Message.Contains("tag order"));
    }

    [Fact]
    public void FlagName_LongerThan31Characters_Errors()
    {
        var longFlag = new string('F', 32);
        var model = Model([
            (UriA,
                $"<Event Name=\"E\"><Reward_Type>SET_FLAG</Reward_Type>" +
                $"<Reward_Param1>{longFlag}</Reward_Param1></Event>")
        ]);

        var error = Assert.Single(Produce(model), d => d.Message.Contains("31"));
        Assert.Equal(DiagnosticLevel.Error, error.Severity);
    }

    [Fact]
    public void AmbiguousTarget_SurfacesAsWarning()
    {
        // Two events of one name in ONE file: the only ambiguity left, since a twin in another
        // file is either a legitimate campaign-wide target or invisible to the engine.
        var model = Model([
            (UriA,
                "<Event Name=\"Twin\"/><Event Name=\"Twin\"/>" +
                "<Event Name=\"Src\"><Reward_Type>RESET_EVENT</Reward_Type>" +
                "<Reward_Param1>Twin</Reward_Param1></Event>"),
            (UriB, "<Event Name=\"Twin\"/>")
        ]);

        var ambiguity = Assert.Single(Produce(model),
            d => d.Message.Contains("more than one event in the same plot file"));
        Assert.Equal(DiagnosticLevel.Warning, ambiguity.Severity);
    }

    [Fact]
    public void ProblemsOfOtherDocuments_AreNotIncluded()
    {
        var model = Model([
            (UriA, "<Event Name=\"A\"/>"),
            (UriB, "<Event Name=\"B\"><Prereq>Ghost</Prereq></Event>")
        ]);

        Assert.Empty(Produce(model));
    }
}

file static class DiagnosticsSchemaProvider
{
    private static readonly EnumDefinition Rewards = new()
    {
        Name = "StoryRewardType",
        Values =
        [
            new EnumValueDefinition
            {
                Name = "TRIGGER_EVENT",
                Params =
                [
                    new ParamDefinition
                    {
                        Position = 0, ValueType = XmlValueType.NameReference,
                        ReferenceTypeName = "StoryEventName"
                    }
                ]
            },
            new EnumValueDefinition
            {
                Name = "RESET_EVENT",
                Params =
                [
                    new ParamDefinition
                    {
                        Position = 0, ValueType = XmlValueType.NameReference,
                        ReferenceTypeName = "StoryEventName"
                    }
                ]
            },
            new EnumValueDefinition
            {
                Name = "SET_FLAG",
                Params =
                [
                    new ParamDefinition
                    {
                        Position = 0, ValueType = XmlValueType.NameReference,
                        ReferenceTypeName = "StoryFlag"
                    }
                ]
            }
        ]
    };

    public static FakeSchemaProvider Build()
    {
        return new SchemaProviderBuilder()
            .WithEnum(Rewards)
            .Build();
    }
}