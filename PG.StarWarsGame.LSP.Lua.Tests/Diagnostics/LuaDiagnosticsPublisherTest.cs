// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Localisation;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Lua.Diagnostics;
using PG.StarWarsGame.LSP.Lua.Parsing;
using PG.StarWarsGame.LSP.Lua.Schema;
using Range = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Lua.Tests.Diagnostics;

public sealed class LuaDiagnosticsPublisherTest
{
    private const string LuaUri = "file:///script.lua";
    private const string XmlUri = "file:///units.xml";

    // ── helpers ──────────────────────────────────────────────────────────────

    // ReSharper disable once UnusedTupleComponentInReturnValue - the helper returns everything a test might need; some tests ignore a part
    private static (LuaDiagnosticsPublisher publisher,
        List<PublishDiagnosticsParams> published,
        FakeGameIndexService indexService,
        FakeGameWorkspaceHost workspaceHost) Build(
            ILuaApiSchemaProvider? schema = null,
            IMessageCatalog? messages = null)
    {
        var sink = new RecordingDiagnosticsSink();
        var indexService = new FakeGameIndexService();
        var workspaceHost = new FakeGameWorkspaceHost();
        var fileHelper = new FileHelper(new MockFileSystem());
        var publisher = Publisher(sink, indexService, workspaceHost, fileHelper,
            schema ?? new LuaApiSchemaProvider([]), NullLogger<LuaDiagnosticsPublisher>.Instance,
            TestLuaParseCache.For(workspaceHost, fileHelper), messages ?? TestCatalogues.English,
            new FakeAnalyzer());
        return (publisher, sink.Published, indexService, workspaceHost);
    }

    /// <summary>
    ///     The publisher over the test's own collaborators; the rest are the quietest doubles there
    ///     are - no suppressions, no layers, no debounce - since every dependency is required (#305).
    /// </summary>
    private static LuaDiagnosticsPublisher Publisher(
        IDiagnosticsSink sink, IGameIndexService indexService, IGameWorkspaceHost workspaceHost,
        IFileHelper fileHelper, ILuaApiSchemaProvider schema, ILogger<LuaDiagnosticsPublisher> logger,
        ILuaParseCache parseCache, IMessageCatalog messages, ILuaAnalyzer analyzer)
    {
        return new LuaDiagnosticsPublisher(sink, indexService, workspaceHost, fileHelper, schema, logger,
            parseCache, messages, new ProjectLayerMap(fileHelper), TestServerOptions.Immediate,
            new FakeGlobalSuppressionStore(), analyzer, new ListedAssets(indexService));
    }

    // ── the analyzer's findings, folded in (#153) ───────────────────────────

    private static (List<PublishDiagnosticsParams> published, FakeGameWorkspaceHost host, FakeAnalyzer analyzer,
        FakeGameIndexService index) BuildWithAnalyzer(bool running = true,
            ILogger<LuaDiagnosticsPublisher>? logger = null, ILuaApiSchemaProvider? schema = null)
    {
        var sink = new RecordingDiagnosticsSink();
        var index = new FakeGameIndexService();
        var host = new FakeGameWorkspaceHost();
        var fileHelper = new FileHelper(new MockFileSystem());
        var analyzer = new FakeAnalyzer { IsRunning = running };
        _ = Publisher(sink, index, host, fileHelper, schema ?? new LuaApiSchemaProvider([]),
            logger ?? NullLogger<LuaDiagnosticsPublisher>.Instance, TestLuaParseCache.For(host, fileHelper),
            TestCatalogues.English, analyzer);
        return (sink.Published, host, analyzer, index);
    }

    private static Diagnostic AnalyzerFinding(string rule, int line = 0)
    {
        return new Diagnostic
        {
            Code = rule, Severity = DiagnosticSeverity.Warning, Message = rule + " here",
            Range = new Range(line, 0, line, 1)
        };
    }

    private static List<string> Codes(PublishDiagnosticsParams p)
    {
        return p.Diagnostics.Select(d => d.Code?.String ?? "").ToList();
    }

    [Fact]
    public void AnAnalyzerPublish_ForAnOpenDocument_IsFoldedIntoOnePublish_UnderOurIds()
    {
        var (published, host, analyzer, _) = BuildWithAnalyzer();
        host.With(LuaUri, "local x = 1");

        analyzer.Raise(LuaUri, AnalyzerFinding("unused"), AnalyzerFinding("param-type-mismatch"));

        var last = published.Last(p => p.Uri.ToString() == LuaUri);
        Assert.Contains(DiagnosticIds.LuaAnalyzerUnused.ToString(), Codes(last));
        Assert.DoesNotContain("param-type-mismatch", Codes(last));
        Assert.DoesNotContain("unused", Codes(last));
    }

    /// <summary>
    ///     Every finding the analyzer makes reaches the debug log with its rule and whether it was
    ///     kept, so the dropped rules can be counted (#278) - in the editor they leave no trace.
    /// </summary>
    [Fact]
    public void AnAnalyzerFinding_IsLoggedWithItsRule_KeptOrDropped()
    {
        var logger = new CapturingLogger();
        var (_, host, analyzer, _) = BuildWithAnalyzer(logger: logger);
        host.With(LuaUri, "local x = 1");

        analyzer.Raise(LuaUri, AnalyzerFinding("unused"), AnalyzerFinding("param-type-mismatch", 4));

        var dropped = Assert.Single(logger.Messages, m => m.Contains("param-type-mismatch"));
        Assert.Contains("dropped", dropped);
        Assert.Contains(":5", dropped);
        Assert.Contains(logger.Messages, m => m.Contains("unused") && m.Contains("kept"));
    }

    /// <summary>
    ///     The analyzer re-reports a document as its library finishes indexing, and an early report
    ///     carries findings a later one withdraws. A census keeps each document's LAST report, so
    ///     every report is logged, an empty one included.
    /// </summary>
    [Fact]
    public void AnAnalyzerReport_IsLoggedWithItsCount_EvenWhenEmpty()
    {
        var logger = new CapturingLogger();
        var (_, host, analyzer, _) = BuildWithAnalyzer(logger: logger);
        host.With(LuaUri, "local x = 1");

        analyzer.Raise(LuaUri, AnalyzerFinding("unused"));
        analyzer.Raise(LuaUri);

        var reports = logger.Messages.Where(m => m.StartsWith("Analyzer report", StringComparison.Ordinal)).ToList();
        Assert.Equal(2, reports.Count);
        Assert.EndsWith(" - 1 findings", reports[0]);
        Assert.EndsWith(" - 0 findings", reports[1]);
    }

    /// <summary>
    ///     The analyzer writes URIs its own way (case, escaping); the open document keeps the
    ///     editor's. Measured live: matched exactly, not one finding arrived.
    /// </summary>
    [Fact]
    public void AnAnalyzerPublish_InAnotherCase_ReachesTheOpenDocument()
    {
        var (published, host, analyzer, _) = BuildWithAnalyzer();
        host.With("file:///Mods/MyMod/Data/Scripts/Script.lua", "local x = 1");

        analyzer.Raise("file:///mods/mymod/data/scripts/script.lua", AnalyzerFinding("unused"));

        var last = published.Last();
        Assert.Equal("file:///Mods/MyMod/Data/Scripts/Script.lua", last.Uri.ToString());
        Assert.Contains(DiagnosticIds.LuaAnalyzerUnused.ToString(), Codes(last));
    }

    [Fact]
    public void AnAnalyzerPublish_ForAClosedDocument_PublishesNothing()
    {
        var (published, _, analyzer, _) = BuildWithAnalyzer();

        analyzer.Raise(LuaUri, AnalyzerFinding("unused"));

        Assert.Empty(published);
    }

    [Fact]
    public void AnAnalyzerFinding_StaysThroughTheNextIndexRepublish()
    {
        var (published, host, analyzer, index) = BuildWithAnalyzer();
        host.With(LuaUri, "local x = 1");
        analyzer.Raise(LuaUri, AnalyzerFinding("unused"));

        index.Raise(GameIndex.Empty);

        Assert.Contains(DiagnosticIds.LuaAnalyzerUnused.ToString(), Codes(published.Last()));
    }

    [Fact]
    public void WithTheAnalyzerRunning_ItsSyntaxErrorIsTheOnlyOne()
    {
        var (published, host, analyzer, index) = BuildWithAnalyzer();
        host.With(LuaUri, "local broken = {1 2}");
        analyzer.Raise(LuaUri, AnalyzerFinding("syntax-error"));

        index.Raise(GameIndex.Empty);

        var codes = Codes(published.Last());
        Assert.Equal([DiagnosticIds.LuaSyntaxError.ToString()], codes);
    }

    // The analyzer reads 5.1 and accepts what the game's 5.0 refuses: ours, whether it runs or not (#157).
    [Fact]
    public void WithTheAnalyzerRunning_Lua51OnlySyntaxIsStillReported()
    {
        var (published, host, _, index) = BuildWithAnalyzer();
        host.With(LuaUri, "local n = #units");

        index.Raise(GameIndex.Empty);

        Assert.Contains(DiagnosticIds.LuaSyntaxNotInLua50.ToString(), Codes(published.Last()));
    }

    // Loretta accepts a statement after return; the analyzer does not, so ours speaks only without it.
    [Fact]
    public void AStatementAfterReturn_IsOursOnlyWithoutTheAnalyzer()
    {
        const string text = "function f()\n  return 1\n  print(2)\nend";
        var (withAnalyzer, host, _, index) = BuildWithAnalyzer();
        host.With(LuaUri, text);
        index.Raise(GameIndex.Empty);
        var (withoutAnalyzer, hostWithout, _, indexWithout) = BuildWithAnalyzer(false);
        hostWithout.With(LuaUri, text);
        indexWithout.Raise(GameIndex.Empty);

        Assert.DoesNotContain(DiagnosticIds.LuaSyntaxNotInLua50.ToString(), Codes(withAnalyzer.Last()));
        Assert.Contains(DiagnosticIds.LuaSyntaxNotInLua50.ToString(), Codes(withoutAnalyzer.Last()));
    }

    // A label is read without a word by the analyzer and, with goto accepted, by this parser too.
    [Fact]
    public void WithTheAnalyzerRunning_ALabelIsStillReported()
    {
        var (published, host, _, index) = BuildWithAnalyzer();
        host.With(LuaUri, "::top::\nprint(1)");

        index.Raise(GameIndex.Empty);

        Assert.Contains(DiagnosticIds.LuaSyntaxNotInLua50.ToString(), Codes(published.Last()));
    }

    [Fact]
    public void WithoutTheAnalyzer_OurOwnParserStillReportsSyntaxErrors()
    {
        var (published, host, _, index) = BuildWithAnalyzer(false);
        host.With(LuaUri, "local broken = {1 2}");

        index.Raise(GameIndex.Empty);

        Assert.NotEmpty(published.Last().Diagnostics);
        Assert.DoesNotContain(DiagnosticIds.LuaSyntaxError.ToString(), Codes(published.Last()));
    }

    [Fact]
    public void AnAnalyzerFinding_IsSilencedByAnInlineSuppression()
    {
        var (published, host, analyzer, _) = BuildWithAnalyzer();
        host.With(LuaUri, $"-- aetswg:suppress {DiagnosticIds.LuaAnalyzerUnused}\nlocal x = 1");

        analyzer.Raise(LuaUri, AnalyzerFinding("unused", 1));

        Assert.DoesNotContain(DiagnosticIds.LuaAnalyzerUnused.ToString(), Codes(published.Last()));
    }

    // An engine function's surplus arguments are the call-form check's; a Lua function's are kept.
    [Fact]
    public void ASurplusArgument_ReachesTheEditor_OnlyOnACallOfALuaFunction()
    {
        var (published, host, analyzer, _) = BuildWithAnalyzer(
            schema: new LuaApiSchemaProvider(["---@param name string\nfunction Find_First_Object(name) end\n"]));
        host.With(LuaUri, "Find_First_Object(\"X\", p)\nSpawnList(a, b, c)");

        analyzer.Raise(LuaUri,
            AnalyzerFinding("redundant-parameter") with { Range = new Range(0, 23, 0, 24) },
            AnalyzerFinding("redundant-parameter") with { Range = new Range(1, 16, 1, 17) });

        var kept = published.Last().Diagnostics
            .Where(d => d.Code?.String == DiagnosticIds.LuaAnalyzerRedundantParameter.ToString()).ToList();
        Assert.Equal(1, Assert.Single(kept).Range.Start.Line);
    }

    // An engine type defines all of its members: anything else on one is invalid. A Lua table's
    // fields are the script's own business, and the analyzer's view of them is noise (census, #279).
    [Fact]
    public void AnUndefinedField_ReachesTheEditor_OnlyOnAnEngineType()
    {
        var (published, host, analyzer, _) = BuildWithAnalyzer(
            schema: new LuaApiSchemaProvider(["---@class Player: LuaUserVar\nlocal Player = {}\n"]));
        host.With(LuaUri, "PlayerObject.Is_Evil()\nft.combat_power = 1");
        analyzer.Hovers[new Position(0, 0)] = "```lua\n(global) PlayerObject: Player {\n}\n```";
        analyzer.Hovers[new Position(1, 0)] = "```lua\n(global) ft: never\n```";

        analyzer.Raise(LuaUri,
            AnalyzerFinding("undefined-field") with { Range = new Range(0, 13, 0, 20) },
            AnalyzerFinding("undefined-field", 1) with { Range = new Range(1, 3, 1, 15) });

        var kept = published.Last().Diagnostics
            .Where(d => d.Code?.String == DiagnosticIds.LuaAnalyzerUndefinedField.ToString()).ToList();
        Assert.Equal(0, Assert.Single(kept).Range.Start.Line);
    }

    private static GameIndex IndexWithLuaRef(string documentUri, string targetId,
        string? expectedTypeName = null, GameSymbol? resolvedSymbol = null,
        GameSymbolKind kind = GameSymbolKind.XmlObject, ILocalisationIndex? localisation = null,
        bool exactCase = false)
    {
        var reference = new GameReference(targetId, kind, expectedTypeName,
            documentUri, 0, 20, targetId.Length) { ExactCase = exactCase };
        var doc = new DocumentIndex(documentUri, 1, [], [reference]);

        // Keyed as the index keys definitions: by the symbol's own id, case folded.
        var definitions = resolvedSymbol is not null
            ? ImmutableDictionary.Create<string, ImmutableArray<GameSymbol>>(StringComparer.OrdinalIgnoreCase)
                .Add(resolvedSymbol.Id, [resolvedSymbol])
            : ImmutableDictionary.Create<string, ImmutableArray<GameSymbol>>(StringComparer.OrdinalIgnoreCase);

        var index = new GameIndex(
            BaselineIndex.Empty,
            ImmutableDictionary<string, DocumentIndex>.Empty.Add(documentUri, doc),
            definitions,
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty);
        return localisation is null ? index : index with { Localisation = localisation };
    }

    // ── text keys ────────────────────────────────────────────────────────────

    [Fact]
    public void OnIndexChanged_UnknownTextKey_WarnsWithTheLocalisationId()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, """Game_Message("TEXT_MISSING")""");
        var index = IndexWithLuaRef(LuaUri, "TEXT_MISSING", kind: GameSymbolKind.LocalisationKey,
            localisation: new StubLocalisationIndex("TEXT_OTHER"));

        indexService.Raise(index);

        var diag = Assert.Single(Assert.Single(published).Diagnostics);
        Assert.Equal(DiagnosticSeverity.Warning, diag.Severity);
        Assert.Equal(DiagnosticIds.LocalisationKeyExistence.ToString(), diag.Code?.String);
        Assert.Contains("TEXT_MISSING", diag.Message.Text());
    }

    [Fact]
    public void OnIndexChanged_KnownTextKey_NoDiagnostic()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, """Game_Message("TEXT_HELLO")""");
        var index = IndexWithLuaRef(LuaUri, "TEXT_HELLO", kind: GameSymbolKind.LocalisationKey,
            localisation: new StubLocalisationIndex("TEXT_HELLO"));

        indexService.Raise(index);

        Assert.Empty(Assert.Single(published).Diagnostics);
    }

    // ── shared parse (cache) ──────────────────────────────────────────────────

    [Fact]
    public void OnIndexChanged_PlanWithoutThreadFunction_PublishesThePlanDiagnostic()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, "TaskForce = { { \"MainForce\" } }\n");
        indexService.Raise(GameIndex.Empty);

        var diagnostic = Assert.Single(Assert.Single(published).Diagnostics);
        Assert.Equal(DiagnosticIds.LuaPlanThreadFunctionMissing.ToString(), diagnostic.Code?.String);
    }

    [Fact]
    public void OnIndexChanged_CallThatFitsNoForm_PublishesTheCallFormDiagnostic()
    {
        var schema = new LuaApiSchemaProvider([
            """
            ---@overload fun(origin: GameObject): GameObject
            ---@overload fun(origin: GameObject, player: Player, match_allegiance: boolean): GameObject
            function Find_Nearest(origin, player, match_allegiance) end
            ---@type Player
            PlayerObject = nil
            """
        ]);
        var (_, published, indexService, workspaceHost) = Build(schema);
        workspaceHost.With(LuaUri, "local origin = nil\nFind_Nearest(origin, PlayerObject)\n");
        indexService.Raise(GameIndex.Empty);

        Assert.Contains(Assert.Single(published).Diagnostics,
            d => d.Code?.String == DiagnosticIds.LuaNoCallFormFits.ToString());
    }

    // The state machine rules hold where the script's state loads a library with the contract (#252).
    [Fact]
    public void OnIndexChanged_TransitionToAnUnregisteredState_PublishesTheStateMachineDiagnostic()
    {
        const string library = "file:///mods/mymod/data/scripts/library/pgstatemachine.lua";
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, "require(\"PGStateMachine\")\nSet_Next_State(\"Nowhere\")\n");
        workspaceHost.With(library, "function Define_State(s, f) end\n" +
                                    "function Set_Next_State(s) if StateMachine[s] ~= nil then end end\n" +
                                    "function Process_States() _curproc(OnEnter) _curproc(OnUpdate) _curproc(OnExit) end\n");
        var documents = ImmutableDictionary<string, DocumentIndex>.Empty
            .Add(LuaUri, new DocumentIndex(LuaUri, 1, [], [], ["PGStateMachine"]))
            .Add(library, new DocumentIndex(library, 1, [], []));

        indexService.Raise(new GameIndex(BaselineIndex.Empty, documents,
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty,
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty));

        var diagnostics = published.Single(p => p.Uri.ToString() == LuaUri).Diagnostics;
        Assert.Single(diagnostics, d => d.Code?.String == DiagnosticIds.LuaStateTransitionUnregistered.ToString());
    }

    // Host globals are set only after Base_Definitions returns (#250).
    [Fact]
    public void OnIndexChanged_HostGlobalReadInDefinitions_PublishesTheDiagnostic()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, "function Definitions()\n  difficulty = PlayerObject.Get_Difficulty()\nend\n");
        indexService.Raise(GameIndex.Empty);

        Assert.Single(Assert.Single(published).Diagnostics,
            d => d.Code?.String == DiagnosticIds.LuaHostGlobalInDefinitions.ToString());
    }

    [Fact]
    public void PublishForDocument_SameContentTwice_ParsesOnce()
    {
        // One publish = one parse shared by the syntax-error pass and all three analyzers
        // (previously four separate parses); a second publish of unchanged content is a cache hit.
        var sink = new RecordingDiagnosticsSink();
        var published = sink.Published;
        var indexService = new FakeGameIndexService();
        var workspaceHost = new FakeGameWorkspaceHost();
        var fileHelper = new FileHelper(new MockFileSystem());
        var cache = TestLuaParseCache.For(workspaceHost, fileHelper);
        _ = Publisher(sink, indexService, workspaceHost, fileHelper, new LuaApiSchemaProvider([]),
            NullLogger<LuaDiagnosticsPublisher>.Instance, cache, TestCatalogues.English,
            new FakeAnalyzer());
        workspaceHost.With(LuaUri, "function Foo() end");

        indexService.Raise(GameIndex.Empty);
        indexService.Raise(IndexWithLuaRef(LuaUri, "UNIT_A")); // different index, same text

        Assert.Equal(2, published.Count);
        var (hits, misses, _) = cache.Statistics;
        Assert.Equal(1, misses);
        Assert.Equal(1, hits);
    }

    // ── file-type filtering ───────────────────────────────────────────────────

    [Fact]
    public void OnIndexChanged_XmlFileOpen_NoPublish()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(XmlUri, "<Root/>");

        indexService.Raise(GameIndex.Empty);

        Assert.Empty(published);
    }

    [Fact]
    public void OnIndexChanged_NoOpenLuaFiles_NoPublish()
    {
        var (_, published, indexService, _) = Build();

        indexService.Raise(GameIndex.Empty);

        Assert.Empty(published);
    }

    // ── unresolved XML references ─────────────────────────────────────────────

    // A StoryModeEvents key is reached by the game through a plain table index with the event's
    // name as written, so a key that differs from the XML event only by case never runs. The
    // index resolves it all the same, and said nothing. Silent on the shipped games: of 105 (EaW)
    // and 750 (FoC) handler keys, none matches its event by case alone.
    [Fact]
    public void OnIndexChanged_HandlerKeyDiffersFromTheEventOnlyByCase_Warns()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, "StoryModeEvents = { rebel_m01_start = State_Start }");
        var symbol = new GameSymbol("Rebel_M01_Start", GameSymbolKind.XmlObject, "StoryEvent",
            new FileOrigin("file:///c:/mod/data/xml/story.xml", 3, 10), null);
        var index = IndexWithLuaRef(LuaUri, "rebel_m01_start", "StoryEvent", symbol, exactCase: true);

        indexService.Raise(index);

        var diag = Assert.Single(Assert.Single(published).Diagnostics);
        Assert.Equal(DiagnosticSeverity.Warning, diag.Severity);
        Assert.Equal(DiagnosticIds.CaseOnlyMatch.ToString(), diag.Code?.String);
        Assert.Contains("Rebel_M01_Start", diag.Message.Text());
    }

    [Fact]
    public void OnIndexChanged_HandlerKeyMatchesTheEventExactly_SaysNothing()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, "StoryModeEvents = { Rebel_M01_Start = State_Start }");
        var symbol = new GameSymbol("Rebel_M01_Start", GameSymbolKind.XmlObject, "StoryEvent",
            new FileOrigin("file:///c:/mod/data/xml/story.xml", 3, 10), null);
        var index = IndexWithLuaRef(LuaUri, "Rebel_M01_Start", "StoryEvent", symbol, exactCase: true);

        indexService.Raise(index);

        Assert.Empty(Assert.Single(published).Diagnostics);
    }

    [Fact]
    public void OnIndexChanged_UnresolvedXmlRef_EmitsErrorDiagnostic()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, """Find_First_Object("UNIT_MISSING")""");
        var index = IndexWithLuaRef(LuaUri, "UNIT_MISSING");

        indexService.Raise(index);

        var diag = Assert.Single(Assert.Single(published).Diagnostics);
        Assert.Equal(DiagnosticSeverity.Error, diag.Severity);
        Assert.Contains("UNIT_MISSING", diag.Message.Text());
        Assert.Contains("No object with this name exists", diag.Message.Text());
    }

    // A reference whose type NOTHING indexes - no workspace file of it, none in the baseline - names
    // nothing the tool can judge. The XML side says so (ReferenceTypeNotIndexed, Information); the
    // Lua side claimed "no object with this name exists", which is false about the author's data.
    // Seen on a library project whose Factions.xml only its consumers supply: Find_Player("Rebel")
    // was an error there.
    [Fact]
    public void OnIndexChanged_UnresolvedRefOfATypeNothingIndexes_SaysItCannotVerify()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, """Find_Player("Rebel")""");
        var reference = new GameReference("Rebel", GameSymbolKind.XmlObject, "Faction", LuaUri, 0, 13, 5);
        var doc = new DocumentIndex(LuaUri, 1, [], [reference]);
        var unit = new GameSymbol("UNIT_A", GameSymbolKind.XmlObject, "GameObjectType",
            new FileOrigin(XmlUri, 3, 10), null);
        var index = new GameIndex(
            BaselineIndex.Empty,
            ImmutableDictionary<string, DocumentIndex>.Empty.Add(LuaUri, doc),
            ImmutableDictionary.Create<string, ImmutableArray<GameSymbol>>(StringComparer.OrdinalIgnoreCase)
                .Add(unit.Id, [unit]),
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty);

        indexService.Raise(index);

        var diag = Assert.Single(Assert.Single(published).Diagnostics);
        Assert.Equal(DiagnosticSeverity.Information, diag.Severity);
        Assert.Equal(DiagnosticIds.ReferenceTypeNotIndexed.ToString(), diag.Code?.String);
        Assert.Contains("Cannot verify", diag.Message.Text());
        Assert.DoesNotContain("No object with this name exists", diag.Message.Text());
    }

    // ── suppression, end to end ───────────────────────────────────────────────

    [Fact]
    public void OnIndexChanged_SuppressionDirective_SilencesTheDiagnostic()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri,
            $"-- aetswg:suppress {DiagnosticIds.UnresolvedReference} reason:: spawned at runtime\n" +
            """Find_First_Object("UNIT_MISSING")""");
        var index = IndexWithLuaRef(LuaUri, "UNIT_MISSING");

        indexService.Raise(index);

        Assert.Empty(Assert.Single(published).Diagnostics);
    }

    // The directive names one id; everything else it does not name stays visible.
    [Fact]
    public void OnIndexChanged_SuppressionOfAnotherId_LeavesTheDiagnosticAlone()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri,
            $"-- aetswg:suppress {DiagnosticIds.LuaEngineUpvalue}\n" +
            """Find_First_Object("UNIT_MISSING")""");
        var index = IndexWithLuaRef(LuaUri, "UNIT_MISSING");

        indexService.Raise(index);

        Assert.Single(Assert.Single(published).Diagnostics);
    }

    // The failure this prevents: a mistyped directive suppresses nothing and says nothing, so the
    // diagnostic just sits there and the user has no way to learn their comment is the problem.
    [Fact]
    public void OnIndexChanged_MistypedDirective_WarnsAndLeavesTheDiagnosticVisible()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri,
            "-- aetswg:suppress aetswg-1-21\n" +
            """Find_First_Object("UNIT_MISSING")""");
        var index = IndexWithLuaRef(LuaUri, "UNIT_MISSING");

        indexService.Raise(index);

        var diagnostics = Assert.Single(published).Diagnostics.ToList();
        var warning = Assert.Single(diagnostics,
            d => d.Code?.String == DiagnosticIds.SuppressionUnknownRule.ToString());

        Assert.Equal(DiagnosticSeverity.Warning, warning.Severity);
        Assert.Equal(0, warning.Range.Start.Line);
        Assert.Contains("aetswg-1-21", warning.Message.Text());

        // And the diagnostic the user was trying to silence is still there.
        Assert.Contains(diagnostics, d => d.Message.Text().Contains("UNIT_MISSING"));
    }

    // Suppression complaints go through the same filter as everything else, so a user who has
    // decided they do not want them can turn them off like any other group.
    [Fact]
    public void OnIndexChanged_SuppressionGroupSuppressed_SilencesTheWarningItself()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri,
            "-- aetswg:suppress-file aetswg-013-*\n" +
            "-- aetswg:suppress aetswg-1-21\n" +
            """Find_First_Object("UNIT_MISSING")""");

        indexService.Raise(IndexWithLuaRef(LuaUri, "UNIT_MISSING"));

        var diagnostics = Assert.Single(published).Diagnostics.ToList();

        Assert.DoesNotContain(diagnostics,
            d => d.Code?.String == DiagnosticIds.SuppressionUnknownRule.ToString());

        // Still only silencing what was asked for: the mistyped directive suppresses nothing, so
        // the reference error it named remains.
        Assert.Contains(diagnostics, d => d.Message.Text().Contains("UNIT_MISSING"));
    }

    [Fact]
    public void OnIndexChanged_ResolvedRef_NoDiagnostic()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, """Find_First_Object("UNIT_A")""");
        var symbol = new GameSymbol("UNIT_A", GameSymbolKind.XmlObject, null,
            new FileOrigin(XmlUri, 0, null), null);
        var index = IndexWithLuaRef(LuaUri, "UNIT_A", resolvedSymbol: symbol);

        indexService.Raise(index);

        Assert.Empty(Assert.Single(published).Diagnostics);
    }

    [Fact]
    public void OnIndexChanged_TypeMismatch_EmitsErrorDiagnostic()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, """Find_Player("UNIT_A")""");
        var symbol = new GameSymbol("UNIT_A", GameSymbolKind.XmlObject, "Unit",
            new FileOrigin(XmlUri, 0, null), null);
        var index = IndexWithLuaRef(LuaUri, "UNIT_A",
            "Faction", symbol);

        indexService.Raise(index);

        var diag = Assert.Single(Assert.Single(published).Diagnostics);
        Assert.Equal(DiagnosticSeverity.Error, diag.Severity);
        Assert.Contains("UNIT_A", diag.Message.Text());
        Assert.Contains("Faction", diag.Message.Text());
    }

    // The XML side reports a target of the wrong type as a type mismatch; a suppression of it has to
    // cover the same finding in a script.
    [Fact]
    public void OnIndexChanged_TypeMismatch_CarriesTheXmlSidesId()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, """Find_Player("UNIT_A")""");
        var symbol = new GameSymbol("UNIT_A", GameSymbolKind.XmlObject, "Unit",
            new FileOrigin(XmlUri, 0, null), null);
        var index = IndexWithLuaRef(LuaUri, "UNIT_A",
            "Faction", symbol);

        indexService.Raise(index);

        var diag = Assert.Single(Assert.Single(published).Diagnostics);
        Assert.Equal(DiagnosticIds.TypeMismatch.ToString(), diag.Code?.String);
    }

    [Fact]
    public void OnIndexChanged_TypeMismatch_GameObjectType_NoDiagnostic()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, """Spawn_Object("UNIT_A")""");
        var symbol = new GameSymbol("UNIT_A", GameSymbolKind.XmlObject, "Unit",
            new FileOrigin(XmlUri, 0, null), null);
        // GameObjectType is a wildcard - any XmlObject matches, no diagnostic expected.
        var index = IndexWithLuaRef(LuaUri, "UNIT_A", "GameObjectType", symbol);

        indexService.Raise(index);

        Assert.Empty(Assert.Single(published).Diagnostics);
    }

    [Fact]
    public void OnIndexChanged_ResolvedRef_MatchingType_NoDiagnostic()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, """Find_Player("REBEL")""");
        var symbol = new GameSymbol("REBEL", GameSymbolKind.XmlObject, "Faction",
            new FileOrigin(XmlUri, 0, null), null);
        var index = IndexWithLuaRef(LuaUri, "REBEL",
            "Faction", symbol);

        indexService.Raise(index);

        Assert.Empty(Assert.Single(published).Diagnostics);
    }

    [Fact]
    public void OnIndexChanged_DiagnosticRange_MatchesReference_LineAndColumn()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, """Find_First_Object("UNIT_MISSING")""");
        var index = IndexWithLuaRef(LuaUri, "UNIT_MISSING");

        indexService.Raise(index);

        var diag = Assert.Single(Assert.Single(published).Diagnostics);
        Assert.Equal(0, diag.Range.Start.Line);
        Assert.Equal(20, diag.Range.Start.Character);
        Assert.Equal(0, diag.Range.End.Line);
        Assert.Equal(20 + "UNIT_MISSING".Length, diag.Range.End.Character);
    }

    // ── syntax errors ────────────────────────────────────────────────────────

    [Fact]
    public void OnIndexChanged_LuaSyntaxError_EmitsErrorDiagnostic()
    {
        var (_, published, indexService, workspaceHost) = Build();
        // Incomplete function - a real Lua syntax error
        workspaceHost.With(LuaUri, "function Foo(");
        var doc = new DocumentIndex(LuaUri, 1, [], []);
        var index = new GameIndex(BaselineIndex.Empty,
            ImmutableDictionary<string, DocumentIndex>.Empty.Add(LuaUri, doc),
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty,
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty);

        indexService.Raise(index);

        var pub = Assert.Single(published);
        Assert.Contains(pub.Diagnostics, d => d.Severity == DiagnosticSeverity.Error);
    }

    [Fact]
    public void OnIndexChanged_ValidLua_NoSyntaxDiagnostics()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, "function Definitions() end");
        var index = new GameIndex(BaselineIndex.Empty,
            ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(LuaUri, new DocumentIndex(LuaUri, 1, [], [])),
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty,
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty);

        indexService.Raise(index);

        Assert.Empty(Assert.Single(published).Diagnostics);
    }

    // Loretta's ids are surfaced through our own scheme rather than raw, so a syntax error can be
    // named by a suppression like any other diagnostic. The number is preserved, so it still
    // identifies the exact Loretta diagnostic to anyone looking it up.
    [Fact]
    public void OnIndexChanged_LuaSyntaxError_DiagnosticCodeIsTheMappedDiagnosticId()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, "function Foo(");
        var index = new GameIndex(BaselineIndex.Empty,
            ImmutableDictionary<string, DocumentIndex>.Empty.Add(LuaUri, new DocumentIndex(LuaUri, 1, [], [])),
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty,
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty);

        indexService.Raise(index);

        var pub = Assert.Single(published);
        var errorDiags = pub.Diagnostics.Where(d => d.Severity == DiagnosticSeverity.Error).ToList();
        Assert.NotEmpty(errorDiags);
        Assert.All(errorDiags, d =>
        {
            Assert.True(DiagnosticId.TryParse(d.Code?.String, out var id),
                $"Code should be a diagnostic id, was: {d.Code}");
            Assert.Equal((int)DiagnosticGroup.Syntax, id.Group);
        });
    }

    // ── import (require) errors ───────────────────────────────────────────────

    [Fact]
    public void OnIndexChanged_MissingRequire_EmitsError()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, """require("MissingLib")""");

        var index = new GameIndex(
            BaselineIndex.Empty,
            ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(LuaUri, new DocumentIndex(LuaUri, 1, [], [])),
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty,
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty);

        indexService.Raise(index);

        var pub = Assert.Single(published);
        Assert.Contains(pub.Diagnostics,
            d => d.Severity == DiagnosticSeverity.Error && d.Message.Text().Contains("MissingLib"));
    }

    [Fact]
    public void OnIndexChanged_RequireResolved_NoImportError()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, """require("PGStateMachine")""");

        const string libUri = "file:///data/scripts/library/pgstatemachine.lua";
        var index = new GameIndex(
            BaselineIndex.Empty,
            ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(LuaUri, new DocumentIndex(LuaUri, 1, [], []))
                .Add(libUri, new DocumentIndex(libUri, 1, [], [])),
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty,
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty);

        indexService.Raise(index);

        // No import error; the unused-require hint (L-6) is acceptable.
        Assert.DoesNotContain(Assert.Single(published).Diagnostics,
            d => d.Severity == DiagnosticSeverity.Error);
    }

    // A global a file assigns is as much its definition as a function: a table of constants, a class.
    [Theory]
    [InlineData("Names = { \"a\" }", false)]
    [InlineData("function Init()\n  Names = {}\nend", false)]
    [InlineData("local Names = {}\nNames = nil", true)]
    [InlineData("Other = Names", true)]
    public void OnIndexChanged_RequiredFileAssignsAGlobal_IsUsedByAScriptNamingIt(string library, bool unused)
    {
        const string libUri = "file:///data/scripts/library/names.lua";
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, "require(\"names\")\nlocal first = Names[1]");
        workspaceHost.With(libUri, library);
        indexService.Raise(new GameIndex(
            BaselineIndex.Empty,
            ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(LuaUri, new DocumentIndex(LuaUri, 1, [], [], ["names"]))
                .Add(libUri, new DocumentIndex(libUri, 1, [], [])),
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty,
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty));

        var codes = Codes(published.Single(p => p.Uri.ToString() == LuaUri));
        Assert.Equal(unused, codes.Contains(DiagnosticIds.LuaUnusedRequire.ToString()));
    }

    // ── global-scope analysis (L-6) ──────────────────────────────────────────

    [Fact]
    public void OnIndexChanged_UsesGlobalFromUnrequiredFile_EmitsWarning()
    {
        const string libUri = "file:///data/scripts/library/statemachine.lua";
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, "RunStateMachine()");

        var sym = new GameSymbol("RunStateMachine", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(libUri, 0, null), null);
        var libDoc = new DocumentIndex(libUri, 1, [sym], []);
        var index = new GameIndex(
            BaselineIndex.Empty,
            ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(LuaUri, new DocumentIndex(LuaUri, 1, [], []))
                .Add(libUri, libDoc),
            GameIndex.Empty.WorkspaceDefinitions.Add("RunStateMachine", [sym]),
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty);

        indexService.Raise(index);

        var pub = Assert.Single(published);
        Assert.Contains(pub.Diagnostics,
            d => d.Severity == DiagnosticSeverity.Warning && d.Message.Text().Contains("RunStateMachine"));
    }

    // ── open/close lifecycle ──────────────────────────────────────────────────

    [Fact]
    public void OnIndexChanged_ClosedLuaFile_ClearsDiagnostics()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With(LuaUri, """Find_First_Object("MISSING")""");
        indexService.Raise(IndexWithLuaRef(LuaUri, "MISSING"));
        published.Clear();

        workspaceHost.Remove(LuaUri);
        indexService.Raise(GameIndex.Empty);

        var clear = Assert.Single(published);
        Assert.Equal(LuaUri, clear.Uri.ToString());
        Assert.Empty(clear.Diagnostics);
    }

    private sealed class CapturingLogger : ILogger<LuaDiagnosticsPublisher>
    {
        public List<string> Messages { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull
        {
            return null;
        }

        public bool IsEnabled(LogLevel logLevel)
        {
            return true;
        }

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter)
        {
            Messages.Add(formatter(state, exception));
        }
    }

    private sealed class FakeAnalyzer : ILuaAnalyzer
    {
        public bool IsRunning { get; set; }

        // The hover markdown the analyzer gives at a position.
        public Dictionary<Position, string> Hovers { get; } = [];

        public event Action<PublishDiagnosticsParams>? DiagnosticsPublished;

        public void DidOpen(string uri, string text, int version)
        {
        }

        public void DidChange(string uri, string text, int version)
        {
        }

        public Task<T?> RequestAsync<T>(string method, object parameters, CancellationToken ct) where T : class?
        {
            if (method != "textDocument/hover" || parameters is not HoverParams { Position: var at } ||
                !Hovers.TryGetValue(at, out var markdown)) return Task.FromResult<T?>(null);
            return Task.FromResult((T?)(object)new Hover
            {
                Contents = new MarkedStringsOrMarkupContent(new MarkupContent
                    { Kind = MarkupKind.Markdown, Value = markdown })
            });
        }

        public void DidClose(string uri)
        {
        }

        public void Raise(string uri, params Diagnostic[] diagnostics)
        {
            DiagnosticsPublished?.Invoke(new PublishDiagnosticsParams
            {
                Uri = DocumentUri.From(uri),
                Diagnostics = new Container<Diagnostic>(diagnostics)
            });
        }
    }

    private sealed class StubLocalisationIndex(params string[] keys) : ILocalisationIndex
    {
        public IEnumerable<string> Keys => keys;

        public bool ContainsKey(string key)
        {
            return keys.Contains(key, StringComparer.OrdinalIgnoreCase);
        }

        public string? GetValue(string key)
        {
            return ContainsKey(key) ? key : null;
        }
    }

    // ── fakes ────────────────────────────────────────────────────────────────
}