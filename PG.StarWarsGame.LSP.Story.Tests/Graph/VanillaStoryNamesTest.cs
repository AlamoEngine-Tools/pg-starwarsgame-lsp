// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Lua.Analysis;
using PG.StarWarsGame.LSP.Schema.Providers;
using PG.StarWarsGame.LSP.Story.Discovery;
using PG.StarWarsGame.LSP.Story.Graph;
using PG.StarWarsGame.LSP.Story.Model;
using PG.StarWarsGame.LSP.Story.Tests.Sim;

namespace PG.StarWarsGame.LSP.Story.Tests.Graph;

/// <summary>
///     What the stories of both games name, measured (#497): how many events, flags, notifications
///     and AI triggers they hold, and how many of the names resolve within their own story - a
///     prerequisite to an event of its thread, a flag to an event that sets it, a notification to a
///     script of the story that emits it. Every story the campaign registry reaches is counted, a
///     story several campaigns share once.
/// </summary>
public sealed class VanillaStoryNamesTest(ITestOutputHelper output)
{
    public static bool CorpusPresent => VanillaReplayTest.FindRepoRoot() is not null;

    [Theory(SkipUnless = nameof(CorpusPresent),
        Skip = "Game corpus (eaw/, foc/) or schema/eaw not found next to the repo.")]
    [InlineData("eaw")]
    [InlineData("foc")]
    public void EveryStory_NamesWhatItsOwnEventsAndScriptsResolve(string game)
    {
        var root = VanillaReplayTest.FindRepoRoot()!;
        using var schema = new LocalFileSchemaProvider(Path.Combine(root, "schema", "eaw"), new FileSystem(),
            NullLogger<LocalFileSchemaProvider>.Instance);
        var resolver = new VanillaReplayTest.DiskResolver(Path.Combine(root, game, "Data", "XML"));
        var chain = new StoryChainScanner(resolver).Scan("CampaignFiles.xml");
        var scriptsDir = Path.Combine(root, game, "Data", "Scripts", "Story");
        var scripts = Directory.Exists(scriptsDir)
            ? Directory.EnumerateFiles(scriptsDir, "*.lua").ToDictionary(
                file => Path.GetFileNameWithoutExtension(file), p => p, StringComparer.OrdinalIgnoreCase)
            : new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        var pairs = chain.Campaigns.SelectMany(c => c.FactionManifests.Select(f => (Campaign: c.Name, f.Faction)))
            .Distinct().ToList();
        // One model per faction and manifest list: campaigns that share them share the story.
        var stories = pairs
            .DistinctBy(p => p.Faction.ToUpperInvariant() + "|" + string.Join("|",
                StoryCampaignAssembler.FactionManifestsOf(chain, p.Campaign, p.Faction).Select(GamePaths.Key)))
            .Select(p => new StoryCampaignAssembler(schema).Assemble(p.Campaign, p.Faction, chain, rel =>
            {
                var file = resolver.ReadFile(rel);
                return file is null ? null : (file.DocumentUri!, file.Content);
            }, name => scripts.TryGetValue(name, out var path)
                ? LuaStoryMachineExtractor.Extract(File.ReadAllText(path),
                    new Uri(path).AbsoluteUri.ToLowerInvariant())
                : null))
            .OfType<StoryCampaignModel>()
            .ToList();

        var totals = new Counts();
        foreach (var story in stories)
        {
            var names = StoryNames.Of(story.Graph, story.LuaMachines, schema);
            var events = story.Threads.SelectMany(t => names.EventsOf(t.DocumentUri)).ToList();
            var waits = events.SelectMany(names.WaitsFor).ToList();
            var counts = new Counts
            {
                Threads = story.Threads.Count,
                Events = events.Count,
                Prerequisites = waits.Count,
                PrerequisitesResolved = waits.Count(w => w.Events.Count > 0),
                Flags = names.All(StoryNameKind.Flag).Count,
                FlagsResolved = names.All(StoryNameKind.Flag).Count(f => f.Resolves),
                Notifications = names.All(StoryNameKind.Notification).Count,
                NotificationsResolved = names.All(StoryNameKind.Notification).Count(n => n.Resolves),
                AiTriggers = names.All(StoryNameKind.AiTrigger).Count,
                Objects = events.Sum(e => names.Objects(e).Count)
            };
            output.WriteLine($"{game}/{story.CampaignName}/{story.Faction}: {counts}");
            foreach (var flag in names.All(StoryNameKind.Flag).Where(f => !f.Resolves))
                output.WriteLine($"  flag read and never set: {flag.Name}");
            foreach (var notification in names.All(StoryNameKind.Notification).Where(n => !n.Resolves))
                output.WriteLine($"  notification no script of the story emits: {notification.Name}");
            totals += counts;

            // What does not resolve is exactly what the graph reports: no second opinion.
            Assert.Equal(story.Graph.Problems.Count(p => p.Kind == StoryGraphProblemKind.DanglingPrereq),
                events.Sum(e => e.Event!.PrereqGroups.SelectMany(g => g.Tokens)
                    .Count(t => names.WaitsFor(e).Single(w => string.Equals(w.Name, t.Text,
                        StringComparison.OrdinalIgnoreCase)).Events.Count == 0)));
        }

        output.WriteLine($"{game}: {pairs.Count} campaign factions, {stories.Count} stories; {totals}");
        Assert.NotEmpty(stories);
        Assert.True(totals.Events > 0);
    }

    private sealed record Counts
    {
        public int Threads { get; init; }
        public int Events { get; init; }
        public int Prerequisites { get; init; }
        public int PrerequisitesResolved { get; init; }
        public int Flags { get; init; }
        public int FlagsResolved { get; init; }
        public int Notifications { get; init; }
        public int NotificationsResolved { get; init; }
        public int AiTriggers { get; init; }
        public int Objects { get; init; }

        public static Counts operator +(Counts a, Counts b)
        {
            return new Counts
            {
                Threads = a.Threads + b.Threads,
                Events = a.Events + b.Events,
                Prerequisites = a.Prerequisites + b.Prerequisites,
                PrerequisitesResolved = a.PrerequisitesResolved + b.PrerequisitesResolved,
                Flags = a.Flags + b.Flags,
                FlagsResolved = a.FlagsResolved + b.FlagsResolved,
                Notifications = a.Notifications + b.Notifications,
                NotificationsResolved = a.NotificationsResolved + b.NotificationsResolved,
                AiTriggers = a.AiTriggers + b.AiTriggers,
                Objects = a.Objects + b.Objects
            };
        }

        public override string ToString()
        {
            return $"{Threads} plot files, {Events} events, prerequisites {PrerequisitesResolved}/{Prerequisites}, " +
                   $"flags {FlagsResolved}/{Flags}, notifications {NotificationsResolved}/{Notifications}, " +
                   $"AI triggers {AiTriggers}, object names {Objects}";
        }
    }
}
