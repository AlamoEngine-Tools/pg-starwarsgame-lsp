// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Newtonsoft.Json.Linq;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Editing;
using PG.StarWarsGame.LSP.Server.Project;
using PG.StarWarsGame.LSP.Server.Story;
using PG.StarWarsGame.LSP.Story.Discovery;
using PG.StarWarsGame.LSP.Story.Graph;
using PG.StarWarsGame.LSP.Story.Model;
using PG.StarWarsGame.LSP.Xml;
using Range = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Server.Tests.Story;

/// <summary>The shipped sides, for handlers whose test campaigns name no other (#192).</summary>
internal sealed class ShippedSides : IStorySideNamesSource
{
    public StorySideNames Current => StorySideNames.Shipped;
}

/// <summary>The shipped side names, counting how often they are read.</summary>
internal sealed class CountingSides : IStorySideNamesSource
{
    public int Reads { get; private set; }

    public StorySideNames Current
    {
        get
        {
            Reads++;
            return StorySideNames.Shipped;
        }
    }
}

/// <summary>
///     Shared test doubles and sample story data for the story command executor and its batch/
///     validate handlers. The dependencies are wired against one <see cref="MockFileSystem" /> so the
///     document text source reads the same files the handlers resolve.
/// </summary>
internal static class StoryCommandTestFixtures
{
    public const string ThreadText =
        "<Story>\n" +
        "\t<Event Name=\"Start\">\n" +
        "\t\t<Event_Type>STORY_ELAPSED</Event_Type>\n" +
        "\t</Event>\n" +
        "\t<Event Name=\"Next\">\n" +
        "\t\t<Event_Type>STORY_TRIGGER</Event_Type>\n" +
        "\t\t<Prereq>Start</Prereq>\n" +
        "\t</Event>\n" +
        "</Story>\n";

    public const string ManifestText =
        "<Story_Mode_Plots>\n" +
        "\t<Active_Plot>story_main.xml</Active_Plot>\n" +
        "</Story_Mode_Plots>\n";

    public const string CampaignSetText =
        "<Campaigns>\n" +
        "\t<Campaign Name=\"GC\">\n" +
        "\t\t<Rebel_Story_Name>story_plots_r.xml</Rebel_Story_Name>\n" +
        "\t</Campaign>\n" +
        "</Campaigns>\n";

    public static readonly string XmlDir = Path.Combine(Rooted("ws"), "data", "xml");
    public static readonly string DepXmlDir = Path.Combine(Rooted("dep"), "data", "xml");

    public static readonly string ThreadUri;
    public static readonly string DepThreadUri;
    public static readonly string ManifestUri;

    static StoryCommandTestFixtures()
    {
        var fh = new FileHelper(new MockFileSystem());
        ThreadUri = fh.NormalizeUri(Path.Combine(XmlDir, "story_main.xml"));
        DepThreadUri = fh.NormalizeUri(Path.Combine(DepXmlDir, "story_dep.xml"));
        ManifestUri = fh.NormalizeUri(Path.Combine(XmlDir, "story_plots_r.xml"));
    }

    private static string Rooted(string sub)
    {
        return Path.Combine(Path.GetPathRoot(Path.GetFullPath("."))!, sub);
    }

    /// <param name="threadText">The project's own thread file; <see cref="ThreadText" /> when not given.</param>
    public static MockFileSystem NewFileSystem(string? threadText = null)
    {
        return new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [Path.Combine(XmlDir, "story_main.xml")] = new(threadText ?? ThreadText),
            [Path.Combine(DepXmlDir, "story_dep.xml")] = new(ThreadText),
            [Path.Combine(XmlDir, "story_plots_r.xml")] = new(ManifestText),
            [Path.Combine(XmlDir, "campaigns_test.xml")] = new(CampaignSetText)
        });
    }

    public static FileHelper FileHelperFor(MockFileSystem fs)
    {
        return new FileHelper(fs);
    }

    public static DocumentTextSource TextSource(FileHelper fileHelper)
    {
        return new DocumentTextSource(new FakeGameWorkspaceHost(), fileHelper, NullLogger<DocumentTextSource>.Instance);
    }

    public static StubReloadService Reload()
    {
        return new StubReloadService(WorkspaceConfiguration.Empty with
        {
            XmlDirectories = [DepXmlDir, XmlDir]
        });
    }

    public static GameIndex DefaultIndex()
    {
        var documents = ImmutableDictionary<string, DocumentIndex>.Empty
            .Add(ThreadUri, new DocumentIndex(ThreadUri, 1, [], [], LayerRank: 1, LayerName: "Mod"))
            .Add(DepThreadUri, new DocumentIndex(DepThreadUri, 1, [], [], LayerRank: 0, LayerName: "Core Dependency"));
        return GameIndex.Empty with { Documents = documents };
    }

    public static StoryCommandDto Cmd(string kind, string? threadUri = null, string? eventName = null,
        string? newName = null, string? value = null, bool? flag = null, int? groupIndex = null,
        string? token = null, string? file = null, string? faction = null,
        IReadOnlyList<string>? tokens = null, string? eventType = null)
    {
        return new StoryCommandDto(kind, threadUri ?? ThreadUri, eventName, newName,
            eventType, Value: value, Flag: flag, GroupIndex: groupIndex, Token: token,
            Tokens: tokens, File: file, TargetFaction: faction);
    }

    // ── the story graph's batches ────────────────────────────────────────────

    /// <summary>The campaign and faction every batch here is about.</summary>
    public static readonly EditBatchSubject Subject = new("GC", "Rebel");

    /// <summary>The commands as a batch carries them.</summary>
    public static JArray Staged(params StoryCommandDto[] commands)
    {
        return JArray.FromObject(commands);
    }

    /// <summary>The story graph's composer over the sample campaign.</summary>
    /// <param name="index">The game index; the sample one when not given.</param>
    /// <param name="threadText">The project's own thread file; <see cref="ThreadText" /> when not given.</param>
    /// <param name="collector">What finds problems in a thread's text; nothing does when not given.</param>
    /// <param name="sides">The sides GameConstants names; the shipped ones when not given.</param>
    /// <param name="logger">What the composer logs to; nothing when not given.</param>
    public static StoryEditBatchComposer Composer(
        GameIndex? index = null, string? threadText = null,
        IXmlDiagnosticsCollector? collector = null, IStorySideNamesSource? sides = null,
        ILogger<StoryEditBatchComposer>? logger = null)
    {
        var fileHelper = FileHelperFor(NewFileSystem(threadText));
        var modelService = new StubModelService(threadText: threadText);
        var indexService = new FakeGameIndexService(index ?? DefaultIndex());
        return new StoryEditBatchComposer(
            modelService,
            indexService,
            TextSource(fileHelper),
            fileHelper,
            Reload(),
            Executor(modelService, indexService, fileHelper, Reload(), sides),
            collector ?? new MarkerCollector("<a marker no thread holds>"),
            logger ?? NullLogger<StoryEditBatchComposer>.Instance,
            TestCatalogues.English);
    }

    /// <summary>
    ///     The story command executor over the given services and the empty schema, with the sides
    ///     GameConstants names when given and the shipped ones otherwise. It logs to
    ///     <paramref name="logger" /> when one is given.
    /// </summary>
    public static StoryCommandExecutor Executor(IStoryModelService modelService, IGameIndexService indexService,
        FileHelper fileHelper, IModProjectReloadService reload, IStorySideNamesSource? sides = null,
        ILogger<StoryCommandExecutor>? logger = null)
    {
        return new StoryCommandExecutor(modelService, indexService, TextSource(fileHelper),
            new SchemaProviderBuilder().Build(), fileHelper, reload,
            logger ?? NullLogger<StoryCommandExecutor>.Instance,
            TestCatalogues.English, sides ?? new ShippedSides());
    }

    // ── test doubles ─────────────────────────────────────────────────────────

    /// <summary>Emits one diagnostic at each occurrence of <c>Marker</c> in the text, under <c>code</c> where given.</summary>
    public sealed class MarkerCollector(
        string marker,
        DiagnosticSeverity severity = DiagnosticSeverity.Error,
        string? code = null)
        : IXmlDiagnosticsCollector
    {
        public IReadOnlyList<Diagnostic> Collect(string uri, string text, GameIndex index)
        {
            var results = new List<Diagnostic>();
            var lines = text.Split('\n');
            for (var line = 0; line < lines.Length; line++)
            {
                var col = lines[line].IndexOf(marker, StringComparison.Ordinal);
                if (col < 0) continue;
                results.Add(new Diagnostic
                {
                    Severity = severity,
                    Code = code,
                    Message = $"marker '{marker}'",
                    Range = new Range(
                        line, col, line, col + marker.Length)
                });
            }

            return results;
        }
    }

    public sealed class StubModelService(bool duplicateThreads = false, string? threadText = null)
        : IStoryModelService
    {
        private readonly StoryCampaignModel _model = BuildModel(duplicateThreads, threadText ?? ThreadText);

        public IReadOnlyList<string> GetCampaignNames()
        {
            return ["GC"];
        }

        public IReadOnlyList<StoryModelKey> GetModelKeys()
        {
            return GetCampaignNames()
                .Select(c => new StoryModelKey(c, "Rebel")).ToList();
        }

        public StoryCampaignModel? GetCampaignModel(string campaignName, string faction)
        {
            return campaignName == "GC" ? _model : null;
        }

        public IReadOnlyList<StoryCampaignModel> GetModelsContaining(string canonicalUri)
        {
            return [];
        }

        public StoryChainScanResult GetChainResult()
        {
            return StoryChainScanResult.Empty with
            {
                Campaigns =
                [
                    new StoryCampaignChain("GC", [new StoryFactionManifest("Rebel", "story_plots_r.xml")])
                    {
                        SourceFile = "campaigns_test.xml"
                    }
                ],
                // Enough for StoryCampaignAssembler to resolve GC -> story_plots_r.xml -> story_main.xml.
                Manifests = [new StoryManifestContents("story_plots_r.xml", ["story_main.xml"], [], [])]
            };
        }

        public IReadOnlyList<string> GetInvalidatedCampaigns()
        {
            return [];
        }

        private static StoryCampaignModel BuildModel(bool duplicateThreads, string threadText)
        {
            var thread = StoryThreadParser.Parse(threadText, ThreadUri);
            IReadOnlyList<StoryThread> threads = duplicateThreads ? [thread, thread] : [thread];
            return new StoryCampaignModel("GC", "Rebel", threads,
                new HashSet<string>(StringComparer.Ordinal),
                new StoryGraphBuilder(new SchemaProviderBuilder().Build()).Build([thread]));
        }
    }

    public sealed class StubReloadService(WorkspaceConfiguration config) : IModProjectReloadService
    {
        public WorkspaceConfiguration LastWorkspaceConfig => config;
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
