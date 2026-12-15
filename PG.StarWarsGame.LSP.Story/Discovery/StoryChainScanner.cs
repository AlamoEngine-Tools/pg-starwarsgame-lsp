// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using HtmlAgilityPack;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Xml;

namespace PG.StarWarsGame.LSP.Story.Discovery;

/// <summary>
///     Walks the campaign story chain: campaign registry (campaignfiles.xml) → campaign documents
///     (<c>*_Story_Name</c> tags, or the generic <c>Story_Name</c> tag whose value is
///     <c>Faction, PlotFile</c>) → plot manifests (<c>Active_Plot</c>/<c>Suspended_Plot</c>/
///     <c>Lua_Script</c>) → story thread files, recursing into tactical plot manifests referenced
///     from thread events (STORY_LAND_TACTICAL / STORY_SPACE_TACTICAL event param 1, LINK_TACTICAL
///     reward param 7). Missing files that the shipped baseline knows are accepted silently
///     (registration only); anything else produces a <see cref="StoryChainProblem" /> anchored to
///     the referencing value - no silent guessing.
/// </summary>
public sealed class StoryChainScanner
{
    private static readonly HashSet<string> TacticalEventTypes = new(StringComparer.OrdinalIgnoreCase)
        { "STORY_LAND_TACTICAL", "STORY_SPACE_TACTICAL" };

    private readonly IStoryChainFileResolver _resolver;
    private readonly StorySideNames _sides;

    /// <param name="resolver">Reads the chain's files.</param>
    /// <param name="sides">
    ///     The factions GameConstants names as the sides, which the dedicated story tags attach their
    ///     plots to (#192); the shipped sides when none are given, as in the indexing-time scan that
    ///     only types files.
    /// </param>
    public StoryChainScanner(IStoryChainFileResolver resolver, StorySideNames? sides = null)
    {
        _resolver = resolver;
        _sides = sides ?? StorySideNames.Shipped;
    }

    /// <summary>
    ///     Runs the full chain scan starting from the best copy of the campaign registry metafile
    ///     (xml-directory-relative, e.g. <c>"campaignfiles.xml"</c>).
    /// </summary>
    public StoryChainScanResult Scan(string campaignRegistryRelativePath)
    {
        var registry = _resolver.ReadFile(ToXmlRelativePath(campaignRegistryRelativePath));
        return registry is null ? StoryChainScanResult.Empty : Scan(registry);
    }

    /// <summary>
    ///     Runs the chain scan over the campaign registry that wins layer resolution. A mod and its
    ///     dependencies may each ship one, but the engine resolves the name to a single file - the
    ///     highest layer's copy shadows the rest, it does not extend them - so exactly one copy is
    ///     ever read. The campaigns it names may still live in any layer; that is the resolver's job.
    /// </summary>
    public StoryChainScanResult Scan(StoryChainFile registry)
    {
        var state = new ScanState(_resolver);

        var campaignFiles = new List<string>();
        var campaignSeen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var value in MetafileReader.ReadFileList(registry.Content))
        {
            var rel = ToXmlRelativePath(value);
            if (campaignSeen.Add(rel)) campaignFiles.Add(rel);
        }

        foreach (var campaignRel in campaignFiles)
            ScanCampaignFile(campaignRel, state);

        return new StoryChainScanResult(state.Manifests, state.Threads, state.LuaScripts, state.Problems)
        {
            Campaigns = state.Campaigns,
            Manifests = state.ManifestContents,
            TacticalReferences = state.TacticalReferences
        };
    }

    // ── Chain stages ─────────────────────────────────────────────────────────

    private void ScanCampaignFile(string campaignRel, ScanState state)
    {
        // A campaign file the registry lists but no layer ships is the fileRegistry definition's
        // concern (it registers the same entries); the chain scan stays quiet about it.
        var file = _resolver.ReadFile(campaignRel);
        if (file is null) return;

        var source = SourceDocument.Parse(campaignRel, file);
        var processed = new HashSet<HtmlNode>();

        foreach (var campaignNode in source.Doc.DocumentNode.Descendants()
                     .Where(n => n.NodeType == HtmlNodeType.Element &&
                                 n.Name.Equals("Campaign", StringComparison.OrdinalIgnoreCase)))
        {
            var campaignName = campaignNode.GetAttributeValue("Name", string.Empty).Trim();
            var factionManifests = new List<StoryFactionManifest>();

            foreach (var node in campaignNode.Descendants()
                         .Where(n => n.NodeType == HtmlNodeType.Element &&
                                     StoryNameTagSyntax.IsStoryNameTag(n.Name)))
            {
                processed.Add(node);
                foreach (var (faction, plotFile) in StoryNameTagSyntax.ReadPairs(node.Name, node.InnerText, _sides))
                {
                    AddManifest(plotFile, source.At(node, plotFile),
                        StoryChainProblemKind.UnresolvedStoryName, state);
                    factionManifests.Add(new StoryFactionManifest(faction, ToXmlRelativePath(plotFile)));
                }
            }

            if (campaignName.Length > 0 && factionManifests.Count > 0)
                state.Campaigns.Add(new StoryCampaignChain(campaignName, factionManifests)
                {
                    SourceFile = campaignRel,
                    Seed = ReadSeed(campaignNode),
                    PlayerFaction = ReadPlayerFaction(campaignNode),
                    AiControl = ReadAiControl(campaignNode)
                });
        }

        // Story-name tags outside a <Campaign> element (malformed nesting) still get their
        // manifests typed - only the campaign association is lost.
        foreach (var node in source.Doc.DocumentNode.Descendants()
                     .Where(n => n.NodeType == HtmlNodeType.Element &&
                                 StoryNameTagSyntax.IsStoryNameTag(n.Name) && !processed.Contains(n)))
        foreach (var (_, plotFile) in StoryNameTagSyntax.ReadPairs(node.Name, node.InnerText, _sides))
            AddManifest(plotFile, source.At(node, plotFile), StoryChainProblemKind.UnresolvedStoryName, state);
    }

    /// <summary>
    ///     The campaign's starting world in the simulator's simplified form. Every tag here is a
    ///     comma list; the engine trims the pieces, so a stray space or newline is not a name.
    /// </summary>
    private static StoryCampaignSeed ReadSeed(HtmlNode campaignNode)
    {
        var planets = new List<string>();
        var forces = new List<StoryStartingForce>();
        var tech = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        var credits = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        var homes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        foreach (var node in campaignNode.ChildNodes.Where(n => n.NodeType == HtmlNodeType.Element))
        {
            var parts = node.InnerText.Split(',',
                StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
            switch (node.Name.ToLowerInvariant())
            {
                case "locations":
                    planets.AddRange(parts);
                    break;
                case "starting_forces" when parts.Length >= 3:
                    forces.Add(new StoryStartingForce(parts[0], parts[1], parts[2]));
                    break;
                case "starting_tech_level" when parts.Length >= 2 && EngineNumber.ReadInt(parts[1]) is { } level:
                    tech[parts[0]] = level;
                    break;
                case "starting_credits" when parts.Length >= 2 && EngineNumber.ReadInt(parts[1]) is { } amount:
                    credits[parts[0]] = amount;
                    break;
                case "home_location" when parts.Length >= 2:
                    homes[parts[0]] = parts[1];
                    break;
            }
        }

        return new StoryCampaignSeed(planets, forces, tech, credits, homes);
    }

    /// <summary><c>Starting_Active_Player</c>, trimmed; a later occurrence replaces an earlier one.</summary>
    private static string? ReadPlayerFaction(HtmlNode campaignNode)
    {
        return campaignNode.ChildNodes
            .Where(n => n.NodeType == HtmlNodeType.Element &&
                        n.Name.Equals("Starting_Active_Player", StringComparison.OrdinalIgnoreCase))
            .Select(n => n.InnerText.Trim())
            .LastOrDefault(v => v.Length > 0);
    }

    /// <summary>
    ///     <c>AI_Player_Control</c> as <c>Assign_AI_Control</c> applies it: the tokens
    ///     of every occurrence form one flat (faction, type) list, walked to the end with a
    ///     case-insensitive faction match, so the last pair for a faction wins.
    /// </summary>
    private static IReadOnlyDictionary<string, string> ReadAiControl(HtmlNode campaignNode)
    {
        var tokens = campaignNode.ChildNodes
            .Where(n => n.NodeType == HtmlNodeType.Element &&
                        n.Name.Equals("AI_Player_Control", StringComparison.OrdinalIgnoreCase))
            .SelectMany(n => n.InnerText.Split(',',
                StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
            .ToList();

        var control = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i + 1 < tokens.Count; i += 2)
            control[tokens[i]] = tokens[i + 1];
        return control;
    }

    private void AddManifest(string rawReference, SourceLocation origin,
        StoryChainProblemKind unresolvedKind, ScanState state)
    {
        var rel = ToXmlRelativePath(rawReference);
        if (!state.ManifestSeen.Add(rel))
        {
            // Scanned once; a miss is still a problem at every place that names the file.
            if (state.Unresolved.TryGetValue(rel, out var known))
                state.AddProblem(origin, unresolvedKind, known);
            return;
        }

        var file = _resolver.ReadFile(rel);
        if (file is null)
        {
            if (_resolver.IsKnownToBaseline(rel))
                state.Manifests.Add(rel); // baseline ships it - typed, but nothing to recurse into
            else
            {
                var text = MissingFileText(rawReference, rel,
                    new CatalogueText("StoryChain_PlotFileMissing", rawReference),
                    "StoryChain_PlotFileMissingFiledElsewhere");
                state.Unresolved[rel] = text;
                state.AddProblem(origin, unresolvedKind, text);
            }

            return;
        }

        state.Manifests.Add(rel);
        ScanManifest(rel, file, origin, state);
    }

    private void ScanManifest(string manifestRel, StoryChainFile file, SourceLocation origin, ScanState state)
    {
        var source = SourceDocument.Parse(manifestRel, file);
        if (!XmlUtility.TryGetRootNode(source.Doc, out var root) ||
            !root!.Name.Equals("Story_Mode_Plots", StringComparison.OrdinalIgnoreCase))
        {
            // Anchored to the entry that referenced the manifest - that is where the user can act.
            state.AddProblem(origin, StoryChainProblemKind.MalformedManifest,
                new CatalogueText("StoryChain_NotAManifest", origin.Reference));
            return;
        }

        var activeThreads = new List<string>();
        var suspendedThreads = new List<string>();
        var luaScripts = new List<string>();

        foreach (var node in root.ChildNodes.Where(n => n.NodeType == HtmlNodeType.Element))
        {
            var value = node.InnerText.Trim();
            if (value.Length == 0) continue;

            if (node.Name.Equals("Active_Plot", StringComparison.OrdinalIgnoreCase))
            {
                activeThreads.Add(ToXmlRelativePath(value));
                AddThread(value, source.At(node, value), state);
            }
            else if (node.Name.Equals("Suspended_Plot", StringComparison.OrdinalIgnoreCase))
            {
                suspendedThreads.Add(ToXmlRelativePath(value));
                AddThread(value, source.At(node, value), state);
            }
            else if (node.Name.Equals("Lua_Script", StringComparison.OrdinalIgnoreCase))
            {
                luaScripts.Add(value);
                if (state.LuaSeen.Add(value))
                    state.LuaScripts.Add(value);
            }
        }

        state.ManifestContents.Add(
            new StoryManifestContents(manifestRel, activeThreads, suspendedThreads, luaScripts));
    }

    private void AddThread(string rawReference, SourceLocation origin, ScanState state)
    {
        var rel = ToXmlRelativePath(rawReference);
        if (!state.ThreadSeen.Add(rel))
        {
            if (state.Unresolved.TryGetValue(rel, out var known))
                state.AddProblem(origin, StoryChainProblemKind.UnresolvedPlotEntry, known);
            return;
        }

        var file = _resolver.ReadFile(rel);
        if (file is null)
        {
            if (_resolver.IsKnownToBaseline(rel))
                state.Threads.Add(rel);
            else
            {
                var text = MissingFileText(rawReference, rel,
                    new CatalogueText("StoryChain_StoryFileMissing", rawReference),
                    "StoryChain_StoryFileMissingFiledElsewhere");
                state.Unresolved[rel] = text;
                state.AddProblem(origin, StoryChainProblemKind.UnresolvedPlotEntry, text);
            }

            return;
        }

        state.Threads.Add(rel);
        ScanThread(rel, file, state);
    }

    private void ScanThread(string threadRel, StoryChainFile file, ScanState state)
    {
        var source = SourceDocument.Parse(threadRel, file);
        foreach (var eventNode in source.Doc.DocumentNode.Descendants()
                     .Where(n => n.NodeType == HtmlNodeType.Element &&
                                 n.Name.Equals("Event", StringComparison.OrdinalIgnoreCase)))
        {
            var eventType = FindChild(eventNode, "Event_Type")?.InnerText.Trim();
            if (eventType is not null && TacticalEventTypes.Contains(eventType))
                AddTacticalReference(FindChild(eventNode, "Event_Param1"), source, state);

            var rewardType = FindChild(eventNode, "Reward_Type")?.InnerText.Trim();
            if (string.Equals(rewardType, "LINK_TACTICAL", StringComparison.OrdinalIgnoreCase))
                AddTacticalReference(FindChild(eventNode, "Reward_Param7"), source, state);
        }
    }

    private void AddTacticalReference(HtmlNode? paramNode, SourceDocument source, ScanState state)
    {
        var value = paramNode?.InnerText.Trim();
        if (string.IsNullOrEmpty(value)) return; // param is optional on tactical events

        var reference = new StoryTacticalReference(source.SourceFile, ToXmlRelativePath(value));
        if (state.TacticalSeen.Add((reference.ThreadFile, reference.ManifestFile)))
            state.TacticalReferences.Add(reference);

        AddManifest(value, source.At(paramNode!, value),
            StoryChainProblemKind.UnresolvedTacticalReference, state);
    }

    // ── Helpers ──────────────────────────────────────────────────────────────

    // The engine opens the listed path and nothing else: the plot loader joins the XML folder and
    // the entry, and mod paths, the game folder and the archives are each tried with that whole
    // path (measured on the 2024 build). A file of that name filed in another folder is the usual
    // cause of a miss, so the text says where it sits instead of leaving the author to search.
    private CatalogueText MissingFileText(string rawReference, string rel, CatalogueText missing,
        string filedElsewhereKey)
    {
        var elsewhere = _resolver.FindByFileName(rel.Split('/')[^1]);
        return elsewhere.Count == 0
            ? missing
            : new CatalogueText(filedElsewhereKey, rawReference,
                string.Join(", ", elsewhere.Select(p => p.Replace('/', '\\'))));
    }

    // References come in two forms: xml-dir-relative ("Story_Plots_X.xml") or game-root-relative
    // ("DATA\XML\CAMPAIGNS_X.XML"). Shared with StoryGraphBuilder's tactical-node keying so a
    // manifest reference correlates to the same node regardless of which event's raw text it
    // came from (mirrors MetafileRegistrar.ToXmlRelativePath).
    private static string ToXmlRelativePath(string reference)
    {
        return StoryReferenceTypes.NormalizeRelativePath(reference);
    }

    private static HtmlNode? FindChild(HtmlNode parent, string tagName)
    {
        return parent.ChildNodes.FirstOrDefault(n =>
            n.NodeType == HtmlNodeType.Element &&
            string.Equals(n.Name, tagName, StringComparison.OrdinalIgnoreCase));
    }

    private sealed class ScanState(IStoryChainFileResolver resolver)
    {
        public List<string> Manifests { get; } = [];
        public HashSet<string> ManifestSeen { get; } = new(StringComparer.OrdinalIgnoreCase);
        public List<string> Threads { get; } = [];
        public HashSet<string> ThreadSeen { get; } = new(StringComparer.OrdinalIgnoreCase);

        /// <summary>The files no layer ships, by relative path, with the text their first miss produced.</summary>
        public Dictionary<string, CatalogueText> Unresolved { get; } = new(StringComparer.OrdinalIgnoreCase);

        public List<string> LuaScripts { get; } = [];
        public HashSet<string> LuaSeen { get; } = new(StringComparer.OrdinalIgnoreCase);
        public List<StoryChainProblem> Problems { get; } = [];

        public List<StoryCampaignChain> Campaigns { get; } = [];
        public List<StoryManifestContents> ManifestContents { get; } = [];
        public List<StoryTacticalReference> TacticalReferences { get; } = [];
        public HashSet<(string, string)> TacticalSeen { get; } = [];

        public void AddProblem(SourceLocation origin, StoryChainProblemKind kind, CatalogueText message)
        {
            // Vanilla data ships broken story links (debug plots); a user cannot fix those in a
            // baseline-shipped file, so problems there are warnings instead of errors.
            var severity = resolver.IsKnownToBaseline(origin.SourceFile)
                ? DiagnosticLevel.Warning
                : DiagnosticIds.StoryChain.DeclaredLevel;
            Problems.Add(new StoryChainProblem(origin.SourceFile, origin.DocumentUri,
                origin.Line, origin.Column, origin.Line, origin.Column + origin.Reference.Length,
                kind, origin.Reference, message, severity));
        }
    }

    /// <summary>A parsed source file plus everything needed to anchor problems inside it.</summary>
    private sealed record SourceDocument(string SourceFile, string? DocumentUri, HtmlDocument Doc, string[] Lines)
    {
        public static SourceDocument Parse(string sourceFile, StoryChainFile file)
        {
            return new SourceDocument(sourceFile, file.DocumentUri,
                XmlUtility.CreateHtmlDocument(file.Content), file.Content.Split('\n'));
        }

        public SourceLocation At(HtmlNode valueElement, string reference)
        {
            // HAP reports the element's 1-based line; the value itself is located textually so the
            // problem range covers exactly the reference (values sit on the element's line in
            // practice - fall back to the element start otherwise).
            var line = Math.Max(0, XmlUtility.GetLine(valueElement));
            for (var i = line; i < Lines.Length && i <= line + 3; i++)
            {
                var col = Lines[i].IndexOf(reference, StringComparison.Ordinal);
                if (col >= 0) return new SourceLocation(SourceFile, DocumentUri, i, col, reference);
            }

            return new SourceLocation(SourceFile, DocumentUri, line, 0, reference);
        }
    }

    private sealed record SourceLocation(
        string SourceFile,
        string? DocumentUri,
        int Line,
        int Column,
        string Reference);
}