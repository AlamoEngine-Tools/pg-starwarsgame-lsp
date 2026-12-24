// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Lua.Analysis;
using PG.StarWarsGame.LSP.Lua.Parsing;
using PG.StarWarsGame.LSP.Lua.Schema;

namespace PG.StarWarsGame.LSP.Lua.Tests.Analysis;

/// <summary>
///     The require findings of a script over a library, both read from their text as the server reads
///     them (#556, #557): what a file gives a script beyond the names it assigns at its top level, and
///     what counts as a use of it. Removing a reported require must never take a value the script's
///     state needs.
/// </summary>
public sealed class LuaRequireFindingsTest
{
    private const string ScriptUri = "file:///mod/data/scripts/gameobject/aetscript.lua";

    private static readonly (string Name, string Text) Base = ("aetbase", "function Helper() end");
    private static readonly (string Name, string Text) Util = ("aetutil", "AetUtil = {}\nfunction AetUtil.Run() end");

    private static string LibraryUri(string name)
    {
        return $"file:///mod/data/scripts/library/{name}.lua";
    }

    /// <summary>The findings on the script as "rule line name", the line counted from 1.</summary>
    private static Task<string[]> FindingsOf(string script, params (string Name, string Text)[] library)
    {
        return FindingsIn(ScriptUri, [(ScriptUri, script), .. library.Select(f => (LibraryUri(f.Name), f.Text))]);
    }

    private static async Task<string[]> FindingsIn(string uri, params (string Uri, string Text)[] files)
    {
        return await FindingsIn(uri, AssetNameTable.Empty, files);
    }

    private static async Task<string[]> FindingsIn(string uri, AssetNameTable names,
        params (string Uri, string Text)[] files)
    {
        var schema = new LuaApiSchemaProvider(["function Find_First_Object(name) end"]);
        var fileHelper = new FileHelper(new MockFileSystem());
        var host = new FakeGameWorkspaceHost();
        foreach (var file in files) host.AddOrUpdate(fileHelper.NormalizeUri(file.Uri), file.Text, 1);
        var cache = TestLuaParseCache.For(host, fileHelper);
        var parser = new LuaGameDocumentParser(schema, fileHelper, cache);
        var documents = new List<DocumentIndex>();
        foreach (var file in files)
            documents.Add(await parser.ParseAsync(file.Uri, file.Text, 1, TestContext.Current.CancellationToken));

        var script = fileHelper.NormalizeUri(uri);
        return LuaGlobalScopeAnalyzer.Analyze(script, cache.GetOrParse(script)!.Tree,
                ProjectSetup.Index([.. documents]), schema, required => cache.GetOrParse(required)?.Tree,
                TestCatalogues.English, names)
            .Select(d => $"{RuleOf(d.Code?.String)} {d.Range.Start.Line + 1}")
            .ToArray();
    }

    private static string RuleOf(string? id)
    {
        return id == DiagnosticIds.LuaUnusedRequire.ToString() ? "unused"
            : id == DiagnosticIds.LuaRedundantRequire.ToString() ? "redundant"
            : id == DiagnosticIds.LuaDuplicateRequire.ToString() ? "duplicate"
            : id == DiagnosticIds.LuaGlobalNotRequired.ToString() ? "missing"
            : id ?? "";
    }

    // ── what a file adds to another file's table ─────────────────────────────

    [Theory]
    [InlineData("function AetUtil.Extra() end", "AetUtil.Extra()")]
    [InlineData("function AetUtil:Extra() end", "AetUtil:Extra()")]
    [InlineData("AetUtil.Extra = 1", "local x = AetUtil.Extra")]
    [InlineData("AetUtil[\"Extra\"] = 1", "local x = AetUtil.Extra")]
    [InlineData("function Init()\n  AetUtil.Extra = 1\nend", "local x = AetUtil.Extra")]
    [InlineData("function AetUtil.Extra.Deep() end", "AetUtil.Extra.Deep()")]
    [InlineData("AetUtil[Key] = 1", "local x = AetUtil.Extra")]
    [InlineData("function AetUtil.Extra() end", "for name, value in pairs(AetUtil) do end")]
    [InlineData("function AetUtil.Extra() end", "local x = AetUtil[Key]")]
    [InlineData("function AetUtil.Extra() end", "local x = AetUtil[\"Extra\"]")]
    public async Task FileAddingToATable_IsUsedByAScriptReadingWhatItAdds(string adds, string use)
    {
        var found = await FindingsOf($"require(\"aetutil\")\nrequire(\"aetextra\")\n{use}", Util,
            ("aetextra", $"require(\"aetutil\")\n{adds}"));

        Assert.DoesNotContain(found, f => f.StartsWith("unused", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("function AetUtil.Other() end")]
    [InlineData("local AetUtil = {}\nAetUtil.Run = 1")]
    [InlineData("local AetUtil = {}\nfunction AetUtil.Run() end")]
    [InlineData("function Init(AetUtil)\n  AetUtil.Run = 1\nend")]
    public async Task FileAddingNothingTheScriptReads_IsUnused(string adds)
    {
        Assert.Equal(["unused 2"], await FindingsOf("require(\"aetutil\")\nrequire(\"aetextra\")\nAetUtil.Run()",
            Util, ("aetextra", $"require(\"aetutil\")\n{adds}")));
    }

    // ── what counts as a use ─────────────────────────────────────────────────

    /// <summary>A function added to a library's table fails when the table is not there.</summary>
    [Theory]
    [InlineData("function AetUtil.Extra() Helper() end")]
    [InlineData("function AetUtil:Extra() Helper() end")]
    [InlineData("function AetUtil.Inner.Extra() Helper() end")]
    public async Task ScriptAddingAFunctionToATable_UsesTheTable(string function)
    {
        (string, string)[] library = [Base, ("aetutil", "require(\"aetbase\")\nAetUtil = {}")];

        Assert.DoesNotContain(await FindingsOf($"require(\"aetbase\")\nrequire(\"aetutil\")\n{function}", library),
            f => f.StartsWith("unused", StringComparison.Ordinal));
        Assert.Equal(["missing 2"], await FindingsOf($"require(\"aetbase\")\n{function}", library));
    }

    /// <summary>The game takes a thread's function by its name, and a string names it.</summary>
    [Fact]
    public async Task FunctionNamedInAString_IsUsed()
    {
        Assert.DoesNotContain(await FindingsOf(
                "require(\"aetbase\")\nrequire(\"aetthreads\")\nHelper()\nCreate_Thread(\"Aet_Thread\")", Base,
                ("aetthreads", "require(\"aetbase\")\nfunction Aet_Thread() end")),
            f => f.StartsWith("unused", StringComparison.Ordinal));
    }

    /// <summary>A file is often named as the table it defines: requiring it is no use of the table.</summary>
    [Fact]
    public async Task ModuleNamedAsTheGlobalItDefines_IsNoUse()
    {
        Assert.Equal(["unused 1"], await FindingsOf("require(\"AetUtil\")\nlocal x = 1", Util));
    }

    /// <summary>A script's own local is no use of a library's global of the same name.</summary>
    [Fact]
    public async Task LocalOfTheSameName_IsNoUse()
    {
        Assert.Equal(["unused 1"], await FindingsOf("require(\"aetbase\")\nlocal Helper = 1\nlocal x = Helper", Base));
    }

    /// <summary>
    ///     A library that reads a name it does not require itself takes it from the script's state, so
    ///     the script's require of the file defining it is needed.
    /// </summary>
    [Fact]
    public async Task FileARequiredFileNeeds_IsUsed()
    {
        Assert.Empty(await FindingsOf("require(\"aetconfig\")\nrequire(\"aetreader\")\nRead()",
            ("aetconfig", "CFG = 1"),
            ("aetreader", "function Read() return CFG end")));
    }

    /// <summary>The unused file's own needs keep nothing: they go with it.</summary>
    [Fact]
    public async Task FileOnlyAnUnusedFileNeeds_IsUnused()
    {
        Assert.Equal(["unused 1", "unused 2"], await FindingsOf(
            "require(\"aetconfig\")\nrequire(\"aetreader\")\nrequire(\"aetbase\")\nHelper()", Base,
            ("aetconfig", "CFG = 1"),
            ("aetreader", "function Read() return CFG end")));
    }

    [Fact]
    public async Task LocalOfARequiredFile_NeedsNothing()
    {
        Assert.Equal(["unused 1"], await FindingsOf("require(\"aetconfig\")\nrequire(\"aetreader\")\nRead()",
            ("aetconfig", "CFG = 1"),
            ("aetreader", "function Read(CFG) return CFG end")));
    }

    /// <summary>
    ///     As the state machine library calls the story library's start function: only when a script
    ///     has loaded it, so it does without.
    /// </summary>
    [Theory]
    [InlineData("if Aet_Init then Aet_Init() end")]
    [InlineData("if Aet_Init ~= nil then\n  if Ready then Aet_Init() end\nend")]
    [InlineData("if Ready then return elseif Aet_Init then Aet_Init() end")]
    public async Task NameARequiredFileChecksFor_IsNotNeeded(string call)
    {
        Assert.Equal(["unused 2"], await FindingsOf("require(\"aetmachine\")\nrequire(\"aetstory\")\nMain()",
            ("aetmachine", $"function Main()\n{call}\nend"),
            ("aetstory", "function Aet_Init() end")));
    }

    [Fact]
    public async Task NameARequiredFileChecksForAndCallsElsewhere_IsNeeded()
    {
        Assert.Empty(await FindingsOf("require(\"aetmachine\")\nrequire(\"aetstory\")\nMain()",
            ("aetmachine", "function Main()\n  if Aet_Init then Aet_Init() end\n  Aet_Init()\nend"),
            ("aetstory", "function Aet_Init() end")));
    }

    // ── a library only the game holds ────────────────────────────────────────

    private static readonly (string Name, string Text) Commands =
        ("aetcommands", "require(\"PGBaseDefinitions\")\nfunction Aet_Do() end");

    /// <summary>
    ///     A mod carries few of the game's libraries, and what the others define is not known: the
    ///     script may take a name from one of them.
    /// </summary>
    [Fact]
    public async Task FileLoadingALibraryOutsideTheProject_IsNotReported()
    {
        Assert.Empty(await FindingsOf("require(\"aetcommands\")\nDebugMessage(\"x\")", Commands));
    }

    /// <summary>The library a kept file relies on may be the one the project does not contain.</summary>
    [Fact]
    public async Task FileLoadingALibraryARequiredFileMayNeed_IsNotReported()
    {
        Assert.Empty(await FindingsOf("require(\"aetcommands\")\nrequire(\"aetreader\")\nRead()", Commands,
            ("aetreader", "function Read() DebugMessage(\"x\") end")));
    }

    /// <summary>With a known source for every name in use, there is nothing left to take from it.</summary>
    [Theory]
    [InlineData("local x = 1")]
    [InlineData("function Own() end\nOwn()")]
    [InlineData("Find_First_Object(\"x\")")]
    [InlineData("TaskForce = { { \"MainForce\", \"Infantry = 1\" } }\nlocal x = MainForce")]
    [InlineData("require(\"aetbase\")\nHelper()")]
    public async Task FileLoadingALibraryNoNameCanComeFrom_IsUnused(string use)
    {
        Assert.Equal(["unused 1"], await FindingsOf($"require(\"aetcommands\")\n{use}", Commands, Base));
    }

    [Theory]
    [InlineData("require(\"pgbasedefinitions\")", "")]
    [InlineData("require(\"aetother\")", "Other()")]
    public async Task FileLoadingALibraryAnotherRequireLoadsToo_IsUnused(string other, string use)
    {
        Assert.Equal(["unused 1"], await FindingsOf($"require(\"aetcommands\")\n{other}\nDebugMessage(\"x\")\n{use}",
            Commands, ("aetother", "require(\"PGBaseDefinitions\")\nfunction Other() end")));
    }

    // ── a require inside a function ──────────────────────────────────────────

    /// <summary>The require in the handler runs later, or never: the library's stays needed until then.</summary>
    [Fact]
    public async Task RequireInAFunction_DoesNotReplaceOneAtTheTop()
    {
        Assert.DoesNotContain("unused 1", await FindingsOf(
            "require(\"aetlib\")\nfunction On_Event()\n  require(\"aetbase\")\n  Helper()\nend", Base,
            ("aetlib", "require(\"aetbase\")")));
    }

    [Fact]
    public async Task RequireInAFunction_DoesNotMakeOneAtTheTopRedundant()
    {
        Assert.DoesNotContain("redundant 5", await FindingsOf(
            "function On_Event()\n  require(\"aetlib\")\n  Lib()\nend\nrequire(\"aetbase\")\nHelper()", Base,
            ("aetlib", "require(\"aetbase\")\nfunction Lib() end")));
    }

    [Fact]
    public async Task RequireInAFunction_DoesNotMakeOneAtTheTopADuplicate()
    {
        Assert.Equal(["duplicate 5"], await FindingsOf(
            "function On_Event()\n  require(\"aetbase\")\nend\nrequire(\"aetbase\")\nrequire(\"aetbase\")\nHelper()",
            Base));
    }

    // ── a name a required file assigns in a function ─────────────────────────

    [Theory]
    [InlineData("function Init()\n  Counter = 0\nend")]
    [InlineData("function Init() end\nif Counter == nil then\n  Counter = 0\nend")]
    public async Task NameARequiredFileAssignsWhenItRuns_IsNotMissing(string init)
    {
        Assert.Empty(await FindingsOf("require(\"aetinit\")\nInit()\nlocal x = Counter",
            ("aetinit", init), ("aetother", "Counter = 5")));
    }

    /// <summary>The script sets the name in the state both share, so its library finds it there.</summary>
    [Fact]
    public async Task NameTheRequiringScriptAssignsInAFunction_IsNotMissingInTheLibrary()
    {
        Assert.Empty(await FindingsIn(LibraryUri("aetreader"),
            (ScriptUri, "require(\"aetreader\")\nfunction Definitions()\n  Counter = 1\nend"),
            (LibraryUri("aetreader"), "function Read() return Counter end"),
            (LibraryUri("aetother"), "Counter = 5")));
    }

    /// <summary>A file defines nothing by a function that may never run: no file to require.</summary>
    [Fact]
    public async Task NameOnlyAFunctionAssigns_NamesNoFileToRequire()
    {
        Assert.Empty(await FindingsOf("local x = Counter", ("aetinit", "function Init()\n  Counter = 0\nend")));
    }

    /// <summary>As the shipped free store scripts call <c>Definitions</c>: they do without it.</summary>
    [Theory]
    [InlineData("if Helper then Helper() end")]
    [InlineData("if (Helper ~= nil) and Ready then Helper() end")]
    [InlineData("if nil == Helper or not Helper then x = 1 end")]
    public async Task NameTheScriptChecksFor_IsNotMissing(string script)
    {
        Assert.Empty(await FindingsOf(script, Base));
    }

    /// <summary>A condition that calls the name or works with its value is no check for it.</summary>
    [Theory]
    [InlineData("if Helper() then Helper() end")]
    [InlineData("if Helper > 5 then x = 1 end")]
    [InlineData("if Helper == 5 then x = 1 end")]
    [InlineData("if Ready(Helper) then Helper() end")]
    [InlineData("if Helper.Count then x = 1 end")]
    public async Task NameAConditionUses_IsMissing(string script)
    {
        Assert.Equal(["missing 1"], await FindingsOf(script, Base));
    }

    [Fact]
    public async Task NameTheScriptChecksForAndCallsElsewhere_IsMissing()
    {
        Assert.Equal(["missing 4"], await FindingsOf("if Helper then\n  Helper()\nend\nHelper()", Base));
    }

    // ── what the game's own libraries load ───────────────────────────────────
    // The project replaces PGCommands, while PGTaskForce stays in the game's archives: what it requires
    // is not known, and it does load PGCommands.

    private static readonly AssetNameTable GameLibraries = new(MergedAssetFileIndex.Merge(
        ["data/scripts/library/pgcommands.lua", "data/scripts/library/pgtaskforce.lua"],
        ["data/scripts/library/pgcommands.lua", "data/scripts/library/aetbase.lua"]));

    [Theory]
    [InlineData("require(\"PGTaskForce\")")]
    [InlineData("require(\"aetplans\")")]
    public async Task NameOfAGameFileTheProjectReplaces_IsNotMissingWhereAGameLibraryIsLoaded(string load)
    {
        Assert.Empty(await FindingsIn(ScriptUri, GameLibraries, (ScriptUri, $"{load}\nTry_Ability()"),
            (LibraryUri("aetplans"), "require(\"PGTaskForce\")"),
            (LibraryUri("pgcommands"), "function Try_Ability() end")));
    }

    /// <summary>A library runs in the state of the script requiring it.</summary>
    [Fact]
    public async Task NameOfAGameFileTheProjectReplaces_IsNotMissingInALibraryOfSuchAScript()
    {
        Assert.Empty(await FindingsIn(LibraryUri("aetreader"), GameLibraries,
            (ScriptUri, "require(\"PGTaskForce\")\nrequire(\"aetreader\")"),
            (LibraryUri("aetreader"), "function Read() Try_Ability() end"),
            (LibraryUri("pgcommands"), "function Try_Ability() end")));
    }

    [Theory]
    [InlineData("require(\"PGTaskForce\")\nHelper()", "missing 2")]
    [InlineData("Try_Ability()", "missing 1")]
    [InlineData("require(\"AetNowhere\")\nTry_Ability()", "missing 2")]
    public async Task NameNoGameLibraryCanBring_IsMissing(string script, string expected)
    {
        Assert.Equal([expected], await FindingsIn(ScriptUri, GameLibraries, (ScriptUri, script),
            (LibraryUri("aetbase"), "function Helper() end"),
            (LibraryUri("pgcommands"), "function Try_Ability() end")));
    }

    // ── files of nothing but requires ────────────────────────────────────────

    /// <summary>A library file of nothing but requires is there to load them for the files requiring it.</summary>
    [Theory]
    [InlineData("require(\"aetbase\")")]
    [InlineData("-- every library\nrequire(\"aetbase\")\nrequire \"aetutil\";")]
    public async Task RequireInALibraryFileOfOnlyRequires_IsNotUnused(string text)
    {
        Assert.Empty(await FindingsIn(LibraryUri("aetall"), (LibraryUri("aetall"), text),
            (LibraryUri(Base.Name), Base.Text), (LibraryUri(Util.Name), Util.Text)));
    }

    [Theory]
    [InlineData("require(\"aetbase\")\nfunction All() end")]
    [InlineData("function All()\n  require(\"aetbase\")\nend")]
    public async Task RequireInALibraryFileOfMore_IsUnused(string text)
    {
        var found = Assert.Single(await FindingsIn(LibraryUri("aetall"), (LibraryUri("aetall"), text),
            (LibraryUri(Base.Name), Base.Text)));
        Assert.StartsWith("unused", found, StringComparison.Ordinal);
    }

    /// <summary>No other file requires a script the game starts.</summary>
    [Fact]
    public async Task RequireInAScriptOfOnlyRequires_IsUnused()
    {
        Assert.Equal(["unused 1"], await FindingsOf("require(\"aetbase\")", Base));
    }

    // ── files loaded by a computed name ──────────────────────────────────────
    // A loader reads each plugin by a name it puts together, and the plugin runs in the state of the
    // script requiring the loader.

    private static readonly (string Name, string Text) Loader = ("aetloader",
        "function Load(folder, name)\n  return require(folder .. \"/\" .. name .. \"/init\")\nend");

    private const string LoadingScript = "require(\"aetbase\")\nrequire(\"aetloader\")\nLoad(\"plugins\", \"one\")";
    private const string OtherScriptUri = "file:///mod/data/scripts/gameobject/aetother.lua";

    /// <summary>The findings on a library file of the loading script, whose name is given.</summary>
    private static Task<string[]> FindingsInPlugin(string name, string script,
        params (string Name, string Text)[] library)
    {
        return FindingsIn(LibraryUri(name),
            [(ScriptUri, script), .. library.Select(f => (LibraryUri(f.Name), f.Text))]);
    }

    [Fact]
    public async Task NameTheLoadingScriptHolds_IsNotMissingInAPlugin()
    {
        Assert.Empty(await FindingsInPlugin("plugins/one/init", LoadingScript, Base, Loader,
            ("plugins/one/init", "Helper()")));
    }

    [Fact]
    public async Task NameTheLoadingScriptHolds_IsNotMissingInAFileThePluginRequires()
    {
        Assert.Empty(await FindingsInPlugin("plugins/one/One", LoadingScript, Base, Loader,
            ("plugins/one/init", "require(\"plugins/one/One\")"),
            ("plugins/one/One", "function One() Helper() end")));
    }

    [Theory]
    [InlineData("require(\"aetloader\")", "plugins/one/init")]
    [InlineData(LoadingScript, "plugins/one/other")]
    [InlineData(LoadingScript, "plugins/init")]
    public async Task NameNoLoadingScriptHolds_IsMissingInAPlugin(string script, string plugin)
    {
        Assert.Equal(["missing 1"], await FindingsInPlugin(plugin, script, Base, Loader, (plugin, "Helper()")));
    }

    /// <summary>What another plugin loads is there only while that plugin is loaded as well.</summary>
    [Fact]
    public async Task NameOnlyAnotherPluginLoads_IsMissing()
    {
        Assert.Equal(["missing 1"], await FindingsInPlugin("plugins/one/init", "require(\"aetloader\")", Base, Loader,
            ("plugins/one/init", "Helper()"), ("plugins/two/init", "require(\"aetbase\")")));
    }

    /// <summary>A file required by its name runs in the states known to require it.</summary>
    [Fact]
    public async Task NameTheLoadingScriptHolds_IsMissingInAFileRequiredByItsName()
    {
        Assert.Equal(["missing 1"], await FindingsIn(LibraryUri("aetreader"), (ScriptUri, LoadingScript),
            (OtherScriptUri, "require(\"aetreader\")"),
            (LibraryUri("aetreader"), "Helper()"), (LibraryUri(Base.Name), Base.Text),
            (LibraryUri("aetloader"), "function Load(folder, name)\n  return require(name)\nend")));
    }

    /// <summary>A bare <c>require(name)</c> fits every file: the name that fits most closely counts.</summary>
    [Fact]
    public async Task NameTheScriptOfALooserLoaderHolds_IsMissingInAPlugin()
    {
        Assert.Equal(["missing 1"], await FindingsIn(LibraryUri("plugins/one/init"),
            (ScriptUri, "require(\"aetloader\")"), (OtherScriptUri, "require(\"aetbase\")\nrequire(\"aetstates\")"),
            (LibraryUri("aetstates"), "function State(name)\n  return require(name)\nend"),
            (LibraryUri(Base.Name), Base.Text), (LibraryUri(Loader.Name), Loader.Text),
            (LibraryUri("plugins/one/init"), "Helper()")));
    }

    /// <summary>Of two names that fit equally closely, either may load the file.</summary>
    [Theory]
    [InlineData(ScriptUri, OtherScriptUri)]
    [InlineData(OtherScriptUri, ScriptUri)]
    public async Task NameTheScriptOfOneOfTwoLoadersHolds_IsNotMissing(string holding, string other)
    {
        Assert.Empty(await FindingsIn(LibraryUri("plugins/ab/init"),
            (holding, "require(\"aetbase\")\nrequire(\"plugins/\" .. Object)"),
            (other, "require(Object .. \"/ab/init\")"),
            (LibraryUri(Base.Name), Base.Text), (LibraryUri("plugins/ab/init"), "Helper()")));
    }

    /// <summary>The game starts a script of its own directories itself, in a state of its own.</summary>
    [Fact]
    public async Task NameALoadingScriptHolds_IsMissingInAScriptTheGameStarts()
    {
        Assert.Equal(["missing 1"], await FindingsIn(OtherScriptUri, (ScriptUri, LoadingScript),
            (OtherScriptUri, "Helper()"), (LibraryUri(Base.Name), Base.Text),
            (LibraryUri("aetloader"), "function Load(folder, name)\n  return require(name)\nend")));
    }

    /// <summary>Requiring one of the files by its name would load it beside the one the script picks.</summary>
    [Theory]
    [InlineData("function Manager() end")]
    [InlineData("require(\"aetmanager\")")]
    public async Task NameTheScriptsOwnComputedRequireMayLoad_IsNotMissing(string manager)
    {
        Assert.Empty(await FindingsOf("require(\"managers/\" .. Object)\nManager()",
            ("managers/first", manager), ("managers/second", "function Manager() end"),
            ("aetmanager", "function Manager() end")));
    }

    [Fact]
    public async Task NameTheScriptsOwnComputedRequireCannotLoad_IsMissing()
    {
        Assert.Equal(["missing 2"], await FindingsOf("require(\"managers/\" .. Object)\nHelper()",
            ("managers/first", "function Manager() end"), Base));
    }

    [Theory]
    [InlineData("Helper()")]
    [InlineData("require(\"plugins/one/One\")")]
    public async Task FileOnlyAPluginNeeds_IsUsed(string plugin)
    {
        Assert.Empty(await FindingsOf(LoadingScript, Base, Loader, ("plugins/one/init", plugin),
            ("plugins/one/One", "function One() Helper() end")));
    }

    [Theory]
    [InlineData("plugins/one/init", "require(\"aetbase\")\nHelper()")]
    [InlineData("plugins/one/init", "function One() end")]
    [InlineData("plugins/one/other", "Helper()")]
    public async Task FileNoPluginNeedsFromTheScript_IsUnused(string plugin, string text)
    {
        Assert.Equal(["unused 1"], await FindingsOf(LoadingScript, Base, Loader, (plugin, text)));
    }

    /// <summary>A plugin may load others by a computed name of its own.</summary>
    [Fact]
    public async Task FileOnlyAPluginOfAPluginNeeds_IsUsed()
    {
        Assert.Empty(await FindingsOf(LoadingScript, Base, Loader,
            ("plugins/one/init", "function One(id) require(\"parts/\" .. id) end"), ("parts/first", "Helper()")));
    }
}
