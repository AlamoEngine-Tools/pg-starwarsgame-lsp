// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Story.Model;

namespace PG.StarWarsGame.LSP.Story.Tests.Model;

public sealed class StoryThreadParserTest
{
    private const string Uri = "file:///ws/data/xml/story_test.xml";

    private static StoryThread Parse(string xml)
    {
        return StoryThreadParser.Parse(xml, Uri);
    }

    // ── Event anatomy ────────────────────────────────────────────────────────

    [Fact]
    public void Parse_VanillaShapedEvent_MapsAllSemanticFields()
    {
        var thread = Parse("""
                           <Story>
                             <Event Name="Rebel_ActI_Mission_One_10">
                               <Event_Type>STORY_DEPLOY</Event_Type>
                               <Event_Param1>Droids_Team</Event_Param1>
                               <Event_Param2>Wayland</Event_Param2>
                               <Reward_Type>LINK_TACTICAL</Reward_Type>
                               <Reward_Param1>Kuat</Reward_Param1>
                               <Reward_Param7>Story_Plots_Rebel_ActI_M01_SPACE.xml</Reward_Param7>
                               <Prereq>Rebel_ActI_Reveal_00 Rebel_ActI_Reveal_01</Prereq>
                               <Prereq>Rebel_ActI_Alternate</Prereq>
                               <Story_Dialog>Dialog_r_m01</Story_Dialog>
                               <Story_Chapter>2</Story_Chapter>
                               <Branch>MissionOne</Branch>
                               <Perpetual>True</Perpetual>
                             </Event>
                           </Story>
                           """);

        Assert.Empty(thread.Problems);
        var e = Assert.Single(thread.Events);
        Assert.Equal("Rebel_ActI_Mission_One_10", e.Name);
        Assert.Equal("STORY_DEPLOY", e.EventType);
        Assert.Equal("LINK_TACTICAL", e.RewardType);
        Assert.Equal([(0, "Droids_Team"), (1, "Wayland")],
            e.EventParams.Select(p => (p.Position, p.RawValue)));
        Assert.Equal([(0, "Kuat"), (6, "Story_Plots_Rebel_ActI_M01_SPACE.xml")],
            e.RewardParams.Select(p => (p.Position, p.RawValue)));
        Assert.Equal("MissionOne", e.Branch);
        Assert.True(e.Perpetual);
        Assert.Equal("Dialog_r_m01", e.StoryDialog);
        Assert.Equal(2, e.StoryChapter);
    }

    [Fact]
    public void Parse_PrereqLines_AreOrGroupsOfAndTokens()
    {
        var thread = Parse("""
                           <Story>
                             <Event Name="E">
                               <Event_Type>STORY_TRIGGER</Event_Type>
                               <Prereq>A B C</Prereq>
                               <Prereq>D</Prereq>
                             </Event>
                           </Story>
                           """);

        var e = Assert.Single(thread.Events);
        Assert.Equal(2, e.PrereqGroups.Count);
        Assert.Equal(["A", "B", "C"], e.PrereqGroups[0].Tokens.Select(t => t.Text));
        Assert.Equal(["D"], e.PrereqGroups[1].Tokens.Select(t => t.Text));
    }

    // Measured: the engine reads Prereq with its list field type (code 0x1b), the same reader as
    // Affiliation, whose vanilla values are comma-separated. Vanilla Story_campaign_underworld.xml
    // writes seven prereq lines one name per line with a trailing comma.
    [Fact]
    public void Parse_PrereqTokens_SplitOnCommasAsWellAsWhitespace()
    {
        var thread = StoryThreadParser.Parse("""
                                             <Story>
                                               <Event Name="E">
                                                 <Prereq>
                                                   Lock_A,
                                                   Lock_B,
                                                   Lock_C
                                                 </Prereq>
                                                 <Prereq>D,E F</Prereq>
                                               </Event>
                                             </Story>
                                             """, "file:///ws/story.xml");

        var e = Assert.Single(thread.Events);
        Assert.Equal(["Lock_A", "Lock_B", "Lock_C"], e.PrereqGroups[0].Tokens.Select(t => t.Text));
        Assert.Equal(["D", "E", "F"], e.PrereqGroups[1].Tokens.Select(t => t.Text));
        // The token's range covers the name only, never the comma after it.
        var first = e.PrereqGroups[0].Tokens[0];
        Assert.Equal("Lock_A".Length, first.Range.EndColumn - first.Range.StartColumn);
    }

    [Fact]
    public void Parse_PrereqTokens_CarryColumnAccurateRanges()
    {
        Beta("Alpha Beta");
    }

    /// <summary>A comment is no token, and the tokens beside it keep their place.</summary>
    [Theory]
    [InlineData("Alpha <!--Gamma Beta--> Beta")]
    [InlineData("<!-- Alpha Beta -->Alpha Beta")]
    public void Parse_PrereqTokens_BesideAComment_CarryColumnAccurateRanges(string prereq)
    {
        Beta(prereq);
    }

    /// <summary>A value is where the game reads it, not at the same word in a comment before it.</summary>
    [Fact]
    public void Parse_AValueAfterAComment_HasItsOwnRange()
    {
        const string line = "<Event_Param1><!-- Kuat -->Kuat</Event_Param1>";
        var thread =
            Parse($"<Story>\n<Event Name=\"E\">\n<Event_Type>STORY_DEPLOY</Event_Type>\n{line}\n</Event>\n</Story>");

        var param = Assert.Single(Assert.Single(thread.Events).EventParams);
        Assert.Equal("Kuat", param.RawValue);
        Assert.Equal((3, line.LastIndexOf("Kuat", StringComparison.Ordinal)),
            (param.Range.StartLine, param.Range.StartColumn));
        Assert.Equal("Kuat".Length, param.Range.EndColumn - param.Range.StartColumn);
    }

    private static void Beta(string prereq)
    {
        var thread = Parse($"<Story>\n<Event Name=\"E\">\n<Prereq>{prereq}</Prereq>\n</Event>\n</Story>");

        var group = Assert.Single(Assert.Single(thread.Events).PrereqGroups);
        var beta = group.Tokens[1];
        Assert.Equal("Beta", beta.Text);
        Assert.Equal(2, beta.Range.StartLine);
        Assert.Equal(2, beta.Range.EndLine);
        // The last one: a comment before it may hold the same word.
        Assert.Equal($"<Prereq>{prereq}".Length - "Beta".Length, beta.Range.StartColumn);
        Assert.Equal($"<Prereq>{prereq}".Length, beta.Range.EndColumn);
    }

    [Fact]
    public void Parse_EventName_CarriesRange()
    {
        var thread = Parse("<Story>\n<Event Name=\"My_Event\">\n</Event>\n</Story>");

        var e = Assert.Single(thread.Events);
        Assert.Equal(1, e.NameRange.StartLine);
        Assert.Equal("<Event Name=\"".Length, e.NameRange.StartColumn);
        Assert.Equal("<Event Name=\"My_Event".Length, e.NameRange.EndColumn);
    }

    /// <summary>A chapter written <c>2.0</c> is chapter 2 to the game.</summary>
    [Fact]
    public void Parse_ChapterWrittenAsAFloat_ReadsAsTheGame()
    {
        var thread = Parse("<Story><Event Name=\"E\"><Story_Chapter>2.0</Story_Chapter></Event></Story>");

        Assert.Equal(2, Assert.Single(thread.Events).StoryChapter);
    }

    /// <summary>The range holds the name alone, so a rename keeps the spaces around it.</summary>
    [Fact]
    public void Parse_EventName_PaddedInItsQuotes_RangeHoldsTheNameAlone()
    {
        var thread = Parse("<Story>\n<Event name = ' My_Event '>\n</Event>\n</Story>");

        var e = Assert.Single(thread.Events);
        Assert.Equal(1, e.NameRange.StartLine);
        Assert.Equal("<Event name = ' ".Length, e.NameRange.StartColumn);
        Assert.Equal("<Event name = ' My_Event".Length, e.NameRange.EndColumn);
    }

    [Fact]
    public void Parse_Tags_PreserveDocumentOrderAndOriginalCasing()
    {
        var thread = Parse("""
                           <Story>
                             <Event Name="E">
                               <Reward_Type>CREDITS</Reward_Type>
                               <Event_Type>STORY_TRIGGER</Event_Type>
                             </Event>
                           </Story>
                           """);

        var e = Assert.Single(thread.Events);
        Assert.Equal(["Reward_Type", "Event_Type"], e.Tags.Select(t => t.Name));
        Assert.Equal("CREDITS", e.Tags[0].Value);
    }

    [Fact]
    public void Parse_ValuesWithSurroundingWhitespace_AreTrimmed()
    {
        var thread = Parse("<Story><Event Name=\"E\"><Event_Type> STORY_TRIGGER </Event_Type></Event></Story>");

        Assert.Equal("STORY_TRIGGER", Assert.Single(thread.Events).EventType);
    }

    [Fact]
    public void Parse_PerpetualVariants_ParseCaseInsensitively()
    {
        var thread = Parse("""
                           <Story>
                             <Event Name="A"><Perpetual>true</Perpetual></Event>
                             <Event Name="B"><Perpetual>Yes</Perpetual></Event>
                             <Event Name="C"><Perpetual>False</Perpetual></Event>
                             <Event Name="D"/>
                           </Story>
                           """);

        Assert.Equal([true, true, false, false], thread.Events.Select(e => e.Perpetual));
    }

    // ── A repeated tag, read as the game reads it ────────────────────────────

    /// <summary>The shape of a shipped tutorial event: two types, and a list param written twice.</summary>
    [Fact]
    public void Parse_AnEventWithTwoTypes_IsTheLastAndKeepsEveryParamName()
    {
        var thread = Parse("""
                           <Story>
                             <Event Name="Tutorial_M07_Mining_Facility_06">
                               <Event_Type>STORY_ELAPSED</Event_Type>
                               <Event_Param1>8</Event_Param1>
                               <Event_Type>STORY_SPEECH_DONE</Event_Type>
                               <Event_Param1>TUTORIAL_MP_ACT07_14</Event_Param1>
                             </Event>
                           </Story>
                           """);

        var e = Assert.Single(thread.Events);
        Assert.Equal("STORY_SPEECH_DONE", e.EventType);
        Assert.Equal([(0, "8"), (0, "TUTORIAL_MP_ACT07_14")], e.EventParams.Select(p => (p.Position, p.RawValue)));
        Assert.Equal("8 TUTORIAL_MP_ACT07_14", e.EventParam(0));
        Assert.Null(e.EventParam(1));
    }

    /// <summary>The shape of a shipped event that writes its first reward param twice.</summary>
    [Fact]
    public void Parse_ARewardParamWrittenTwice_IsTheLast()
    {
        var thread = Parse("""
                           <Story>
                             <Event Name="Rebel_A3_M07_Pirate_Escaped_01">
                               <Event_Type>STORY_ELAPSED</Event_Type>
                               <Reward_Param1>3</Reward_Param1>
                               <Reward_Type>VICTORY</Reward_Type>
                               <Reward_Param1>Empire</Reward_Param1>
                             </Event>
                           </Story>
                           """);

        var e = Assert.Single(thread.Events);
        Assert.Equal([(0, "Empire")], e.RewardParams.Select(p => (p.Position, p.RawValue)));
        Assert.Equal(["Event_Type", "Reward_Param1", "Reward_Type", "Reward_Param1"], e.Tags.Select(t => t.Name));
    }

    [Theory]
    [InlineData("<Event_Type></Event_Type>")]
    [InlineData("<Event_Type>TBD</Event_Type>")]
    [InlineData("<Event_Type> TBD </Event_Type>")]
    public void Parse_ATypeTheGameMapsNothingFrom_LeavesTheEarlierOne(string later)
    {
        var thread = Parse($"<Story><Event Name=\"E\"><Event_Type>STORY_FLAG</Event_Type>{later}</Event></Story>");

        Assert.Equal("STORY_FLAG", Assert.Single(thread.Events).EventType);
    }

    [Fact]
    public void Parse_AnEmptyPrereq_IsNoGroup()
    {
        var thread = Parse("<Story><Event Name=\"E\"><Prereq></Prereq><Prereq>A</Prereq><Prereq/></Event></Story>");

        var group = Assert.Single(Assert.Single(thread.Events).PrereqGroups);
        Assert.Equal(["A"], group.Tokens.Select(t => t.Text));
    }

    // ── Problems ─────────────────────────────────────────────────────────────

    [Fact]
    public void Parse_EventWithoutName_ProducesProblemAndIsSkipped()
    {
        var thread = Parse("<Story>\n<Event>\n<Event_Type>STORY_TRIGGER</Event_Type>\n</Event>\n</Story>");

        Assert.Empty(thread.Events);
        var problem = Assert.Single(thread.Problems);
        Assert.Equal(1, problem.Range.StartLine);
        Assert.Contains("Name", ResxMessageCatalog.Server("en").Format(problem.Message));
    }

    [Fact]
    public void Parse_DuplicateEventNames_AreBothKept()
    {
        // Duplicate detection is a graph-level diagnostic; the parser stays faithful to the file.
        var thread = Parse("""
                           <Story>
                             <Event Name="Twice"><Event_Type>STORY_TRIGGER</Event_Type></Event>
                             <Event Name="Twice"><Event_Type>STORY_ELAPSED</Event_Type></Event>
                           </Story>
                           """);

        Assert.Equal(2, thread.Events.Count);
    }

    [Fact]
    public void Parse_CommentsInsideEvents_AreIgnored()
    {
        var thread = Parse("""
                           <Story>
                             <!-- setup -->
                             <Event Name="E">
                               <!-- trigger -->
                               <Event_Type>STORY_TRIGGER</Event_Type>
                             </Event>
                           </Story>
                           """);

        var e = Assert.Single(thread.Events);
        Assert.Equal("STORY_TRIGGER", e.EventType);
        Assert.Equal(["Event_Type"], e.Tags.Select(t => t.Name));
    }

    [Fact]
    public void Parse_EmptyDocument_YieldsEmptyThread()
    {
        var thread = Parse("<Story/>");

        Assert.Empty(thread.Events);
        Assert.Empty(thread.Problems);
        Assert.Equal(Uri, thread.DocumentUri);
    }
}