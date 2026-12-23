// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using Loretta.CodeAnalysis.Lua;
using Newtonsoft.Json.Linq;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Lua.Analysis;
using PG.StarWarsGame.LSP.Lua.Schema;

namespace PG.StarWarsGame.LSP.Lua.Tests.Analysis;

public sealed class LuaGlobalScopeAnalyzerTest
{
    private const string CurrentUri = "file:///mod/data/scripts/story/myscript.lua";
    private const string LibUri = "file:///mod/data/scripts/library/mylib.lua";
    private const string OtherUri = "file:///mod/data/scripts/miscellaneous/other.lua";

    private static readonly ILuaApiSchemaProvider EmptySchema =
        new LuaApiSchemaProvider([]);

    private static readonly ILuaApiSchemaProvider SchemaWithFindFirst =
        new LuaApiSchemaProvider([
            "---@param typeName string\n---@aetref XmlObject\nfunction Find_First_Object(typeName) end\n"
        ]);

    // Builds a GameIndex containing a "lib" document that exports the given global name.
    private static GameIndex IndexWithLibGlobal(string globalName, string libUri = LibUri)
    {
        var sym = new GameSymbol(globalName, GameSymbolKind.LuaGlobal, null,
            new FileOrigin(libUri, 0, null), null);
        var libDoc = new DocumentIndex(libUri, 1, [sym], []);

        return GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents.Add(libUri, libDoc),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions.Add(globalName, [sym])
        };
    }

    // Adds the current document to the index (needed for workspace URI resolution).
    private static GameIndex AddCurrentDoc(GameIndex index)
    {
        var doc = new DocumentIndex(CurrentUri, 1, [], []);
        return index with { Documents = index.Documents.Add(CurrentUri, doc) };
    }

    // ── no diagnostics baseline ──────────────────────────────────────────────

    [Fact]
    public void Analyze_EmptyDocument_NoDiagnostics()
    {
        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, "", GameIndex.Empty, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_OnlyLocalVars_NoDiagnostics()
    {
        const string text = """
                            local x = 1
                            local function Helper() return x end
                            """;
        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, GameIndex.Empty, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_StdlibIdentifiers_NoDiagnostics()
    {
        const string text = """
                            for k, v in pairs(t) do
                                print(k, v)
                            end
                            """;
        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, GameIndex.Empty, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_NameTheStubsDeclare_IsNeverAMissingRequire()
    {
        // The stubs say what the engine links (here: tostring). A library file that happens to
        // define the same name does not make the standard library something to require.
        var schema = new LuaApiSchemaProvider(["function tostring(v) end\n"]);
        var index = AddCurrentDoc(IndexWithLibGlobal("tostring"));
        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, "local s = tostring(1)", index, schema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_NameALibraryStubDocuments_IsStillAMissingRequire()
    {
        // The schema carries a stub per vanilla library for the documentation. The game binds
        // none of those names by itself - PGBase defines Sleep when a script requires it - so a
        // call without the require is as missing as it was before the stub existed.
        var schema = LuaApiSchemaProvider.FromFiles([
            new LuaStubFile("api.d.lua", "function Find_Player(name) end\n"),
            new LuaStubFile("pgbase.d.lua", "---@param time number\nfunction Sleep(time) end\n")
        ]);
        var index = AddCurrentDoc(IndexWithLibGlobal("Sleep", "file:///mod/data/scripts/library/pgbase.lua"));
        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, "Sleep(1)", index, schema,
            TestCatalogues.English);
        var diagnostic = Assert.Single(result);
        Assert.Contains("Sleep", diagnostic.Message.Text());
        Assert.Contains("not required", diagnostic.Message.Text());
        // An id like every other finding of ours, so it shows a code and can be suppressed.
        Assert.Equal(DiagnosticIds.LuaGlobalNotRequired.ToString(), diagnostic.Code?.String);
    }

    [Fact]
    public void Analyze_NameTheStubsDoNotDeclare_IsAnOrdinaryLibraryGlobal()
    {
        // Lua 5.1 names mean nothing by themselves: the engine links what the stubs declare, and
        // without a declaration `math` is whatever a library file makes it.
        var index = AddCurrentDoc(IndexWithLibGlobal("math"));
        var result =
            LuaGlobalScopeAnalyzer.Analyze(CurrentUri, "local x = math.floor(1.5)", index, EmptySchema,
                TestCatalogues.English);
        Assert.Single(result);
    }

    /// <summary>
    ///     A local <c>foo</c> is no <c>Foo</c>: Lua keeps the two apart, so the require <c>Foo</c> needs is still
    ///     missing. So is it beside the script's own global <c>foo</c>, which the index - built for XML, where
    ///     case does not count - files under the same key as the library's <c>Foo</c>.
    /// </summary>
    [Theory]
    [InlineData("local foo = 1\nFoo()", false)]
    [InlineData("function foo() end\nFoo()", true)]
    public void Analyze_ANameInAnotherCase_DoesNotHideAMissingRequire(string text, bool scriptDefinesFoo)
    {
        var index = AddCurrentDoc(IndexWithLibGlobal("Foo"));
        if (scriptDefinesFoo)
        {
            var own = new GameSymbol("foo", GameSymbolKind.LuaGlobal, null, new FileOrigin(CurrentUri, 0, null), null);
            index = index with
            {
                WorkspaceDefinitions = index.WorkspaceDefinitions.SetItem("Foo",
                    [.. index.WorkspaceDefinitions["Foo"], own])
            };
        }

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var missing = Assert.Single(result, d => d.Code?.String == DiagnosticIds.LuaGlobalNotRequired.ToString());
        Assert.Contains("'Foo'", missing.Message.Text());
    }

    [Fact]
    public void Analyze_EngineGlobal_IsSkipped_NoDiagnostic()
    {
        const string text = """Find_First_Object("UNIT_REBEL")""";
        var index = AddCurrentDoc(GameIndex.Empty);
        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, SchemaWithFindFirst,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_GlobalDefinedInSameFile_NoDiagnostic()
    {
        const string text = """
                            function MyHelper() end
                            MyHelper()
                            """;
        var sym = new GameSymbol("MyHelper", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(CurrentUri, 0, null), null);
        var doc = new DocumentIndex(CurrentUri, 1, [sym], []);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents.Add(CurrentUri, doc),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions.Add("MyHelper", [sym])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    // ── missing require ──────────────────────────────────────────────────────

    [Fact]
    public void Analyze_UsesGlobalFromOtherFile_NotRequired_EmitsWarning()
    {
        const string text = "MyHelper()";
        var index = AddCurrentDoc(IndexWithLibGlobal("MyHelper"));

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var diag = Assert.Single(result);
        Assert.Equal(DiagnosticSeverity.Warning, diag.Severity);
        Assert.Contains("MyHelper", diag.Message.Text());
    }

    [Fact]
    public void Analyze_UsesGlobalFromOtherFile_IsRequired_NoDiagnostic()
    {
        // require("mylib") resolves to LibUri
        const string text = """
                            require("mylib")
                            MyHelper()
                            """;
        var index = AddCurrentDoc(IndexWithLibGlobal("MyHelper"));

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_MissingRequire_MessageContainsDefiningFilename()
    {
        const string text = "MyHelper()";
        var index = AddCurrentDoc(IndexWithLibGlobal("MyHelper"));

        var diag = Assert.Single(LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English));

        Assert.Contains("mylib", diag.Message.Text(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Analyze_SameGlobalUsedMultipleTimes_OneWarningPerUniqueName()
    {
        const string text = """
                            MyHelper()
                            MyHelper()
                            MyHelper()
                            """;
        var index = AddCurrentDoc(IndexWithLibGlobal("MyHelper"));

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        // Only one warning for MyHelper even though called 3 times
        Assert.Single(result);
    }

    [Fact]
    public void Analyze_TwoMissingGlobalsFromDifferentSharedFiles_TwoWarnings()
    {
        // Both LibUri (library by path) and OtherUri (dependency - required by a third file)
        // are shared files. Globals from both should trigger missing-require warnings.
        const string requirer = "file:///mod/data/scripts/ai/plan_x.lua";
        const string text = """
                            HelperA()
                            HelperB()
                            """;
        var symA = new GameSymbol("HelperA", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(LibUri, 0, null), null);
        var symB = new GameSymbol("HelperB", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(OtherUri, 0, null), null);
        var libDoc = new DocumentIndex(LibUri, 1, [symA], []);
        var otherDoc = new DocumentIndex(OtherUri, 1, [symB], []);
        // plan_x.lua requires "other" -> makes OtherUri a Dependency (Tier 2)
        var requirerDoc = new DocumentIndex(requirer, 1, [], [], ImmutableArray.Create("other"));
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(LibUri, libDoc)
                .Add(OtherUri, otherDoc)
                .Add(requirer, requirerDoc),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions
                .Add("HelperA", [symA])
                .Add("HelperB", [symB])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        Assert.Equal(2, result.Count);
    }

    [Fact]
    public void Analyze_MissingRequire_DiagnosticRangeCoversIdentifier()
    {
        const string text = "MyHelper()";
        var index = AddCurrentDoc(IndexWithLibGlobal("MyHelper"));

        var diag = Assert.Single(LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English));

        // "MyHelper" starts at col 0 on line 0
        Assert.Equal(0, diag.Range.Start.Line);
        Assert.Equal(0, diag.Range.Start.Character);
        Assert.Equal(0, diag.Range.End.Line);
        Assert.Equal("MyHelper".Length, diag.Range.End.Character);
    }

    // ── unused require ───────────────────────────────────────────────────────

    [Fact]
    public void Analyze_RequiredFileExportsUsedGlobal_NoHint()
    {
        const string text = """
                            require("mylib")
                            MyHelper()
                            """;
        var index = AddCurrentDoc(IndexWithLibGlobal("MyHelper"));

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_RequiredFileExportsNoUsedGlobals_EmitsHint()
    {
        const string text = """require("mylib")""";
        var index = AddCurrentDoc(IndexWithLibGlobal("MyHelper"));

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var diag = Assert.Single(result);
        Assert.Equal(DiagnosticSeverity.Hint, diag.Severity);
        Assert.Equal(DiagnosticIds.LuaUnusedRequire.ToString(), diag.Code?.String);
        Assert.Contains("mylib", diag.Message.Text(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Analyze_RequiredFileHasNoExports_EmitsHint()
    {
        const string text = """require("mylib")""";
        // lib exists but has no LuaGlobal symbols
        var libDoc = new DocumentIndex(LibUri, 1, [], []);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(LibUri, libDoc)
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var diag = Assert.Single(result);
        Assert.Equal(DiagnosticSeverity.Hint, diag.Severity);
    }

    [Fact]
    public void Analyze_UnusedRequire_SaysSoInAScriptsWords()
    {
        const string text = """require("mylib")""";
        var index = AddCurrentDoc(IndexWithLibGlobal("MyHelper"));

        var diag = Assert.Single(LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English));

        Assert.Equal(
            "require(\"mylib\") is unused: No global the script uses needs it.", diag.Message.Text());
    }

    [Fact]
    public void Analyze_UnresolvedRequire_NoUnusedHint()
    {
        // require of a file that doesn't exist in workspace -> already flagged by LuaImportAnalyzer,
        // LuaGlobalScopeAnalyzer should not emit an additional unused-require hint.
        const string text = """require("nonexistent")""";
        var index = AddCurrentDoc(GameIndex.Empty);

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_DynamicRequire_NoUnusedHint()
    {
        const string text = "require(someVar)";
        var index = AddCurrentDoc(IndexWithLibGlobal("MyHelper"));

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    // ── transitive require (Bug A) ───────────────────────────────────────────

    [Fact]
    public void Analyze_TransitiveRequire_GlobalFromTransitiveDep_NoDiagnostic()
    {
        // A requires B (in text), B.RequireArgs = ["c"] (so B transitively requires C),
        // C defines Foo -> A calls Foo() -> no warning.
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string uriC = "file:///mod/data/scripts/library/c.lua";
        const string text = """
                            require("b")
                            Foo()
                            """;
        var symFoo = new GameSymbol("Foo", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(uriC, 0, null), null);
        var docB = new DocumentIndex(uriB, 1, [], [],
            ImmutableArray.Create("c"));
        var docC = new DocumentIndex(uriC, 1, [symFoo], []);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriB, docB)
                .Add(uriC, docC),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions.Add("Foo", [symFoo])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_TransitiveRequire_GlobalFromUnreachableSharedFile_EmitsWarning()
    {
        // A does NOT require anything; OtherUri is a Dependency (required by LibUri via "other").
        // A calls Foo() which is defined in OtherUri -> warning because OtherUri is shared but not required by A.
        const string text = "Foo()";
        var symFoo = new GameSymbol("Foo", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(OtherUri, 0, null), null);
        var docB = new DocumentIndex(LibUri, 1, [], [],
            ImmutableArray.Create("other")); // LibUri requires "other" -> OtherUri becomes Dependency
        var docC = new DocumentIndex(OtherUri, 1, [symFoo], []);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(LibUri, docB)
                .Add(OtherUri, docC),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions.Add("Foo", [symFoo])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Single(result);
        Assert.Equal(DiagnosticSeverity.Warning,
            result[0].Severity);
    }

    [Fact]
    public void Analyze_TransitiveRequire_Phase4_UsesDirectRequiresOnly()
    {
        // A requires B (direct). B requires C and exports no globals used by A.
        // The unused-require hint should appear for B (A doesn't use B's exports),
        // NOT be suppressed because B transitively depends on something else.
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string text = """require("b")""";
        var symFoo = new GameSymbol("Foo", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(uriB, 0, null), null);
        var docB = new DocumentIndex(uriB, 1, [symFoo], [],
            ImmutableArray.Create("c")); // B exports Foo, requires C
        var docC = new DocumentIndex(OtherUri, 1, [], []);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriB, docB)
                .Add(OtherUri, docC),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions.Add("Foo", [symFoo])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        // Unused-require hint for require("b") since Foo is not called
        var diag = Assert.Single(result);
        Assert.Equal(DiagnosticSeverity.Hint,
            diag.Severity);
    }

    // ── cyclic require detection (Feature C) ─────────────────────────────────

    [Fact]
    public void Analyze_DirectCycle_EmitsError()
    {
        // A requires B (in text), B.RequireArgs = ["a"] -> B transitively requires A back -> cycle.
        const string uriA = "file:///mod/data/scripts/library/a.lua";
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string text = """require("b")""";
        var docB = new DocumentIndex(uriB, 1, [], [],
            ImmutableArray.Create("a")); // B requires "a" -> resolves back to uriA
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(uriA, new DocumentIndex(uriA, 1, [], []))
                .Add(uriB, docB)
        };

        var result =
            LuaGlobalScopeAnalyzer.Analyze(uriA, text, index, EmptySchema, TestCatalogues.English);

        var errors = result.Where(d =>
            d.Severity == DiagnosticSeverity.Error).ToList();
        Assert.Single(errors);
        Assert.Contains("cyclic", errors[0].Message.Text(), StringComparison.OrdinalIgnoreCase);
        Assert.Equal(DiagnosticIds.LuaCyclicRequire.ToString(), errors[0].Code?.String);
    }

    [Fact]
    public void Analyze_IndirectCycle_EmitsError()
    {
        // A requires B (text), B.RequireArgs = ["c"], C.RequireArgs = ["a"] -> A->B->C->A cycle.
        const string uriA = "file:///mod/data/scripts/library/a.lua";
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string uriC = "file:///mod/data/scripts/library/c.lua";
        const string text = """require("b")""";
        var docB = new DocumentIndex(uriB, 1, [], [], ImmutableArray.Create("c"));
        var docC = new DocumentIndex(uriC, 1, [], [], ImmutableArray.Create("a"));
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(uriA, new DocumentIndex(uriA, 1, [], []))
                .Add(uriB, docB)
                .Add(uriC, docC)
        };

        var result =
            LuaGlobalScopeAnalyzer.Analyze(uriA, text, index, EmptySchema, TestCatalogues.English);

        var errors = result.Where(d =>
            d.Severity == DiagnosticSeverity.Error).ToList();
        Assert.Single(errors);
    }

    [Fact]
    public void Analyze_NoCycle_NoCyclicError()
    {
        const string text = """require("b")""";
        var docB = new DocumentIndex(LibUri, 1, [], [], ImmutableArray.Create("c"));
        var docC = new DocumentIndex(OtherUri, 1, [], []);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(LibUri, docB)
                .Add(OtherUri, docC)
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.DoesNotContain(result, d =>
            d.Severity == DiagnosticSeverity.Error);
    }

    [Fact]
    public void Analyze_UnresolvableRequire_NoCyclicError()
    {
        // Unresolvable require has resolvedUri = null; must not emit cyclic-require error.
        const string text = """require("nonexistent")""";
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.DoesNotContain(result, d =>
            d.Severity == DiagnosticSeverity.Error);
    }

    // ── own-file / local-scope false positives (Bug B) ───────────────────────

    [Fact]
    public void Analyze_OwnFileGlobal_SameNameInOtherFile_NoWarning()
    {
        // Current file declares State_Init; another file also declares it.
        // Calling State_Init in the current file must not warn.
        const string text = """
                            function State_Init() end
                            State_Init()
                            """;
        var symCurrent = new GameSymbol("State_Init", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(CurrentUri, 0, null), null);
        var symOther = new GameSymbol("State_Init", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(OtherUri, 0, null), null);
        var otherDoc = new DocumentIndex(OtherUri, 1, [symOther], []);
        var currentDoc = new DocumentIndex(CurrentUri, 1, [symCurrent], []);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, currentDoc)
                .Add(OtherUri, otherDoc),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions
                .Add("State_Init", [symCurrent, symOther])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_OwnFileGlobal_PassedAsValue_NoWarning()
    {
        // Passing a locally-declared function as a value (e.g. Define_State("x", State_Init))
        // must not warn even when another workspace file also declares State_Init.
        const string text = """
                            function State_Init() end
                            function Definitions()
                                local _ = State_Init
                            end
                            """;
        var symCurrent = new GameSymbol("State_Init", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(CurrentUri, 0, null), null);
        var symOther = new GameSymbol("State_Init", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(OtherUri, 0, null), null);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [symCurrent], []))
                .Add(OtherUri, new DocumentIndex(OtherUri, 1, [symOther], [])),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions
                .Add("State_Init", [symCurrent, symOther])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_LocalVariable_SameNameAsOtherFileGlobal_NoWarning()
    {
        const string text = """
                            local counter = 0
                            counter = counter + 1
                            """;
        var symOther = new GameSymbol("counter", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(OtherUri, 0, null), null);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(OtherUri, new DocumentIndex(OtherUri, 1, [symOther], [])),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions
                .Add("counter", [symOther])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_LocalFunction_SameNameAsOtherFileGlobal_NoWarning()
    {
        const string text = """
                            local function Helper() end
                            Helper()
                            """;
        var symOther = new GameSymbol("Helper", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(OtherUri, 0, null), null);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(OtherUri, new DocumentIndex(OtherUri, 1, [symOther], [])),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions
                .Add("Helper", [symOther])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    // A library's global that a script names for a value of its own (#556): once a library's table
    // or variable is a symbol, a loop variable or a script's own global of that name is no use of it.
    [Theory]
    [InlineData("for i, planet in pairs(list) do Use(planet) end")]
    [InlineData("for planet = 1, 3 do Use(planet) end")]
    [InlineData("function Evaluate()\n  planet = Target.Get_Game_Object()\n  return planet\nend")]
    [InlineData("Register(function(planet) return planet end)")]
    public void Analyze_ScriptBindsTheLibraryGlobalsNameItself_NoWarning(string text)
    {
        var index = AddCurrentDoc(IndexWithLibGlobal("planet"));

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        Assert.DoesNotContain(result, d => d.Code?.String == DiagnosticIds.LuaGlobalNotRequired.ToString());
    }

    [Fact]
    public void Analyze_ScriptReadsTheLibraryGlobal_StillWarns()
    {
        var index = AddCurrentDoc(IndexWithLibGlobal("planet"));

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, "function Evaluate()\n  return planet\nend", index,
            EmptySchema, TestCatalogues.English);

        Assert.Single(result, d => d.Code?.String == DiagnosticIds.LuaGlobalNotRequired.ToString());
    }

    [Fact]
    public void Analyze_FunctionParameter_SameNameAsOtherFileGlobal_NoWarning()
    {
        const string text = """
                            function Foo(counter)
                                return counter + 1
                            end
                            """;
        var symOther = new GameSymbol("counter", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(OtherUri, 0, null), null);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(OtherUri, new DocumentIndex(OtherUri, 1, [symOther], [])),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions
                .Add("counter", [symOther])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    // ── global override warning (Feature D) ─────────────────────────────────

    [Theory]
    [InlineData(GameSymbolKind.LuaGlobal)]
    [InlineData(GameSymbolKind.LuaVariable)]
    public void Analyze_DirectlyRequiredFile_GlobalRedeclared_EmitsOverrideWarning(GameSymbolKind kind)
    {
        const string text = """
                            require("mylib")
                            function Foo() end
                            """;
        var sym = new GameSymbol("Foo", kind, null,
            new FileOrigin(LibUri, 0, null), null);
        var index = ProjectSetup.Index(new DocumentIndex(CurrentUri, 1, [], []),
            new DocumentIndex(LibUri, 1, [sym], []));

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var overrideWarnings = result.Where(d =>
            d.Severity == DiagnosticSeverity.Warning &&
            d.Message.Text().Contains("overrides", StringComparison.OrdinalIgnoreCase)).ToList();
        var warning = Assert.Single(overrideWarnings);
        Assert.Contains("Foo", warning.Message.Text());
        Assert.Equal(DiagnosticIds.LuaRequiredGlobalOverridden.ToString(), warning.Code?.String);
    }

    [Fact]
    public void Analyze_TransitivelyRequiredFile_GlobalRedeclared_EmitsOverrideWarning()
    {
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string uriC = "file:///mod/data/scripts/library/c.lua";
        const string text = """
                            require("b")
                            function Foo() end
                            """;
        var sym = new GameSymbol("Foo", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(uriC, 0, null), null);
        var docB = new DocumentIndex(uriB, 1, [], [], ImmutableArray.Create("c"));
        var docC = new DocumentIndex(uriC, 1, [sym], []);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriB, docB)
                .Add(uriC, docC),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions.Add("Foo", [sym])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var overrideWarnings = result.Where(d =>
            d.Severity == DiagnosticSeverity.Warning &&
            d.Message.Text().Contains("overrides", StringComparison.OrdinalIgnoreCase)).ToList();
        Assert.Single(overrideWarnings);
    }

    [Fact]
    public void Analyze_OverrideAnnotation_SuppressesOverrideWarning()
    {
        const string text = """
                            require("mylib")
                            ---@Override
                            function Foo() end
                            """;
        var sym = new GameSymbol("Foo", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(LibUri, 0, null), null);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(LibUri, new DocumentIndex(LibUri, 1, [sym], [])),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions.Add("Foo", [sym])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        Assert.DoesNotContain(result, d =>
            d.Severity == DiagnosticSeverity.Warning &&
            d.Message.Text().Contains("overrides", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Analyze_DeclaredGlobal_NotInRequiredFile_NoOverrideWarning()
    {
        const string text = """
                            require("mylib")
                            function Foo() end
                            """;
        var sym = new GameSymbol("Bar", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(LibUri, 0, null), null);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(LibUri, new DocumentIndex(LibUri, 1, [sym], [])),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions.Add("Bar", [sym])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        Assert.DoesNotContain(result, d =>
            d.Message.Text().Contains("overrides", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Analyze_OverrideWarning_RangeCoversNameToken()
    {
        // Line 0: require("mylib")
        // Line 1: function Foo() end  <- Foo starts at col 9
        const string text = """
                            require("mylib")
                            function Foo() end
                            """;
        var sym = new GameSymbol("Foo", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(LibUri, 0, null), null);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(LibUri, new DocumentIndex(LibUri, 1, [sym], [])),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions.Add("Foo", [sym])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var warning = result.Single(d =>
            d.Severity == DiagnosticSeverity.Warning &&
            d.Message.Text().Contains("overrides", StringComparison.OrdinalIgnoreCase));
        Assert.Equal(1, warning.Range.Start.Line);
        Assert.Equal(9, warning.Range.Start.Character); // after "function "
    }

    // ── redundant require (Feature E) ───────────────────────────────────────

    [Fact]
    public void Analyze_RequiredFile_AlreadyTransitivelyRequired_EmitsRedundantWarning()
    {
        // A requires both B and C; B transitively requires C -> require("c") is redundant.
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string uriC = "file:///mod/data/scripts/library/c.lua";
        const string text = """
                            require("b")
                            require("c")
                            """;
        var docB = new DocumentIndex(uriB, 1, [], [], ImmutableArray.Create("c"));
        var docC = new DocumentIndex(uriC, 1, [], []);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriB, docB)
                .Add(uriC, docC)
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var redundant = result.Where(d =>
            d.Severity == DiagnosticSeverity.Warning &&
            d.Message.Text().Contains("redundant", StringComparison.OrdinalIgnoreCase)).ToList();
        Assert.Single(redundant);
        Assert.Equal("require(\"c\") is redundant - require(\"b\") already loads it.", redundant[0].Message.Text());
    }

    [Fact]
    public void Analyze_RequiredFiles_NoTransitiveOverlap_NoRedundantWarning()
    {
        // A requires B and C; neither requires the other -> no redundant.
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string uriC = "file:///mod/data/scripts/library/c.lua";
        const string text = """
                            require("b")
                            require("c")
                            """;
        var docB = new DocumentIndex(uriB, 1, [], []);
        var docC = new DocumentIndex(uriC, 1, [], []);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriB, docB)
                .Add(uriC, docC)
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        Assert.DoesNotContain(result, d =>
            d.Message.Text().Contains("redundant", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Analyze_SingleRequire_NoRedundantWarning()
    {
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string text = """require("b")""";
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriB, new DocumentIndex(uriB, 1, [], []))
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        Assert.DoesNotContain(result, d =>
            d.Message.Text().Contains("redundant", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Analyze_RedundantRequire_MessageMentionsCoveringModule()
    {
        // A requires PGStateMachine and PGBase; PGStateMachine.RequireArgs=["pgbase"].
        const string uriSm = "file:///mod/data/scripts/library/pgstatemachine.lua";
        const string uriBase = "file:///mod/data/scripts/library/pgbase.lua";
        const string text = """
                            require("PGStateMachine")
                            require("PGBase")
                            """;
        var docSm = new DocumentIndex(uriSm, 1, [], [], ImmutableArray.Create("PGBase"));
        var docBase = new DocumentIndex(uriBase, 1, [], []);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriSm, docSm)
                .Add(uriBase, docBase)
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var redundant = result.Single(d =>
            d.Message.Text().Contains("redundant", StringComparison.OrdinalIgnoreCase));
        Assert.Contains("PGBase", redundant.Message.Text(), StringComparison.OrdinalIgnoreCase);
        Assert.Contains("PGStateMachine", redundant.Message.Text(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Analyze_DeepTransitiveRedundant_EmitsWarning()
    {
        // A requires B and D; B->C->D (deep chain) -> require("d") is redundant.
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string uriC = "file:///mod/data/scripts/library/c.lua";
        const string uriD = "file:///mod/data/scripts/library/d.lua";
        const string text = """
                            require("b")
                            require("d")
                            """;
        var docB = new DocumentIndex(uriB, 1, [], [], ImmutableArray.Create("c"));
        var docC = new DocumentIndex(uriC, 1, [], [], ImmutableArray.Create("d"));
        var docD = new DocumentIndex(uriD, 1, [], []);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriB, docB)
                .Add(uriC, docC)
                .Add(uriD, docD)
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var redundant = result.Where(d =>
            d.Message.Text().Contains("redundant", StringComparison.OrdinalIgnoreCase)).ToList();
        Assert.Single(redundant);
        Assert.Contains("\"d\"", redundant[0].Message.Text());
    }

    // ── duplicate require (Phase 8) ───────────────────────────────────────────

    [Fact]
    public void Analyze_SameRequireTwice_EmitsDuplicateWarningOnSecond()
    {
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string text = "require(\"b\")\nrequire(\"b\")";
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriB, new DocumentIndex(uriB, 1, [], []))
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var dups = result.Where(d => d.Message.Text().Contains("duplicate", StringComparison.OrdinalIgnoreCase))
            .ToList();
        Assert.Single(dups);
        Assert.Equal(DiagnosticSeverity.Warning, dups[0].Severity);
        Assert.Equal(1, dups[0].Range.Start.Line); // second require is on line 1
    }

    [Fact]
    public void Analyze_SameRequireThreeTimes_EmitsTwoDuplicateWarnings()
    {
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string text = "require(\"b\")\nrequire(\"b\")\nrequire(\"b\")";
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriB, new DocumentIndex(uriB, 1, [], []))
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var dups = result.Where(d => d.Message.Text().Contains("duplicate", StringComparison.OrdinalIgnoreCase))
            .ToList();
        Assert.Equal(2, dups.Count);
    }

    [Fact]
    public void Analyze_SingleRequire_NoDuplicateWarning()
    {
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string text = "require(\"b\")";
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriB, new DocumentIndex(uriB, 1, [], []))
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        Assert.DoesNotContain(result, d => d.Message.Text().Contains("duplicate", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Analyze_DifferentRequires_NoDuplicateWarning()
    {
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string uriC = "file:///mod/data/scripts/library/c.lua";
        const string text = "require(\"b\")\nrequire(\"c\")";
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriB, new DocumentIndex(uriB, 1, [], []))
                .Add(uriC, new DocumentIndex(uriC, 1, [], []))
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        Assert.DoesNotContain(result, d => d.Message.Text().Contains("duplicate", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Analyze_UnresolvableRequireDuplicated_EmitsDuplicateWarning()
    {
        // Even when the module cannot be resolved, two identical require calls are still duplicates.
        const string text = "require(\"unknown_lib\")\nrequire(\"unknown_lib\")";
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var dups = result.Where(d => d.Message.Text().Contains("duplicate", StringComparison.OrdinalIgnoreCase))
            .ToList();
        Assert.Single(dups);
    }

    [Fact]
    public void Analyze_DuplicateRequire_DiagnosticCodeIsDuplicateRequire()
    {
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string text = "require(\"b\")\nrequire(\"b\")";
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriB, new DocumentIndex(uriB, 1, [], []))
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var dup = result.Single(d => d.Message.Text().Contains("duplicate", StringComparison.OrdinalIgnoreCase));
        Assert.True(dup.Code?.IsString == true);
        Assert.Equal(DiagnosticIds.LuaDuplicateRequire.ToString(), dup.Code?.String);
    }

    [Fact]
    public void Analyze_DuplicateRequire_MessageMentionsOriginalLineNumber()
    {
        const string uriB = "file:///mod/data/scripts/library/b.lua";
        const string text = "require(\"b\")\nrequire(\"b\")";
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(uriB, new DocumentIndex(uriB, 1, [], []))
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var dup = result.Single(d => d.Message.Text().Contains("duplicate", StringComparison.OrdinalIgnoreCase));
        // Original is on line 0 (0-indexed) = line 1 for human display.
        Assert.Contains("line 1", dup.Message.Text(), StringComparison.OrdinalIgnoreCase);
    }

    // ── sandbox isolation (Tier 3 standalones invisible to other files) ───────

    [Fact]
    public void Analyze_GlobalInStandaloneFile_NotRequiredAnywhere_NoDiagnostic()
    {
        // PlanB is standalone (nobody requires it). CurrentUri uses "Definitions" which happens
        // to be defined in PlanB, but CurrentUri also defines its own Definitions.
        // After sandbox isolation: PlanB's global is invisible -> no missing-require warning.
        const string planB = "file:///mod/data/scripts/ai/plan_b.lua";
        const string text = """
                            function Definitions() end
                            Definitions()
                            """;
        var symCurrent = new GameSymbol("Definitions", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(CurrentUri, 0, null), null);
        var symOther = new GameSymbol("Definitions", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(planB, 0, null), null);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [symCurrent], []))
                .Add(planB, new DocumentIndex(planB, 1, [symOther], [])),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions
                .Add("Definitions", [symCurrent, symOther])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_StandaloneGlobalUsedByAnotherStandalone_NoDiagnostic()
    {
        // PlanB defines UniqueHelper(). CurrentUri calls UniqueHelper() but doesn't define it.
        // PlanB is standalone (nobody requires it) -> UniqueHelper is invisible -> no warning.
        const string planB = "file:///mod/data/scripts/ai/plan_b.lua";
        const string text = "UniqueHelper()";
        var sym = new GameSymbol("UniqueHelper", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(planB, 0, null), null);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(planB, new DocumentIndex(planB, 1, [sym], [])),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions.Add("UniqueHelper", [sym])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    [Fact]
    public void Analyze_LibraryGlobalUsedByStandalone_NotRequired_EmitsWarning()
    {
        // Library files (Tier 1) are always shared - their globals ARE visible and trigger warnings.
        const string text = "LibHelper()";
        var index = AddCurrentDoc(IndexWithLibGlobal("LibHelper"));

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var diag = Assert.Single(result);
        Assert.Equal(DiagnosticSeverity.Warning, diag.Severity);
        Assert.Contains("LibHelper", diag.Message.Text());
    }

    [Fact]
    public void Analyze_DependencyGlobalUsedByStandalone_NotRequired_EmitsWarning()
    {
        // Dependency files (Tier 2: required by some other file) are shared - their globals trigger warnings.
        const string depUri = "file:///mod/data/scripts/library/pgstatemachine.lua";
        const string requirer = "file:///mod/data/scripts/ai/plan_x.lua";
        const string text = "StateMachineInit()";
        var sym = new GameSymbol("StateMachineInit", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(depUri, 0, null), null);
        // plan_x requires pgstatemachine -> depUri becomes Dependency (Tier 2)
        var requirerDoc = new DocumentIndex(requirer, 1, [], [], ImmutableArray.Create("pgstatemachine"));
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(depUri, new DocumentIndex(depUri, 1, [sym], []))
                .Add(requirer, requirerDoc),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions.Add("StateMachineInit", [sym])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);

        var diag = Assert.Single(result);
        Assert.Equal(DiagnosticSeverity.Warning, diag.Severity);
        Assert.Contains("StateMachineInit", diag.Message.Text());
    }

    [Fact]
    public void Analyze_MultipleFilesDefineGlobal_AtLeastOneRequired_NoDiagnostic()
    {
        // HelperA is defined in both LibUri AND OtherUri; current file requires "mylib" (LibUri).
        // Since at least one defining URI is in the require closure, no warning.
        const string text = """
                            require("mylib")
                            HelperA()
                            """;
        var symA = new GameSymbol("HelperA", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(LibUri, 0, null), null);
        var symB = new GameSymbol("HelperA", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(OtherUri, 0, null), null);
        var libDoc = new DocumentIndex(LibUri, 1, [symA], []);
        // Make OtherUri a dependency so it's in the shared set
        const string requirer = "file:///mod/data/scripts/ai/plan_x.lua";
        var otherDoc = new DocumentIndex(OtherUri, 1, [symB], []);
        var requirerDoc = new DocumentIndex(requirer, 1, [], [], ImmutableArray.Create("other"));
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(LibUri, libDoc)
                .Add(OtherUri, otherDoc)
                .Add(requirer, requirerDoc),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions
                .Add("HelperA", [symA, symB])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index, EmptySchema,
            TestCatalogues.English);
        Assert.Empty(result);
    }

    // A library runs in the state of each script requiring it, so a hook it calls is in scope
    // wherever a requiring state defines it (measured on FoC: PGBaseDefinitions calls Definitions(),
    // which GalacticHeroFreeStore defines - itself required by GalacticFreeStore, hence shared).
    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public void Analyze_ALibrarysHook_IsInScopeWhereARequiringStateDefinesIt(bool definerRequiresLibrary,
        bool warns)
    {
        const string library = "file:///mod/data/scripts/library/pgbasedefinitions.lua";
        const string definer = "file:///mod/data/scripts/freestore/galacticherofreestore.lua";
        const string requirer = "file:///mod/data/scripts/freestore/galacticfreestore.lua";
        const string elsewhere = "file:///mod/data/scripts/ai/plan_x.lua";
        var sym = new GameSymbol("Definitions", GameSymbolKind.LuaGlobal, null, new FileOrigin(definer, 0, null),
            null);
        var index = GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(library, new DocumentIndex(library, 1, [], []))
                .Add(definer, new DocumentIndex(definer, 1, [sym], [],
                    definerRequiresLibrary ? ImmutableArray.Create("pgbasedefinitions") : []))
                .Add(requirer, new DocumentIndex(requirer, 1, [], [], ImmutableArray.Create("galacticherofreestore")))
                .Add(elsewhere, new DocumentIndex(elsewhere, 1, [], [], ImmutableArray.Create("pgbasedefinitions"))),
            WorkspaceDefinitions = GameIndex.Empty.WorkspaceDefinitions.Add("Definitions", [sym])
        };

        var result = LuaGlobalScopeAnalyzer.Analyze(library, "Definitions()", index,
            EmptySchema, TestCatalogues.English);

        Assert.Equal(warns, result.Any(d => d.Message.Text().Contains("Definitions")));
    }

    // The usual holder is a script of its own, not a shared file: vanilla's PGStateMachine calls
    // Definitions(), which DarthVader and every other requiring script defines, while an unrelated
    // shared file (GalacticHeroFreeStore, which never requires the state machine) defines one too.
    [Theory]
    [InlineData(true, GameSymbolKind.LuaGlobal, false)]
    [InlineData(true, GameSymbolKind.LuaVariable, false)]
    [InlineData(false, GameSymbolKind.LuaGlobal, true)]
    public void Analyze_ALibrarysHook_IsInScopeWhereARequiringScriptDefinesIt(bool scriptDefinesIt,
        GameSymbolKind kind, bool warns)
    {
        const string library = "file:///mod/data/scripts/library/pgstatemachine.lua";
        const string script = "file:///mod/data/scripts/gameobject/darthvader.lua";
        const string unrelated = "file:///mod/data/scripts/freestore/galacticherofreestore.lua";
        const string itsRequirer = "file:///mod/data/scripts/freestore/galacticfreestore.lua";
        var shared = new GameSymbol("Definitions", GameSymbolKind.LuaGlobal, null,
            new FileOrigin(unrelated, 0, null), null);
        var own = new GameSymbol("Definitions", kind, null, new FileOrigin(script, 0, null), null);
        var index = ProjectSetup.Index(new DocumentIndex(library, 1, [], []),
            new DocumentIndex(script, 1, scriptDefinesIt ? [own] : [], [], ["pgstatemachine"]),
            new DocumentIndex(unrelated, 1, [shared], []),
            new DocumentIndex(itsRequirer, 1, [], [], ["galacticherofreestore"]));

        var result = LuaGlobalScopeAnalyzer.Analyze(library, "Definitions()", index,
            EmptySchema, TestCatalogues.English);

        Assert.Equal(warns, result.Any(d => d.Message.Text().Contains("Definitions")));
    }

    // ── one file required under two spellings ────────────────────────────────

    private const string EventsUri = "file:///mod/data/scripts/library/pgevents.lua";
    private const string CommandsUri = "file:///mod/data/scripts/library/pgcommands.lua";

    private static GameIndex IndexWithEventsRequiring(string commandsSpelling)
    {
        return GameIndex.Empty with
        {
            Documents = GameIndex.Empty.Documents
                .Add(CurrentUri, new DocumentIndex(CurrentUri, 1, [], []))
                .Add(EventsUri, new DocumentIndex(EventsUri, 1, [], [], ImmutableArray.Create(commandsSpelling)))
                .Add(CommandsUri, new DocumentIndex(CommandsUri, 1, [], []))
        };
    }

    // Measured: _LOADED is keyed by the name as written and the file is found without regard to
    // case, so a second spelling runs the file again - the shipped intervention scripts do it with
    // PGCommands and pgcommands.
    [Fact]
    public void Analyze_AFileRequiredUnderTwoSpellings_IsReportedOnTheScriptsOwnRequire()
    {
        const string text = """
                            require("pgevents")
                            require("pgcommands")
                            """;

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, IndexWithEventsRequiring("PGCommands"),
            EmptySchema, TestCatalogues.English);

        var twice = Assert.Single(result,
            d => d.Code?.String == DiagnosticIds.LuaRequiredUnderTwoSpellings.ToString());
        Assert.Equal(1, twice.Range.Start.Line);
        Assert.Equal(DiagnosticSeverity.Warning, twice.Severity);
        Assert.Contains("'PGCommands'", twice.Message.Text());
    }

    [Fact]
    public void Analyze_AFileRequiredUnderOneSpelling_IsNotReported()
    {
        const string text = """
                            require("pgevents")
                            require("PGCommands")
                            """;

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, IndexWithEventsRequiring("PGCommands"),
            EmptySchema, TestCatalogues.English);

        Assert.DoesNotContain(result,
            d => d.Code?.String == DiagnosticIds.LuaRequiredUnderTwoSpellings.ToString());
    }

    [Fact]
    public void Analyze_TwoSpellingsInTheSameScript_AreEachReported()
    {
        const string text = """
                            require("PGCommands")
                            require("pgcommands")
                            """;

        var result = LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, IndexWithEventsRequiring("x"),
            EmptySchema, TestCatalogues.English);

        Assert.Equal(2, result.Count(d => d.Code?.String == DiagnosticIds.LuaRequiredUnderTwoSpellings.ToString()));
    }

    // ── a require only another require's files answer for (#557) ────────────

    private const string BaseUri = "file:///mod/data/scripts/library/aetbase.lua";
    private const string UtilUri = "file:///mod/data/scripts/library/util/aetutil.lua";
    private const string SecondUtilUri = "file:///mod/data/scripts/library/util/aetsecond.lua";

    // Base defines Helper. Util defines the table AetUtil and requires base, as does a second utility.
    private static GameIndex IndexWithUtilOverBase(params DocumentIndex[] more)
    {
        var helper = new GameSymbol("Helper", GameSymbolKind.LuaGlobal, null, new FileOrigin(BaseUri, 0, null), null);
        var util = new GameSymbol("AetUtil", GameSymbolKind.LuaVariable, null, new FileOrigin(UtilUri, 0, null), null);
        return ProjectSetup.Index([
            new DocumentIndex(CurrentUri, 1, [], []),
            new DocumentIndex(BaseUri, 1, [helper], []),
            new DocumentIndex(UtilUri, 1, [util], [], ["aetbase"]),
            new DocumentIndex(SecondUtilUri, 1, [], [], ["aetbase"]),
            .. more
        ]);
    }

    private static IReadOnlyList<Diagnostic> AnalyzeOverBase(string text, GameIndex? index = null)
    {
        return LuaGlobalScopeAnalyzer.Analyze(CurrentUri, text, index ?? IndexWithUtilOverBase(), EmptySchema,
            TestCatalogues.English);
    }

    /// <summary>With the text of the files the scripts require, as the server reads them.</summary>
    private static IReadOnlyList<Diagnostic> AnalyzeOverBase(string text, params (string Uri, string Text)[] files)
    {
        var trees = files.ToDictionary(f => f.Uri, f => LuaSyntaxTree.ParseText(f.Text));
        return LuaGlobalScopeAnalyzer.Analyze(CurrentUri, LuaSyntaxTree.ParseText(text), IndexWithUtilOverBase(),
            EmptySchema, trees.GetValueOrDefault, TestCatalogues.English, AssetNameTable.Empty);
    }

    [Fact]
    public void Analyze_LibraryWhoseNamesTheScriptRequiresDirectly_IsUnused()
    {
        const string text = """
                            require("aetbase")
                            require("util/aetutil")
                            Helper()
                            """;

        var result = AnalyzeOverBase(text);

        var unused = Assert.Single(result);
        Assert.Equal(DiagnosticIds.LuaUnusedRequire.ToString(), unused.Code?.String);
        Assert.Equal(1, unused.Range.Start.Line);
        Assert.Contains("util/aetutil", unused.Message.Text());
    }

    [Fact]
    public void Analyze_UnusedLibrary_DoesNotMakeTheDirectRequireRedundant()
    {
        const string text = """
                            require("aetbase")
                            require("util/aetutil")
                            Helper()
                            """;

        var result = AnalyzeOverBase(text);

        Assert.DoesNotContain(result, d => d.Code?.String == DiagnosticIds.LuaRedundantRequire.ToString());
    }

    [Fact]
    public void Analyze_NameReachedOnlyThroughALibrary_KeepsItsRequire()
    {
        const string text = """
                            require("util/aetutil")
                            Helper()
                            """;

        Assert.Empty(AnalyzeOverBase(text));
    }

    [Fact]
    public void Analyze_NameReachedAsCloselyThroughTwoLibraries_KeepsBoth()
    {
        const string text = """
                            require("util/aetutil")
                            require("util/aetsecond")
                            Helper()
                            """;

        Assert.DoesNotContain(AnalyzeOverBase(text),
            d => d.Code?.String == DiagnosticIds.LuaUnusedRequire.ToString());
    }

    [Fact]
    public void Analyze_UsedLibrary_StillMakesTheDirectRequireRedundant()
    {
        const string text = """
                            require("aetbase")
                            require("util/aetutil")
                            AetUtil.Do_Thing()
                            """;

        var result = AnalyzeOverBase(text);

        var redundant = Assert.Single(result, d => d.Code?.String == DiagnosticIds.LuaRedundantRequire.ToString());
        Assert.Equal(0, redundant.Range.Start.Line);
    }

    [Fact]
    public void Analyze_UnusedRequire_IsMarkedUnnecessary()
    {
        const string text = """
                            require("aetbase")
                            local x = 1
                            """;

        var unused = Assert.Single(AnalyzeOverBase(text));
        Assert.Equal([DiagnosticTag.Unnecessary], unused.Tags!);
    }

    // The base file's value is read off its parse too, at the distance the require reaches it.
    [Theory]
    [InlineData("Helper = {}")]
    [InlineData("function Init()\n  Helper = {}\nend")]
    public void Analyze_LibraryOverABaseAssigningTheName_IsUnusedBesideTheDirectRequire(string baseText)
    {
        const string text = """
                            require("aetbase")
                            require("util/aetutil")
                            Helper.Run()
                            """;

        var unused = Assert.Single(AnalyzeOverBase(text, (BaseUri, baseText), (UtilUri, "AetUtil = {}")));

        Assert.Equal(DiagnosticIds.LuaUnusedRequire.ToString(), unused.Code?.String);
        Assert.Equal(1, unused.Range.Start.Line);
    }

    [Fact]
    public void Analyze_LibraryAssigningTheNameInAFunction_IsUsedBesideTheDirectRequire()
    {
        const string text = """
                            require("aetbase")
                            require("util/aetutil")
                            Names.Run()
                            """;

        var unused = Assert.Single(AnalyzeOverBase(text, (UtilUri, "function Init()\n  Names = {}\nend")),
            d => d.Code?.String == DiagnosticIds.LuaUnusedRequire.ToString());

        Assert.Equal(0, unused.Range.Start.Line);
    }

    [Fact]
    public void Analyze_NamesDifferingInCaseOnly_AreEachBroughtByTheirOwnRequire()
    {
        const string thirdUri = "file:///mod/data/scripts/library/util/aetthird.lua";
        var lower = new GameSymbol("helper", GameSymbolKind.LuaGlobal, null, new FileOrigin(thirdUri, 0, null), null);
        const string text = """
                            require("util/aetthird")
                            require("util/aetutil")
                            helper()
                            Helper()
                            """;

        var result = AnalyzeOverBase(text, IndexWithUtilOverBase(new DocumentIndex(thirdUri, 1, [lower], [])));

        Assert.DoesNotContain(result, d => d.Code?.String == DiagnosticIds.LuaUnusedRequire.ToString());
    }

    // ── a require for what the game calls by name ────────────────────────────

    private static readonly ILuaApiSchemaProvider SchemaWithEntryPoints = new LuaApiSchemaProvider([],
    [
        new LuaEntryPoint("Story_Event_Trigger", LuaEntryPointCaller.ENGINE, [], ["story"], ""),
        new LuaEntryPoint("Default_Target_In_Range", LuaEntryPointCaller.ENGINE, [], ["plan"], ""),
        new LuaEntryPoint("Story_Mode_Service", LuaEntryPointCaller.LIBRARY, ["PGStateMachine"], ["story"], "")
    ]);

    // The game calls the story library's trigger in every story script, named there or not; a script of
    // another kind, or one with a trigger of its own, needs nothing from it.
    [Theory]
    [InlineData("story/mission.lua", "Story_Event_Trigger", "", false)]
    [InlineData("gameobject/unit.lua", "Story_Event_Trigger", "", true)]
    [InlineData("story/mission.lua", "Story_Event_Trigger", "function Story_Event_Trigger(name) end", true)]
    [InlineData("story/mission.lua", "Story_Mode_Service", "", true)]
    [InlineData("ai/plan.lua", "Default_Target_In_Range", "", false)]
    [InlineData("interventions/plan.lua", "Default_Target_In_Range", "", false)]
    [InlineData("library/other.lua", "Default_Target_In_Range", "", false)]
    public void Analyze_LibraryDefiningWhatTheGameCalls_IsUsedByAScriptOfItsKind(string script, string name,
        string body, bool unused)
    {
        var uri = "file:///mod/data/scripts/" + script;
        var index = IndexWithLibGlobal(name);
        index = index with { Documents = index.Documents.Add(uri, new DocumentIndex(uri, 1, [], [])) };

        var result = LuaGlobalScopeAnalyzer.Analyze(uri, "require(\"mylib\")\n" + body, index,
            SchemaWithEntryPoints, TestCatalogues.English);

        Assert.Equal(unused, result.Any(d => d.Code?.String == DiagnosticIds.LuaUnusedRequire.ToString()));
    }

    // ── a require whose value the script uses ────────────────────────────────

    // Removing the require would take the value with it, whatever the file defines.
    [Theory]
    [InlineData("local util = require(\"util/aetutil\")\nUse(util)")]
    [InlineData("Util = require(\"util/aetutil\")")]
    [InlineData("return require(\"util/aetutil\")")]
    [InlineData("Use(require(\"util/aetutil\"))")]
    public void Analyze_RequireWhoseValueIsUsed_IsNotUnused(string text)
    {
        Assert.DoesNotContain(AnalyzeOverBase(text),
            d => d.Code?.String == DiagnosticIds.LuaUnusedRequire.ToString());
    }

    [Fact]
    public void Analyze_RequireWhoseValueIsUsed_IsNotRedundant()
    {
        const string text = """
                            local base = require("aetbase")
                            require("util/aetutil")
                            AetUtil.Do_Thing(base)
                            """;

        Assert.DoesNotContain(AnalyzeOverBase(text),
            d => d.Code?.String == DiagnosticIds.LuaRedundantRequire.ToString());
    }

    [Fact]
    public void Analyze_RequireWhoseValueIsUsed_CoversTheFilesItLoads()
    {
        const string text = """
                            require("aetbase")
                            local util = require("util/aetutil")
                            Helper(util)
                            """;

        var redundant = Assert.Single(AnalyzeOverBase(text));

        Assert.Equal(DiagnosticIds.LuaRedundantRequire.ToString(), redundant.Code?.String);
        Assert.Equal(0, redundant.Range.Start.Line);
    }

    [Theory]
    [InlineData("require(\"aetbase\")\nlocal base = require(\"aetbase\")\nHelper(base)", null)]
    [InlineData("local base = require(\"aetbase\")\nrequire(\"aetbase\")\nHelper(base)", 1)]
    public void Analyze_DuplicateRequire_IsReportedOnlyWhereItsValueIsNotUsed(string text, int? line)
    {
        var duplicates = AnalyzeOverBase(text)
            .Where(d => d.Code?.String == DiagnosticIds.LuaDuplicateRequire.ToString())
            .Select(d => (int?)d.Range.Start.Line);

        Assert.Equal(line is null ? [] : [line], duplicates);
    }

    // ── the require a missing-require finding adds (#556) ───────────────────

    private static (int Line, int Character, string Prefix, string Names) AddRequire(Diagnostic d)
    {
        var add = (JObject)d.Data!["addRequire"]!;
        return ((int)add["line"]!, (int)add["character"]!, (string)add["prefix"]!,
            string.Join(",", add["names"]!.Select(n => (string)n!)));
    }

    [Fact]
    public void Analyze_MissingRequire_NamesTheRequireToAdd_AfterTheLastRequire()
    {
        const string text = """
                            require("aetbase")
                            Helper()
                            AetUtil.Do_Thing()
                            """;

        var missing = Assert.Single(AnalyzeOverBase(text),
            d => d.Code?.String == DiagnosticIds.LuaGlobalNotRequired.ToString());

        Assert.Equal((1, 0, "", "util/aetutil"), AddRequire(missing));
    }

    [Fact]
    public void Analyze_MissingRequire_InAScriptWithoutRequires_AddsAtTheTop()
    {
        const string text = """
                            -- header
                            AetUtil.Do_Thing()
                            """;

        var missing = Assert.Single(AnalyzeOverBase(text));

        Assert.Equal((0, 0, "", "util/aetutil"), AddRequire(missing));
    }

    [Fact]
    public void Analyze_MissingRequire_AfterARequireOnTheLastLine_StartsANewLine()
    {
        const string text = "function Run() AetUtil.Do_Thing() Helper() end\nrequire(\"aetbase\")";

        var missing = Assert.Single(AnalyzeOverBase(text),
            d => d.Code?.String == DiagnosticIds.LuaGlobalNotRequired.ToString());

        Assert.Equal((1, 18, "\n", "util/aetutil"), AddRequire(missing));
    }

    // A statement after a return is no Lua, and a require in the middle of another statement breaks it.
    [Theory]
    [InlineData("AetUtil.Do_Thing()\nreturn require(\"aetbase\")", 0, 0, "")]
    [InlineData("require(\"aetbase\") function Run()\n  AetUtil.Do_Thing()\nend", 0, 18, "\n")]
    [InlineData("require(\"aetbase\") --[[ the\nbase ]]\nAetUtil.Do_Thing()", 0, 18, "\n")]
    [InlineData("require(\"aetbase\"); -- the base\nAetUtil.Do_Thing()", 1, 0, "")]
    [InlineData("local base = require(\"aetbase\")\nAetUtil.Do_Thing()", 1, 0, "")]
    [InlineData("AetUtil.Do_Thing()\nfunction Run()\n  require(\"aetbase\")\nend", 0, 0, "")]
    [InlineData("require(\"aetbase\")\r\nAetUtil.Do_Thing()", 1, 0, "")]
    public void Analyze_MissingRequire_AddsOneBetweenStatements(string text, int line, int character, string prefix)
    {
        var missing = Assert.Single(AnalyzeOverBase(text),
            d => d.Code?.String == DiagnosticIds.LuaGlobalNotRequired.ToString());

        Assert.Equal((line, character, prefix, "util/aetutil"), AddRequire(missing));
    }

    [Fact]
    public void Analyze_MissingRequire_TakesTheSpellingOtherScriptsUse()
    {
        // The game loads a file once per spelling, so the fix writes the one the mod already uses.
        const string otherUri = "file:///mod/data/scripts/gameobject/other.lua";
        var other = new DocumentIndex(otherUri, 1, [], [], ImmutableArray.Create("Util/AetUtil"));
        const string text = "AetUtil.Do_Thing()";

        var missing = Assert.Single(AnalyzeOverBase(text, IndexWithUtilOverBase(other)));

        Assert.Equal("Util/AetUtil", AddRequire(missing).Names);
    }

    [Fact]
    public void Analyze_MissingRequire_TakesTheSpellingMostScriptsUse()
    {
        var others = new[] { "Util/AetUtil", "util/AetUtil", "util/AetUtil" }.Select((spelling, i) =>
                new DocumentIndex($"file:///mod/data/scripts/gameobject/other{i}.lua", 1, [], [], [spelling]))
            .ToArray();

        var missing = Assert.Single(AnalyzeOverBase("AetUtil.Do_Thing()", IndexWithUtilOverBase(others)));

        Assert.Equal("util/AetUtil", AddRequire(missing).Names);
    }

    // The order the files were indexed in differs from start to start.
    [Fact]
    public void Analyze_MissingRequire_DefinedInTwoFiles_NamesThemByPath()
    {
        DocumentIndex Library(string name)
        {
            var uri = $"file:///mod/data/scripts/library/{name}.lua";
            return new DocumentIndex(uri, 1, [ProjectSetup.LuaGlobal("Aet_Twice", uri)], []);
        }

        foreach (var files in new[] { new[] { "aetfirst", "aetsecond" }, new[] { "aetsecond", "aetfirst" } })
        {
            var missing = Assert.Single(AnalyzeOverBase("Aet_Twice()",
                ProjectSetup.Index([new DocumentIndex(CurrentUri, 1, [], []), .. files.Select(Library)])));

            Assert.Contains("aetfirst", missing.Message.Text());
            Assert.Equal("aetfirst,aetsecond", AddRequire(missing).Names);
        }
    }
}
