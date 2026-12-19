// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Story.Discovery;

namespace PG.StarWarsGame.LSP.Story.Tests.Discovery;

public sealed class StoryChainScannerTest
{
    private const string Registry = "campaignfiles.xml";

    // ── Fixture pieces ───────────────────────────────────────────────────────

    private static string CampaignRegistry(params string[] files)
    {
        return "<Campaign_Files>" +
               string.Concat(files.Select(f => $"<File>{f}</File>")) +
               "</Campaign_Files>";
    }

    private static StoryChainScanResult Scan(FakeResolver resolver)
    {
        return new StoryChainScanner(resolver).Scan(Registry);
    }

    /// <summary>
    ///     #192: a faction-specific tag attaches its plot to the faction GameConstants names for that
    ///     side (measured in the campaign start of the 2024 build), not to the faction the tag's prefix
    ///     spells. A mod that renames its good side to Republic runs Rebel_Story_Name for Republic.
    /// </summary>
    [Fact]
    public void Scan_AttachesAFactionTagToTheSideGameConstantsNames()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                """
                <Campaigns>
                  <Campaign Name="Test">
                    <Rebel_Story_Name>Story_Plots_Rep.xml</Rebel_Story_Name>
                    <Empire_Story_Name>Story_Plots_Cis.xml</Empire_Story_Name>
                    <Story_Name>Hutts, Story_Plots_Hutt.xml</Story_Name>
                  </Campaign>
                </Campaigns>
                """)
            .Add("Story_Plots_Rep.xml", "<Story_Mode_Plots/>")
            .Add("Story_Plots_Cis.xml", "<Story_Mode_Plots/>")
            .Add("Story_Plots_Hutt.xml", "<Story_Mode_Plots/>");
        var sides = new StorySideNames("Republic", "CIS", "Underworld");

        var campaign = new StoryChainScanner(resolver, sides).Scan(Registry).Campaigns.Single();

        Assert.Equal(["Republic", "CIS", "Hutts"], campaign.FactionManifests.Select(m => m.Faction));
        Assert.Equal(["Rebel", "Empire", "Hutts"],
            Scan(resolver).Campaigns.Single().FactionManifests.Select(m => m.Faction));
    }

    [Fact]
    public void Scan_ReadsTheCampaignSeed_ForTheSimulator()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                """
                <Campaigns>
                  <Campaign Name="Test">
                    <Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>
                    <Locations>
                      Galaxy_Core_Art_Model,
                      Kuat, Hoth
                    </Locations>
                    <Home_Location> Rebel, Hoth </Home_Location>
                    <Starting_Tech_Level> Rebel, 2 </Starting_Tech_Level>
                    <Starting_Credits> Rebel,  5000 </Starting_Credits>
                    <Starting_Forces> Rebel, Hoth, X_Wing </Starting_Forces>
                    <Starting_Forces> Rebel, Hoth, X_Wing </Starting_Forces>
                    <Starting_Forces> Empire, Kuat, TIE_Fighter </Starting_Forces>
                  </Campaign>
                </Campaigns>
                """)
            .Add("Story_Plots_Rebel.xml", "<Story_Mode_Plots/>");

        var seed = Scan(resolver).Campaigns.Single().Seed;

        Assert.Equal(["Galaxy_Core_Art_Model", "Kuat", "Hoth"], seed.Planets);
        Assert.Equal(3, seed.StartingForces.Count);
        Assert.Equal(new StoryStartingForce("Empire", "Kuat", "TIE_Fighter"), seed.StartingForces[2]);
        Assert.Equal(2, seed.Tech["Rebel"]);
        Assert.Equal(5000, seed.Credits["Rebel"]);
        Assert.Equal("Hoth", seed.HomePlanets["Rebel"]);
    }

    /// <summary>A level and an amount written as floats are the whole numbers the game reads.</summary>
    [Fact]
    public void Scan_ReadsTheSeedsNumbersAsTheGame()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                """
                <Campaigns>
                  <Campaign Name="Test">
                    <Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>
                    <Starting_Tech_Level> Rebel, 2.0 </Starting_Tech_Level>
                    <Starting_Credits> Rebel, 5000.0 </Starting_Credits>
                  </Campaign>
                </Campaigns>
                """)
            .Add("Story_Plots_Rebel.xml", "<Story_Mode_Plots/>");

        var seed = Scan(resolver).Campaigns.Single().Seed;

        Assert.Equal(2, seed.Tech["Rebel"]);
        Assert.Equal(5000, seed.Credits["Rebel"]);
    }

    /// <summary>
    ///     A registry may name a campaign file in the attribute form, <c>&lt;File filename="..."/&gt;</c>:
    ///     the one metafile reader the indexer and the baseline builder use reads it here too (#308).
    /// </summary>
    [Fact]
    public void Scan_ReadsACampaignFileNamedByTheFilenameAttribute()
    {
        var resolver = new FakeResolver()
            .Add(Registry, """<Campaign_Files><File filename="Campaigns_Test.xml"/></Campaign_Files>""")
            .Add("Campaigns_Test.xml",
                """
                <Campaigns>
                  <Campaign Name="Test">
                    <Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>
                  </Campaign>
                </Campaigns>
                """)
            .Add("Story_Plots_Rebel.xml", "<Story_Mode_Plots/>");

        Assert.Equal("Test", Scan(resolver).Campaigns.Single().Name);
    }

    [Fact]
    public void Scan_ReadsThePlayerFactionAndAiControl()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                """
                <Campaigns>
                  <Campaign Name="Main_Campaign_Empire">
                    <Rebel_Story_Name>Story_Plots_Empire.xml</Rebel_Story_Name>
                    <Starting_Active_Player> Empire </Starting_Active_Player>
                    <AI_Player_Control> Empire, ScriptableHuman </AI_Player_Control>
                    <AI_Player_Control> Rebel, None </AI_Player_Control>
                    <AI_Player_Control> Pirates, None </AI_Player_Control>
                  </Campaign>
                </Campaigns>
                """)
            .Add("Story_Plots_Empire.xml", "<Story_Mode_Plots/>");

        var campaign = Scan(resolver).Campaigns.Single();

        Assert.Equal("Empire", campaign.PlayerFaction);
        Assert.Equal("ScriptableHuman", campaign.AiControl["Empire"]);
        Assert.Equal("None", campaign.AiControl["rebel"]);
        Assert.Equal("None", campaign.AiControl["Pirates"]);
    }

    [Fact]
    public void Scan_AiControl_PairsTheFlatListAndTheLastPairWins()
    {
        // Measured: Assign_AI_Control walks the whole flat (faction, type) list
        // and calls Set_AI_Control on every case-insensitive match, so the last pair wins.
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                """
                <Campaigns>
                  <Campaign Name="Mod_Campaign">
                    <Story_Name>Hutts, Story_Plots_Hutts.xml</Story_Name>
                    <Starting_Active_Player>Hutts</Starting_Active_Player>
                    <AI_Player_Control>Empire, BasicEmpire, Rebel, BasicRebel</AI_Player_Control>
                    <AI_Player_Control>EMPIRE, None</AI_Player_Control>
                  </Campaign>
                </Campaigns>
                """)
            .Add("Story_Plots_Hutts.xml", "<Story_Mode_Plots/>");

        var campaign = Scan(resolver).Campaigns.Single();

        Assert.Equal("Hutts", campaign.PlayerFaction);
        Assert.Equal("Hutts", campaign.FactionManifests.Single().Faction);
        Assert.Equal("None", campaign.AiControl["Empire"]);
        Assert.Equal("BasicRebel", campaign.AiControl["Rebel"]);
        Assert.False(campaign.AiControl.ContainsKey("Hutts"));
    }

    [Fact]
    public void Scan_NoStartingActivePlayer_LeavesThePlayerFactionUnset()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                """
                <Campaigns>
                  <Campaign Name="Test">
                    <Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>
                  </Campaign>
                </Campaigns>
                """)
            .Add("Story_Plots_Rebel.xml", "<Story_Mode_Plots/>");

        var campaign = Scan(resolver).Campaigns.Single();

        Assert.Null(campaign.PlayerFaction);
        Assert.Empty(campaign.AiControl);
    }

    // ── Happy path ───────────────────────────────────────────────────────────

    [Fact]
    public void Scan_FullChain_DiscoversManifestsThreadsAndLuaScripts()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                """
                <Campaigns>
                  <Campaign Name="Test">
                    <Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>
                    <Empire_Story_Name> Story_Plots_Empire.xml </Empire_Story_Name>
                  </Campaign>
                </Campaigns>
                """)
            .Add("Story_Plots_Rebel.xml",
                """
                <Story_Mode_Plots>
                  <Active_Plot>Story_Rebel_Act_I.xml</Active_Plot>
                  <Suspended_Plot>Story_Rebel_Act_II.xml</Suspended_Plot>
                  <Lua_Script>Story_Rebel_Act_III</Lua_Script>
                </Story_Mode_Plots>
                """)
            .Add("Story_Plots_Empire.xml",
                "<Story_Mode_Plots><Active_Plot>Story_Empire_Act_I.xml</Active_Plot></Story_Mode_Plots>")
            .Add("Story_Rebel_Act_I.xml", "<Story_Threads><Event Name=\"E1\"/></Story_Threads>")
            .Add("Story_Rebel_Act_II.xml", "<Story_Threads/>")
            .Add("Story_Empire_Act_I.xml", "<Story_Threads/>");

        var result = Scan(resolver);

        Assert.Equal(["Story_Plots_Rebel.xml", "Story_Plots_Empire.xml"], result.ManifestFiles);
        Assert.Equal(["Story_Rebel_Act_I.xml", "Story_Rebel_Act_II.xml", "Story_Empire_Act_I.xml"],
            result.ThreadFiles);
        Assert.Equal(["Story_Rebel_Act_III"], result.LuaScripts);
        Assert.Empty(result.Problems);
    }

    [Fact]
    public void Scan_TacticalReferences_RecurseIntoTacticalManifests()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_Rebel.xml",
                "<Story_Mode_Plots><Active_Plot>Story_Galactic.xml</Active_Plot></Story_Mode_Plots>")
            .Add("Story_Galactic.xml",
                """
                <Story_Threads>
                  <Event Name="Trigger_M1_Space">
                    <Event_Type>STORY_SPACE_TACTICAL</Event_Type>
                    <Event_Param1>Story_Plots_M1_Space.xml</Event_Param1>
                  </Event>
                  <Event Name="Link_M2">
                    <Event_Type>STORY_TRIGGER</Event_Type>
                    <Reward_Type>LINK_TACTICAL</Reward_Type>
                    <Reward_Param1>Kuat</Reward_Param1>
                    <Reward_Param7>Story_Plots_M2_Land.xml</Reward_Param7>
                  </Event>
                </Story_Threads>
                """)
            .Add("Story_Plots_M1_Space.xml",
                "<Story_Mode_Plots><Active_Plot>Story_M1_Space.xml</Active_Plot></Story_Mode_Plots>")
            .Add("Story_Plots_M2_Land.xml",
                "<Story_Mode_Plots><Active_Plot>Story_M2_Land.xml</Active_Plot></Story_Mode_Plots>")
            .Add("Story_M1_Space.xml", "<Story_Threads/>")
            .Add("Story_M2_Land.xml", "<Story_Threads/>");

        var result = Scan(resolver);

        Assert.Equal(
            ["Story_Plots_Rebel.xml", "Story_Plots_M1_Space.xml", "Story_Plots_M2_Land.xml"],
            result.ManifestFiles);
        Assert.Equal(["Story_Galactic.xml", "Story_M1_Space.xml", "Story_M2_Land.xml"],
            result.ThreadFiles);
        Assert.Empty(result.Problems);
    }

    [Fact]
    public void Scan_CyclicTacticalReferences_TerminateWithoutDuplicates()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_A.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_A.xml",
                "<Story_Mode_Plots><Active_Plot>Story_A.xml</Active_Plot></Story_Mode_Plots>")
            .Add("Story_A.xml",
                "<Story_Threads><Event Name=\"E\">" +
                "<Event_Type>STORY_LAND_TACTICAL</Event_Type>" +
                "<Event_Param1>Story_Plots_A.xml</Event_Param1>" +
                "</Event></Story_Threads>");

        var result = Scan(resolver);

        Assert.Equal(["Story_Plots_A.xml"], result.ManifestFiles);
        Assert.Equal(["Story_A.xml"], result.ThreadFiles);
        Assert.Empty(result.Problems);
    }

    [Fact]
    public void Scan_SameManifestReferencedWithDifferentCasing_IsDeduplicated()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"A\">" +
                "<Rebel_Story_Name>Story_Plots_Shared.xml</Rebel_Story_Name>" +
                "</Campaign><Campaign Name=\"B\">" +
                "<Rebel_Story_Name>STORY_PLOTS_SHARED.XML</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_Shared.xml", "<Story_Mode_Plots/>");

        var result = Scan(resolver);

        Assert.Equal(["Story_Plots_Shared.xml"], result.ManifestFiles);
        Assert.Empty(result.Problems);
    }

    // ── Fallbacks and problems ───────────────────────────────────────────────

    [Fact]
    public void Scan_MissingCampaignRegistry_ReturnsEmpty()
    {
        var result = Scan(new FakeResolver());

        Assert.Equal(StoryChainScanResult.Empty, result);
    }

    [Fact]
    public void Scan_ManifestMissingButKnownToBaseline_IsRegisteredWithoutProblem()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_Vanilla.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .BaselineKnown("Story_Plots_Vanilla.xml");

        var result = Scan(resolver);

        Assert.Equal(["Story_Plots_Vanilla.xml"], result.ManifestFiles);
        Assert.Empty(result.Problems);
    }

    [Fact]
    public void Scan_UnresolvableStoryName_ProducesErrorAtValuePosition()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns>\n" +
                "  <Campaign Name=\"T\">\n" +
                "    <Rebel_Story_Name>Story_Plots_Gone.xml</Rebel_Story_Name>\n" +
                "  </Campaign>\n" +
                "</Campaigns>");

        var result = Scan(resolver);

        var problem = Assert.Single(result.Problems);
        Assert.Equal(StoryChainProblemKind.UnresolvedStoryName, problem.Kind);
        Assert.Equal("Campaigns_Test.xml", problem.SourceFile);
        Assert.Equal("file:///xml/campaigns_test.xml", problem.DocumentUri);
        Assert.Equal("Story_Plots_Gone.xml", problem.Reference);
        Assert.Equal(DiagnosticLevel.Error, problem.Severity);
        Assert.Equal(2, problem.Line);
        Assert.Equal("    <Rebel_Story_Name>".Length, problem.Column);
        Assert.Equal(2, problem.EndLine);
        Assert.Equal(problem.Column + "Story_Plots_Gone.xml".Length, problem.EndColumn);
        Assert.Empty(result.ManifestFiles);
    }

    [Fact]
    public void Scan_UnresolvableReferenceInBaselineKnownSource_IsWarning()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Vanilla.xml"))
            .Add("Campaigns_Vanilla.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_Legacy.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .BaselineKnown("Campaigns_Vanilla.xml");

        var result = Scan(resolver);

        var problem = Assert.Single(result.Problems);
        Assert.Equal(DiagnosticLevel.Warning, problem.Severity);
    }

    [Fact]
    public void Scan_UnresolvablePlotEntry_ProducesProblemInManifest()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_Rebel.xml",
                "<Story_Mode_Plots>\n" +
                "  <Active_Plot>Story_Missing.xml</Active_Plot>\n" +
                "</Story_Mode_Plots>");

        var result = Scan(resolver);

        var problem = Assert.Single(result.Problems);
        Assert.Equal(StoryChainProblemKind.UnresolvedPlotEntry, problem.Kind);
        Assert.Equal("Story_Plots_Rebel.xml", problem.SourceFile);
        Assert.Equal("Story_Missing.xml", problem.Reference);
        Assert.Equal(1, problem.Line);
        Assert.Equal("  <Active_Plot>".Length, problem.Column);
        Assert.Empty(result.ThreadFiles);
    }

    // The engine opens the listed path and nothing else - it never searches a folder for the
    // name (measured: the plot loader joins the XML folder and the entry, and every stage of the
    // file open, mod paths, disk and archive, keys on the whole path). A file of that name filed
    // one folder down is the usual cause, so the problem names where it is.
    [Fact]
    public void Scan_UnresolvablePlotEntry_NamesAFileOfThatNameFiledElsewhere()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_Rebel.xml",
                "<Story_Mode_Plots>\n" +
                "  <Active_Plot>StoryEvents\\Story_Elsewhere.xml</Active_Plot>\n" +
                "</Story_Mode_Plots>")
            .Add("StoryEvents/Era_One/Story_Elsewhere.xml", "<Story_Episode/>");

        var result = Scan(resolver);

        var problem = Assert.Single(result.Problems);
        Assert.Equal(StoryChainProblemKind.UnresolvedPlotEntry, problem.Kind);
        Assert.Equal("StoryChain_StoryFileMissingFiledElsewhere", problem.Message.Key);
        Assert.Equal(["StoryEvents\\Story_Elsewhere.xml", "StoryEvents\\Era_One\\Story_Elsewhere.xml"],
            problem.Message.Args);
        Assert.Empty(result.ThreadFiles);
    }

    [Fact]
    public void Scan_UnresolvablePlotEntry_WithNoFileOfThatName_SaysOnlyThatItIsMissing()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_Rebel.xml",
                "<Story_Mode_Plots>\n" +
                "  <Active_Plot>Story_Missing.xml</Active_Plot>\n" +
                "</Story_Mode_Plots>");

        var problem = Assert.Single(Scan(resolver).Problems);

        Assert.Equal("StoryChain_StoryFileMissing", problem.Message.Key);
        Assert.Equal(["Story_Missing.xml"], problem.Message.Args);
    }

    // The same hint on a tactical manifest reference (Reward_Param7), which is where the mission
    // plots of a large mod are listed.
    // A missing file is a problem at EVERY place that names it. The first reference used to claim
    // the path for the scan, so the second file naming the same missing plot showed nothing - the
    // author fixed one of two campaigns and the other stayed broken in silence.
    [Fact]
    public void Scan_SameMissingFileNamedTwice_IsReportedAtBothOrigins()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>" +
                "<Empire_Story_Name>Story_Plots_Empire.xml</Empire_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_Rebel.xml",
                "<Story_Mode_Plots><Active_Plot>Story_Rebel.xml</Active_Plot></Story_Mode_Plots>")
            .Add("Story_Plots_Empire.xml",
                "<Story_Mode_Plots><Active_Plot>Story_Empire.xml</Active_Plot></Story_Mode_Plots>")
            .Add("Story_Rebel.xml",
                "<Story_Episode><Event Name=\"E\">" +
                "<Reward_Type>LINK_TACTICAL</Reward_Type>" +
                "<Reward_Param7>StoryEvents\\MissionPlot_Gone.xml</Reward_Param7>" +
                "</Event></Story_Episode>")
            .Add("Story_Empire.xml",
                "<Story_Episode><Event Name=\"E\">" +
                "<Reward_Type>LINK_TACTICAL</Reward_Type>" +
                "<Reward_Param7>StoryEvents\\MissionPlot_Gone.xml</Reward_Param7>" +
                "</Event></Story_Episode>");

        var problems = Scan(resolver).Problems;

        Assert.Equal(2, problems.Count);
        Assert.Equal(["Story_Empire.xml", "Story_Rebel.xml"],
            problems.Select(p => p.SourceFile).Order(StringComparer.Ordinal).ToList());
        Assert.All(problems, p => Assert.Equal(StoryChainProblemKind.UnresolvedTacticalReference, p.Kind));
    }

    [Fact]
    public void Scan_UnresolvableTacticalReference_NamesAFileOfThatNameFiledElsewhere()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_Rebel.xml",
                "<Story_Mode_Plots><Active_Plot>Story_Rebel.xml</Active_Plot></Story_Mode_Plots>")
            .Add("Story_Rebel.xml",
                "<Story_Episode><Event Name=\"E\">" +
                "<Reward_Type>LINK_TACTICAL</Reward_Type>" +
                "<Reward_Param7>StoryEvents\\MissionPlot_Gone.xml</Reward_Param7>" +
                "</Event></Story_Episode>")
            .Add("StoryEvents/Era_One/MissionPlot_Gone.xml", "<Story_Mode_Plots/>")
            .Add("StoryEvents/Era_Two/MissionPlot_Gone.xml", "<Story_Mode_Plots/>");

        var problem = Assert.Single(Scan(resolver).Problems);

        Assert.Equal(StoryChainProblemKind.UnresolvedTacticalReference, problem.Kind);
        Assert.Equal("StoryChain_PlotFileMissingFiledElsewhere", problem.Message.Key);
        Assert.Equal([
                "StoryEvents\\MissionPlot_Gone.xml",
                "StoryEvents\\Era_One\\MissionPlot_Gone.xml, StoryEvents\\Era_Two\\MissionPlot_Gone.xml"
            ],
            problem.Message.Args);
    }

    [Fact]
    public void Scan_UnresolvableTacticalReference_ProducesProblemInThread()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_Rebel.xml",
                "<Story_Mode_Plots><Active_Plot>Story_Galactic.xml</Active_Plot></Story_Mode_Plots>")
            .Add("Story_Galactic.xml",
                "<Story_Threads><Event Name=\"E\">" +
                "<Event_Type>STORY_SPACE_TACTICAL</Event_Type>" +
                "<Event_Param1>Story_Plots_Gone.xml</Event_Param1>" +
                "</Event></Story_Threads>");

        var result = Scan(resolver);

        var problem = Assert.Single(result.Problems);
        Assert.Equal(StoryChainProblemKind.UnresolvedTacticalReference, problem.Kind);
        Assert.Equal("Story_Galactic.xml", problem.SourceFile);
        Assert.Equal("Story_Plots_Gone.xml", problem.Reference);
    }

    [Fact]
    public void Scan_ManifestWithoutStoryModePlotsRoot_ReportsMalformedAtReferencingEntry()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_Broken.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_Broken.xml", "<Wrong_Root/>");

        var result = Scan(resolver);

        var problem = Assert.Single(result.Problems);
        Assert.Equal(StoryChainProblemKind.MalformedManifest, problem.Kind);
        Assert.Equal("Campaigns_Test.xml", problem.SourceFile);
        Assert.Equal("Story_Plots_Broken.xml", problem.Reference);
        // The file is still typed as a manifest so the user gets tag-level validation inside it.
        Assert.Equal(["Story_Plots_Broken.xml"], result.ManifestFiles);
    }

    [Fact]
    public void Scan_TacticalEventWithoutParam_IsIgnored()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_Rebel.xml",
                "<Story_Mode_Plots><Active_Plot>Story_Galactic.xml</Active_Plot></Story_Mode_Plots>")
            .Add("Story_Galactic.xml",
                "<Story_Threads><Event Name=\"E\">" +
                "<Event_Type>STORY_SPACE_TACTICAL</Event_Type>" +
                "<Event_Param2>MonCalimari</Event_Param2>" +
                "</Event><Event Name=\"F\">" +
                "<Reward_Type>LINK_TACTICAL</Reward_Type>" +
                "<Reward_Param7></Reward_Param7>" +
                "</Event></Story_Threads>");

        var result = Scan(resolver);

        Assert.Equal(["Story_Plots_Rebel.xml"], result.ManifestFiles);
        Assert.Equal(["Story_Galactic.xml"], result.ThreadFiles);
        Assert.Empty(result.Problems);
    }

    [Fact]
    public void Scan_MissingCampaignFile_IsSkippedSilently()
    {
        // Campaign files themselves are the fileRegistry definition's concern; the chain scan
        // only reports problems for the story-specific links.
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Gone.xml", "Campaigns_Here.xml"))
            .Add("Campaigns_Here.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_Rebel.xml", "<Story_Mode_Plots/>");

        var result = Scan(resolver);

        Assert.Equal(["Story_Plots_Rebel.xml"], result.ManifestFiles);
        Assert.Empty(result.Problems);
    }

    // ── Structured campaign associations (feed the per-campaign story models) ─

    [Fact]
    public void Scan_RecordsCampaignFactionManifestAssociations()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"GC_One\">" +
                "<Rebel_Story_Name>Story_Plots_R.xml</Rebel_Story_Name>" +
                "<Empire_Story_Name>Story_Plots_E.xml</Empire_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_R.xml", "<Story_Mode_Plots/>")
            .Add("Story_Plots_E.xml", "<Story_Mode_Plots/>");

        var result = Scan(resolver);

        var campaign = Assert.Single(result.Campaigns);
        Assert.Equal("GC_One", campaign.Name);
        Assert.Equal([("Rebel", "Story_Plots_R.xml"), ("Empire", "Story_Plots_E.xml")],
            campaign.FactionManifests.Select(f => (f.Faction, f.ManifestFile)));
    }

    [Fact]
    public void Scan_GenericStoryNameTag_DiscoversCampaignAndFactionManifest()
    {
        // EaWX Rev (and any mod using the engine's generic story tag) writes the plot as
        // <Story_Name>Faction, PlotFile</Story_Name> rather than <Rebel_Story_Name>PlotFile</...>.
        // The engine reads it via Get_Faction_Story_Name; the faction lives in the value, not the
        // tag name. A trailing comma (as the real data ships) must not spawn an empty token.
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Progressive.xml"))
            .Add("Campaigns_Progressive.xml",
                "<Campaigns><Campaign Name=\"Known_Galaxy_Medium_Republic\">" +
                "<Story_Name>Independent_Forces, Conquests\\Loader\\Story_Plots_Loader.xml,</Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Conquests/Loader/Story_Plots_Loader.xml", "<Story_Mode_Plots/>");

        var result = Scan(resolver);

        var campaign = Assert.Single(result.Campaigns);
        Assert.Equal("Known_Galaxy_Medium_Republic", campaign.Name);
        Assert.Equal([("Independent_Forces", "Conquests/Loader/Story_Plots_Loader.xml")],
            campaign.FactionManifests.Select(f => (f.Faction, f.ManifestFile)));
        Assert.Equal(["Conquests/Loader/Story_Plots_Loader.xml"], result.ManifestFiles);
        Assert.Empty(result.Problems);
    }

    [Fact]
    public void Scan_GenericStoryNameTag_MultiPairTupleList_DiscoversEveryFactionManifest()
    {
        // Story_Name is additive: the engine merges every occurrence - and every pair within a
        // single occurrence - into one (faction, plot) list. A flat tuple list in one tag must
        // yield all its pairs, not just the first.
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"GC\">" +
                "<Story_Name>Rebel, Story_Plots_R.xml, Empire, Story_Plots_E.xml,</Story_Name>" +
                "<Story_Name>Underworld, Story_Plots_U.xml</Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_R.xml", "<Story_Mode_Plots/>")
            .Add("Story_Plots_E.xml", "<Story_Mode_Plots/>")
            .Add("Story_Plots_U.xml", "<Story_Mode_Plots/>");

        var result = Scan(resolver);

        var campaign = Assert.Single(result.Campaigns);
        Assert.Equal(
            [
                ("Rebel", "Story_Plots_R.xml"), ("Empire", "Story_Plots_E.xml"),
                ("Underworld", "Story_Plots_U.xml")
            ],
            campaign.FactionManifests.Select(f => (f.Faction, f.ManifestFile)));
        Assert.Equal(["Story_Plots_R.xml", "Story_Plots_E.xml", "Story_Plots_U.xml"],
            result.ManifestFiles);
        Assert.Empty(result.Problems);
    }

    [Fact]
    public void Scan_RecordsManifestContents_ThreadsAndLuaScripts()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_R.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_R.xml",
                "<Story_Mode_Plots><Active_Plot>Story_Act_I.xml</Active_Plot>" +
                "<Suspended_Plot>Story_Act_II.xml</Suspended_Plot>" +
                "<Lua_Script>Story_Act_III</Lua_Script></Story_Mode_Plots>")
            .Add("Story_Act_I.xml", "<Story_Threads/>")
            .Add("Story_Act_II.xml", "<Story_Threads/>");

        var result = Scan(resolver);

        var manifest = Assert.Single(result.Manifests);
        Assert.Equal("Story_Plots_R.xml", manifest.ManifestFile);
        Assert.Equal(["Story_Act_I.xml"], manifest.ActiveThreads);
        Assert.Equal(["Story_Act_II.xml"], manifest.SuspendedThreads);
        Assert.Equal(["Story_Act_III"], manifest.LuaScripts);
    }

    [Fact]
    public void Scan_RecordsTacticalManifestReferencesPerThread()
    {
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("Campaigns_Test.xml"))
            .Add("Campaigns_Test.xml",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_R.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_R.xml",
                "<Story_Mode_Plots><Active_Plot>Story_Galactic.xml</Active_Plot></Story_Mode_Plots>")
            .Add("Story_Galactic.xml",
                "<Story_Threads><Event Name=\"E\">" +
                "<Event_Type>STORY_SPACE_TACTICAL</Event_Type>" +
                "<Event_Param1>Story_Plots_M1.xml</Event_Param1>" +
                "</Event></Story_Threads>")
            .Add("Story_Plots_M1.xml", "<Story_Mode_Plots/>");

        var result = Scan(resolver);

        Assert.Equal([("Story_Galactic.xml", "Story_Plots_M1.xml")],
            result.TacticalReferences.Select(t => (t.ThreadFile, t.ManifestFile)));
    }

    [Fact]
    public void Scan_RegistryEntriesWithGamePathPrefix_AreNormalizedToXmlRelative()
    {
        // Vanilla campaignfiles.xml lists entries as "DATA\XML\CAMPAIGNS_UNDERWORLD_GC.XML".
        var resolver = new FakeResolver()
            .Add(Registry, CampaignRegistry("DATA\\XML\\CAMPAIGNS_TEST.XML"))
            .Add("CAMPAIGNS_TEST.XML",
                "<Campaigns><Campaign Name=\"T\">" +
                "<Rebel_Story_Name>Story_Plots_Rebel.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>")
            .Add("Story_Plots_Rebel.xml", "<Story_Mode_Plots/>");

        var result = Scan(resolver);

        Assert.Equal(["Story_Plots_Rebel.xml"], result.ManifestFiles);
    }

    private sealed class FakeResolver : IStoryChainFileResolver
    {
        private readonly HashSet<string> _baselineKnown = new(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, string> _files = new(StringComparer.OrdinalIgnoreCase);

        public StoryChainFile? ReadFile(string xmlRelativePath)
        {
            return _files.TryGetValue(xmlRelativePath, out var content)
                ? new StoryChainFile(content, "file:///xml/" + xmlRelativePath.ToLowerInvariant())
                : null;
        }

        public bool IsKnownToBaseline(string xmlRelativePath)
        {
            return _baselineKnown.Contains(xmlRelativePath);
        }

        public IReadOnlyList<string> FindByFileName(string fileName)
        {
            return _files.Keys
                .Where(k => string.Equals(k.Split('/')[^1], fileName, StringComparison.OrdinalIgnoreCase))
                .Order(StringComparer.OrdinalIgnoreCase)
                .ToList();
        }

        public FakeResolver Add(string relPath, string content)
        {
            _files[relPath] = content;
            return this;
        }

        public FakeResolver BaselineKnown(string relPath)
        {
            _baselineKnown.Add(relPath);
            return this;
        }
    }
}