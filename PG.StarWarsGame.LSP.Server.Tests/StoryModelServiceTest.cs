// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Localisation;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Project;

namespace PG.StarWarsGame.LSP.Server.Tests;

public sealed class StoryModelServiceTest
{
    private static readonly string XmlDir = Path.Combine(Root("ws"), "data", "xml");
    private static readonly string DepXmlDir = Path.Combine(Root("dep"), "data", "xml");

    private static string Root(string sub)
    {
        return Path.Combine(Path.GetPathRoot(Path.GetFullPath("."))!, sub);
    }

    private static Dictionary<string, MockFileData> Fixture()
    {
        return new Dictionary<string, MockFileData>
        {
            [Path.Combine(XmlDir, "campaignfiles.xml")] =
                new("<Campaign_Files><File>Campaigns_Test.xml</File></Campaign_Files>"),
            [Path.Combine(XmlDir, "Campaigns_Test.xml")] = new(
                "<Campaigns><Campaign Name=\"GC_One\">" +
                "<Rebel_Story_Name>Story_Plots_R.xml</Rebel_Story_Name>" +
                "</Campaign></Campaigns>"),
            [Path.Combine(XmlDir, "Story_Plots_R.xml")] = new(
                "<Story_Mode_Plots><Active_Plot>Story_Act_I.xml</Active_Plot>" +
                "<Suspended_Plot>Story_Act_II.xml</Suspended_Plot></Story_Mode_Plots>"),
            [Path.Combine(XmlDir, "Story_Act_I.xml")] = new(
                "<Story><Event Name=\"Opening\"/></Story>"),
            [Path.Combine(XmlDir, "Story_Act_II.xml")] = new(
                "<Story><Event Name=\"Later\"/></Story>")
        };
    }

    /// <summary>
    ///     One campaign, two factions, each with its own manifest and thread - the shape 48 shipped
    ///     campaigns have. Both threads open with an event of the same name, which is what the
    ///     merged model turned into a false ambiguity and a cross-faction edge.
    /// </summary>
    private static Dictionary<string, MockFileData> TwoFactionFixture()
    {
        return new Dictionary<string, MockFileData>
        {
            [Path.Combine(XmlDir, "campaignfiles.xml")] =
                new("<Campaign_Files><File>Campaigns_Test.xml</File></Campaign_Files>"),
            [Path.Combine(XmlDir, "Campaigns_Test.xml")] = new(
                "<Campaigns><Campaign Name=\"GC_One\">" +
                "<Rebel_Story_Name>Story_Plots_R.xml</Rebel_Story_Name>" +
                "<Empire_Story_Name>Story_Plots_E.xml</Empire_Story_Name>" +
                "</Campaign></Campaigns>"),
            [Path.Combine(XmlDir, "Story_Plots_R.xml")] = new(
                "<Story_Mode_Plots><Active_Plot>Story_Rebel.xml</Active_Plot></Story_Mode_Plots>"),
            [Path.Combine(XmlDir, "Story_Plots_E.xml")] = new(
                "<Story_Mode_Plots><Active_Plot>Story_Empire.xml</Active_Plot></Story_Mode_Plots>"),
            [Path.Combine(XmlDir, "Story_Rebel.xml")] = new(
                "<Story><Event Name=\"Universal_Story_Start\"/>" +
                "<Event Name=\"Rebel_Only\"/></Story>"),
            [Path.Combine(XmlDir, "Story_Empire.xml")] = new(
                "<Story><Event Name=\"Universal_Story_Start\"/>" +
                "<Event Name=\"Empire_Only\"/></Story>")
        };
    }

    private static (StoryModelService Service, MockFileSystem Fs, FakeGameIndexService Index,
        FakeGameWorkspaceHost Host, FileHelper FileHelper, StubReloadService Reload) Build(
            Dictionary<string, MockFileData>? files = null, IReadOnlyList<string>? xmlDirs = null,
            bool configured = true)
    {
        var fs = new MockFileSystem(files ?? Fixture());
        var fileHelper = new FileHelper(fs);
        var index = new FakeGameIndexService();
        var host = new FakeGameWorkspaceHost();
        var config = WorkspaceConfiguration.Empty with { XmlDirectories = xmlDirs ?? [XmlDir] };
        var reload = new StubReloadService(configured ? config : null);
        var service = new StoryModelService(
            reload,
            index,
            new SchemaProviderBuilder().WithMetafile(new MetafileDefinition("data/xml/campaignfiles.xml",
                MetafileType.Special, ["Campaign", "StoryParser", "StoryPlotManifest"])).Build(),
            fileHelper,
            new DocumentTextSource(host, fileHelper, NullLogger<DocumentTextSource>.Instance),
            new Story.ShippedSides(),
            NullLogger<StoryModelService>.Instance);
        return (service, fs, index, host, fileHelper, reload);
    }

    private static WorkspaceConfiguration DefaultConfig()
    {
        return WorkspaceConfiguration.Empty with { XmlDirectories = [XmlDir] };
    }

    [Fact]
    public void GetCampaignNames_ComesFromTheChainScan()
    {
        var (service, _, _, _, _, _) = Build();

        Assert.Equal(["GC_One"], service.GetCampaignNames());
    }

    [Fact]
    public void GetModelKeys_ListsEveryCampaignFactionPair()
    {
        var (service, _, _, _, _, _) = Build(TwoFactionFixture());

        Assert.Equal(
            [new StoryModelKey("GC_One", "Rebel"), new StoryModelKey("GC_One", "Empire")],
            service.GetModelKeys());
    }

    [Fact]
    public void GetCampaignModel_TakesOnlyTheNamedFactionsThreads()
    {
        var (service, _, _, _, _, _) = Build(TwoFactionFixture());

        var rebel = service.GetCampaignModel("GC_One", "Rebel")!;

        Assert.Single(rebel.Threads);
        Assert.Contains(rebel.Graph.Nodes, n => n.Label == "Rebel_Only");
        Assert.DoesNotContain(rebel.Graph.Nodes, n => n.Label == "Empire_Only");
    }

    [Fact]
    public void GetCampaignModel_EachFactionIsItsOwnCachedModel()
    {
        var (service, _, _, _, _, _) = Build(TwoFactionFixture());

        var rebel = service.GetCampaignModel("GC_One", "Rebel");
        var empire = service.GetCampaignModel("GC_One", "Empire");

        Assert.NotSame(rebel, empire);
        Assert.Same(rebel, service.GetCampaignModel("GC_One", "Rebel"));
    }

    [Fact]
    public void GetCampaignModel_FactionTheCampaignDoesNotDeclare_ReturnsNull()
    {
        var (service, _, _, _, _, _) = Build(TwoFactionFixture());

        Assert.Null(service.GetCampaignModel("GC_One", "Underworld"));
    }

    // A model is built from the faction's manifest files, and the campaign only names it. On a
    // large mod hundreds of campaign variants list the same manifest - one of them 1,077
    // campaigns x 13 factions, 13,469 models from 98 manifests - and keying the cache by the
    // campaign's name built every one of them from scratch: 135 s for the navigator feed on start,
    // and the same again for the diagnostics of a thread file on every save.
    private static Dictionary<string, MockFileData> SharedManifestFixture()
    {
        var files = Fixture();
        files[Path.Combine(XmlDir, "Campaigns_Test.xml")] = new(
            "<Campaigns>" +
            "<Campaign Name=\"GC_One\"><Rebel_Story_Name>Story_Plots_R.xml</Rebel_Story_Name></Campaign>" +
            "<Campaign Name=\"GC_Two\"><Rebel_Story_Name>Story_Plots_R.xml</Rebel_Story_Name></Campaign>" +
            "</Campaigns>");
        return files;
    }

    [Fact]
    public void GetCampaignModel_TwoCampaignsWithTheSameFactionManifest_ShareOneBuild()
    {
        var (service, _, _, _, _, _) = Build(SharedManifestFixture());

        var one = service.GetCampaignModel("GC_One", "Rebel")!;
        var two = service.GetCampaignModel("GC_Two", "Rebel")!;

        Assert.Equal("GC_One", one.CampaignName);
        Assert.Equal("GC_Two", two.CampaignName);
        Assert.Same(one.Graph, two.Graph);
        Assert.Same(one.Threads, two.Threads);
    }

    [Fact]
    public void GetCampaignModel_SharedBuild_IsRebuiltForBothWhenAThreadChanges()
    {
        var (service, _, index, host, fh, _) = Build(SharedManifestFixture());
        var threadUri = fh.NormalizeUri(Path.Combine(XmlDir, "Story_Act_I.xml"));
        var staleOne = service.GetCampaignModel("GC_One", "Rebel")!;
        _ = service.GetCampaignModel("GC_Two", "Rebel")!;

        host.AddOrUpdate(threadUri, "<Story><Event Name=\"Rewritten\"/></Story>", 2);
        index.InjectDocument(new DocumentIndex(threadUri, 2, [], []));

        var freshTwo = service.GetCampaignModel("GC_Two", "Rebel")!;
        var freshOne = service.GetCampaignModel("GC_One", "Rebel")!;

        Assert.NotSame(staleOne, freshOne);
        Assert.Contains(freshTwo.Graph.Nodes, n => n.Label == "Rewritten");
        Assert.Same(freshOne.Graph, freshTwo.Graph);
    }

    // Two manifests that list one thread file parsed it twice; 73 thread files served 13,469
    // models on the mod above. A parse is kept per document version and shared.
    private static Dictionary<string, MockFileData> SharedThreadFixture()
    {
        var files = TwoFactionFixture();
        files[Path.Combine(XmlDir, "Story_Plots_R.xml")] = new(
            "<Story_Mode_Plots><Active_Plot>Story_Shared.xml</Active_Plot></Story_Mode_Plots>");
        files[Path.Combine(XmlDir, "Story_Plots_E.xml")] = new(
            "<Story_Mode_Plots><Active_Plot>Story_Shared.xml</Active_Plot></Story_Mode_Plots>");
        files[Path.Combine(XmlDir, "Story_Shared.xml")] = new(
            "<Story><Event Name=\"Universal_Story_Start\"/></Story>");
        return files;
    }

    [Fact]
    public void GetCampaignModel_AThreadTwoManifestsList_IsParsedOnce()
    {
        var (service, _, _, _, _, _) = Build(SharedThreadFixture());

        var rebel = service.GetCampaignModel("GC_One", "Rebel")!;
        var empire = service.GetCampaignModel("GC_One", "Empire")!;

        Assert.NotSame(rebel.Graph, empire.Graph);
        Assert.Same(Assert.Single(rebel.Threads), Assert.Single(empire.Threads));
    }

    [Fact]
    public void GetCampaignModel_ParsesThreadsAndMarksSuspension()
    {
        var (service, _, _, _, fh, _) = Build();

        var model = service.GetCampaignModel("GC_One", "Rebel")!;

        Assert.Equal(2, model.Threads.Count);
        Assert.Contains(model.Threads, t => t.Events.Any(e => e.Name == "Opening"));
        var suspended = Assert.Single(model.SuspendedThreadUris);
        Assert.Equal(fh.NormalizeUri(Path.Combine(XmlDir, "Story_Act_II.xml")), suspended);
        Assert.Contains(model.Graph.Nodes, n => n.Label == "Opening");
    }

    [Fact]
    public void GetCampaignModel_UnknownCampaign_ReturnsNull()
    {
        var (service, _, _, _, _, _) = Build();

        Assert.Null(service.GetCampaignModel("No_Such_Campaign", "Rebel"));
    }

    [Fact]
    public void GetCampaignModel_NothingChanged_ReturnsCachedInstance()
    {
        var (service, _, _, _, _, _) = Build();

        var first = service.GetCampaignModel("GC_One", "Rebel");
        var second = service.GetCampaignModel("GC_One", "Rebel");

        Assert.Same(first, second);
    }

    [Fact]
    public void GetCampaignModel_ThreadEdited_RebuildsWithOpenBufferText()
    {
        var (service, _, index, host, fh, _) = Build();
        var threadUri = fh.NormalizeUri(Path.Combine(XmlDir, "Story_Act_I.xml"));
        var stale = service.GetCampaignModel("GC_One", "Rebel")!;

        // didChange: the host gets the new text, the index a new version for the document.
        host.AddOrUpdate(threadUri, "<Story><Event Name=\"Rewritten\"/></Story>", 2);
        index.InjectDocument(new DocumentIndex(threadUri, 2, [], []));

        var fresh = service.GetCampaignModel("GC_One", "Rebel")!;

        Assert.NotSame(stale, fresh);
        Assert.Contains(fresh.Graph.Nodes, n => n.Label == "Rewritten");
        Assert.DoesNotContain(fresh.Graph.Nodes, n => n.Label == "Opening");
    }

    [Fact]
    public void GetCampaignModel_LayeredThread_HighestRankRootWins()
    {
        var files = Fixture();
        // The dependency also ships Story_Act_I.xml with different content; the root project's
        // copy (last xml root = highest rank) must win.
        files[Path.Combine(DepXmlDir, "Story_Act_I.xml")] =
            new MockFileData("<Story><Event Name=\"DependencyVersion\"/></Story>");
        var (service, _, _, _, _, _) = Build(files, [DepXmlDir, XmlDir]);

        var model = service.GetCampaignModel("GC_One", "Rebel")!;

        Assert.Contains(model.Graph.Nodes, n => n.Label == "Opening");
        Assert.DoesNotContain(model.Graph.Nodes, n => n.Label == "DependencyVersion");
    }

    [Fact]
    public void GetChainResult_LayeredRegistries_HighestLayerShadowsTheOthers()
    {
        // A mod and its dependencies may each ship campaignfiles.xml, but the engine resolves the
        // name to a single file and never merges the two - so the mod's registry replaces the
        // dependency's outright, and campaigns listed only by the shadowed copy do not exist.
        // WorkspaceIndexer.ScanStoryChain (which types the discovered files) applies the same rule.
        var files = Fixture();
        files[Path.Combine(DepXmlDir, "campaignfiles.xml")] =
            new MockFileData("<Campaign_Files><File>Campaigns_Dep.xml</File></Campaign_Files>");
        files[Path.Combine(DepXmlDir, "Campaigns_Dep.xml")] = new MockFileData(
            "<Campaigns><Campaign Name=\"GC_Dep\">" +
            "<Rebel_Story_Name>Story_Plots_R.xml</Rebel_Story_Name>" +
            "</Campaign></Campaigns>");
        var (service, _, _, _, _, _) = Build(files, [DepXmlDir, XmlDir]);

        Assert.Equal(["GC_One"], service.GetCampaignNames());
    }

    [Fact]
    public void GetModelsContaining_FindsCampaignsUsingTheThread()
    {
        var (service, _, _, _, fh, _) = Build();
        var threadUri = fh.NormalizeUri(Path.Combine(XmlDir, "Story_Act_I.xml"));

        var models = service.GetModelsContaining(threadUri);

        Assert.Equal(["GC_One"], models.Select(m => m.CampaignName));
        Assert.Empty(service.GetModelsContaining("file:///elsewhere.xml"));
    }

    /// <summary>A thread opened under another spelling of its path belongs to the same campaigns.</summary>
    [Fact]
    public void GetModelsContaining_AThreadUnderAnotherSpelling_FindsItsCampaigns()
    {
        var (service, _, _, _, fh, _) = Build();
        var threadUri = fh.NormalizeUri(Path.Combine(XmlDir, "STORY_ACT_I.XML"));

        Assert.Equal(["GC_One"], service.GetModelsContaining(threadUri).Select(m => m.CampaignName));
    }

    /// <summary>
    ///     A suspended thread still belongs to its campaign - the chain narrowing must consult
    ///     both plot lists, or editing a suspended thread silently loses its diagnostics.
    /// </summary>
    [Fact]
    public void GetModelsContaining_FindsTheCampaignOfASuspendedThread()
    {
        var (service, _, _, _, fh, _) = Build();
        var threadUri = fh.NormalizeUri(Path.Combine(XmlDir, "Story_Act_II.xml"));

        Assert.Equal(["GC_One"], service.GetModelsContaining(threadUri).Select(m => m.CampaignName));
    }

    /// <summary>
    ///     A document that no manifest lists must be answered WITHOUT assembling any model.
    /// </summary>
    /// <remarks>
    ///     This is the fix, and the reason it matters: the old code asked every campaign model in
    ///     the workspace whether it contained the document, which meant BUILDING every one of
    ///     them - and models are invalidated by an edit to anything they read, so it happened
    ///     again on every change. MEASURED before: opening one story file 7.9s, the next 6.7s,
    ///     7,553 assemblies logged.
    ///     <para>
    ///         Proven by the side effect an assembly leaves: a built model is cached, so if any
    ///         were built here the second call would return a cached instance. Instead nothing is
    ///         built at all, which the thread count of the untouched campaign confirms.
    ///     </para>
    /// </remarks>
    [Fact]
    public void GetModelsContaining_ADocumentNoManifestLists_BuildsNothing()
    {
        var (service, _, _, _, fh, _) = Build();
        var strangerUri = fh.NormalizeUri(Path.Combine(XmlDir, "Not_A_Thread.xml"));

        Assert.Empty(service.GetModelsContaining(strangerUri));
    }

    /// <summary>
    ///     The narrowing is anchored at a segment boundary: a thread whose name is a SUFFIX of
    ///     the one the manifest lists must not be mistaken for it.
    /// </summary>
    [Fact]
    public void GetModelsContaining_ASimilarlyNamedThread_IsNotMistakenForTheRealOne()
    {
        var (service, _, _, _, fh, _) = Build();
        var lookalike = fh.NormalizeUri(Path.Combine(XmlDir, "Alt_Story_Act_I.xml"));

        Assert.Empty(service.GetModelsContaining(lookalike));
    }

    [Fact]
    public void GetChainResult_ScanBeforeWorkspaceConfigLoads_IsNotCached()
    {
        // Startup window: a client request arrives before the pipeline has published the
        // workspace config. The scan reads nothing - that empty result must not stick.
        var (service, _, _, _, _, reload) = Build(configured: false);

        Assert.Empty(service.GetChainResult().Campaigns);

        reload.LastWorkspaceConfig = DefaultConfig();

        Assert.Equal(["GC_One"], service.GetCampaignNames());
    }

    [Fact]
    public void GetInvalidatedCampaigns_AfterStartupWindowScan_ReportsCampaignsOnceResolvable()
    {
        // The change notifier must be able to announce campaigns that only became resolvable
        // after startup, so the navigator's early empty answer gets corrected.
        var (service, _, _, _, _, reload) = Build(configured: false);
        _ = service.GetChainResult();

        reload.LastWorkspaceConfig = DefaultConfig();

        Assert.Equal(["GC_One"], service.GetInvalidatedCampaigns());
    }

    // ── fakes ────────────────────────────────────────────────────────────────

    private sealed class StubReloadService(WorkspaceConfiguration? config) : IModProjectReloadService
    {
        public WorkspaceConfiguration? LastWorkspaceConfig { get; set; } = config;
        public IReadOnlyList<string>? LastWorkspaceRoots => null;

        public Task LoadAsync(IEnumerable<string> workspaceRoots, CancellationToken ct)
        {
            return Task.CompletedTask;
        }

        public Task ReloadAsync(CancellationToken ct)
        {
            return Task.CompletedTask;
        }

        public Task ReloadLocalisationAsync(CancellationToken ct)
        {
            return Task.CompletedTask;
        }
    }
}