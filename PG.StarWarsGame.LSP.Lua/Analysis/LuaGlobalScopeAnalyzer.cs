// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Loretta.CodeAnalysis;
using Loretta.CodeAnalysis.Lua;
using Loretta.CodeAnalysis.Lua.Syntax;
using Newtonsoft.Json.Linq;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Lua.Schema;
using LspDiagnostic = OmniSharp.Extensions.LanguageServer.Protocol.Models.Diagnostic;
using LspDiagnosticTag = OmniSharp.Extensions.LanguageServer.Protocol.Models.DiagnosticTag;

namespace PG.StarWarsGame.LSP.Lua.Analysis;

internal static class LuaGlobalScopeAnalyzer
{
    private static readonly LuaParseOptions s_parseOptions = new(LuaSyntaxOptions.Lua51);

    public static IReadOnlyList<LspDiagnostic> Analyze(string documentUri, string text, GameIndex index,
        ILuaApiSchemaProvider schemaProvider,
        IMessageCatalog messages)
    {
        return Analyze(documentUri, LuaSyntaxTree.ParseText(text, s_parseOptions), index, schemaProvider, _ => null,
            messages, AssetNameTable.Empty);
    }

    /// <param name="treeOf">The parse of an indexed file by its URI, null when it cannot be read.</param>
    /// <param name="names">The files the game and the projects hold.</param>
    public static IReadOnlyList<LspDiagnostic> Analyze(string documentUri, SyntaxTree tree, GameIndex index,
        ILuaApiSchemaProvider schemaProvider,
        Func<string, SyntaxTree?> treeOf,
        IMessageCatalog messages, AssetNameTable names)
    {
        var root = tree.GetRoot();
        var diagnostics = new List<LspDiagnostic>();

        // Phase 1: collect resolved require calls.
        var requireCalls = CollectRequireCalls(root, index.Documents);
        var requiredUris = new HashSet<string>(
            requireCalls.Where(r => r.ResolvedUri is not null).Select(r => r.ResolvedUri!),
            StringComparer.OrdinalIgnoreCase);

        // Pre-compute names that are in scope without any require (own globals + local AST names).
        var locallyBound = CollectLocallyBoundNames(root, index, documentUri);

        // Compute the transitive closure of required URIs.
        var transitiveRequiredUris = LuaTransitiveRequireResolver.GetTransitiveDependencies(
            requiredUris, index.Documents);

        // Compute the shared URIs (Tier 1 library + Tier 2 dependency files) once for
        // sandbox isolation - standalone files' globals must not bleed into other files.
        var sharedUris = LuaFileClassifier.GetSharedUris(index.Documents);

        // Phase 2: what this file takes from its Lua state and gives to it, and the same of the indexed files.
        var ownNames = LuaFileNames.Of(tree);
        var files = new LuaIndexedFileNames(index.Documents, treeOf);

        // Phase 3: missing-require diagnostics (uses transitive set + locallyBound skip).
        EmitMissingRequireDiagnostics(
            root, documentUri, index, schemaProvider,
            locallyBound, transitiveRequiredUris, sharedUris, new Requirers(index.Documents),
            files, requireCalls, names, InsertionPoint(tree, requireCalls), diagnostics, messages);

        // Phase 4: unused-require diagnostics (each used global counts for its closest require).
        var calledByGame = NamesTheGameCalls(root, documentUri, schemaProvider);
        var unusedUris = LoadsForItsRequirers(root, documentUri, requireCalls)
            ? []
            : EmitUnusedRequireDiagnostics(
                documentUri, requireCalls, ownNames, calledByGame, schemaProvider.DeclaredGlobalNames, index, files,
                diagnostics, messages);

        // Phase 5: cyclic-require diagnostics.
        EmitCyclicRequireDiagnostics(documentUri, requireCalls, index, diagnostics, messages);

        // Phase 6: global override diagnostics.
        EmitGlobalOverrideDiagnostics(root, index, transitiveRequiredUris, sharedUris, diagnostics, messages);

        // Phase 7: redundant require diagnostics.
        EmitRedundantRequireDiagnostics(requireCalls, unusedUris, index, diagnostics, messages);

        // Phase 8: duplicate require diagnostics.
        EmitDuplicateRequireDiagnostics(requireCalls, diagnostics, messages);

        // Phase 9: a file the chain requires under two spellings.
        EmitTwoSpellingsDiagnostics(requireCalls, index.Documents, diagnostics, messages);

        return diagnostics;
    }

    private static List<RequireCall> CollectRequireCalls(SyntaxNode root,
        IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        var calls = new List<RequireCall>();
        foreach (var (call, module, _) in LuaRequireCalls.In(root))
            calls.Add(new RequireCall(module, LuaRequireResolver.Resolve(module, documents), call));
        return calls;
    }

    // ── phase 3: missing require ──────────────────────────────────────────────

    // Every name the script writes that may be a global, with its place: also the table a function is
    // written into, which fails to load when the table is not there. Lua keeps foo and Foo apart: every
    // name of a script is compared with its case. The index files names for XML, where case does not
    // count, so a name is read off each symbol, never off a key.
    private static IEnumerable<(string Name, SyntaxNode At)> NamesIn(SyntaxNode root)
    {
        foreach (var node in root.DescendantNodes())
            switch (node)
            {
                case IdentifierNameSyntax identifier:
                    yield return (identifier.Name, identifier);
                    break;
                case FunctionDeclarationStatementSyntax function when LuaFileNames.TableOf(function) is { } table:
                    yield return (table.Name.Text, table);
                    break;
            }
    }

    private static void EmitMissingRequireDiagnostics(
        SyntaxNode root,
        string documentUri,
        GameIndex index,
        ILuaApiSchemaProvider schemaProvider,
        HashSet<string> locallyBound,
        IReadOnlySet<string> requiredUris,
        IReadOnlySet<string> sharedUris,
        Requirers requirers,
        LuaIndexedFileNames files,
        List<RequireCall> requireCalls,
        AssetNameTable names,
        RequireInsertion insertAt,
        List<LspDiagnostic> diagnostics, IMessageCatalog messages)
    {
        // Build a map from a global's name -> defining URIs (library/dependency files only).
        var luaGlobalsByName = BuildLuaGlobalsMap(index, documentUri, sharedUris);
        // A shared file runs in the state of every script requiring it, so a name one of those
        // states holds - a hook such as Definitions, which the library calls and the script defines -
        // is in scope there. The holder is most often a script of its own, never in the map above.
        var holders = sharedUris.Contains(documentUri) ? requirers.HoldersOf(documentUri) : null;
        HashSet<string>? heldNames = null;
        // The files the script's own computed requires may load. Which of them is known only while it
        // runs, and requiring one by its name would load it beside the one the script picks.
        var computedUris = new Lazy<IReadOnlySet<string>>(() => LuaTransitiveRequireResolver.GetTransitiveDependencies(
            LuaComputedRequires.Of(index.Documents).FilesLoadedBy(documentUri)
                .ToHashSet(StringComparer.OrdinalIgnoreCase), index.Documents));
        // The files of the states this file runs in.
        var stateUris = new Lazy<IReadOnlySet<string>>(() => holders is null
            ? requiredUris
            : LuaTransitiveRequireResolver.GetTransitiveDependencies(holders, index.Documents));
        // Whether one of those states loads a library only the game's archives hold. What it requires is
        // not known, and it may be any file the game ships, the project's own copy of one included.
        var gameLoadsMore = new Lazy<bool>(() => requireCalls.Where(r => r.ResolvedUri is null).Select(r => r.Arg)
            .Concat(stateUris.Value.SelectMany(files.UnreadModulesOf))
            .Any(module => names.ScriptsNamed(module).Any(names.IsOfTheGame)));

        // Track names already warned about to deduplicate across occurrences.
        var warned = new HashSet<string>(StringComparer.Ordinal);

        foreach (var (name, at) in NamesIn(root))
        {
            // What the engine itself links - its functions and the standard library it opens -
            // comes from the stubs, never from a Lua version's list: the engine opens a subset.
            if (schemaProvider.DeclaredGlobalNames.Contains(name)) continue;
            if (locallyBound.Contains(name)) continue;
            if (!luaGlobalsByName.TryGetValue(name, out var defUris)) continue;
            // if Definitions then Definitions() end: the script does without it.
            if (at is IdentifierNameSyntax identifier && LuaFileNames.IsCheckedFor(identifier)) continue;
            // No warning if at least one defining file is in the transitive require closure.
            if (defUris.Any(requiredUris.Contains)) continue;
            if (defUris.Any(computedUris.Value.Contains)) continue;
            if (holders is not null && defUris.Any(uri => holders.Overlaps(requirers.OfOrSelf(uri)))) continue;
            if (holders is not null && (heldNames ??= NamesDefinedIn(index, holders)).Contains(name)) continue;

            if (!warned.Add(name)) continue;
            // The index holds the names a file defines when it loads. One that a function or a condition
            // assigns is there once that code has run, so it is no missing require either.
            if (stateUris.Value.Any(uri => files.Of(uri)?.Gives.Contains(name) == true)) continue;
            if (gameLoadsMore.Value && defUris.Any(uri =>
                    LuaRequireResolver.GamePathOf(uri) is { } path && names.IsOfTheGame(path))) continue;

            // By path: the order the files were indexed in differs from start to start.
            defUris.Sort(StringComparer.OrdinalIgnoreCase);
            var filename = Path.GetFileNameWithoutExtension(defUris[0]);

            diagnostics.Add(LuaDiagnostic.At(DiagnosticIds.LuaGlobalNotRequired, at.GetLocation(),
                    messages.Format("LuaGlobalScope_DefinedInNotRequired", name, filename)) with
                {
                    Data = AddRequireData(defUris, index, insertAt)
                });
        }
    }

    /// <summary>
    ///     Where a new <c>require</c> goes: on the line after the script's last top-level
    ///     <c>require</c>, right behind it on a line of its own when another statement or a comment of
    ///     more lines starts on its line or the text ends there, and at the top of a script that has
    ///     none. A returned <c>require</c> is no place: nothing may follow a <c>return</c>.
    /// </summary>
    private static RequireInsertion InsertionPoint(SyntaxTree tree, List<RequireCall> requireCalls)
    {
        var last = requireCalls
            .Select(r => r.Node.Ancestors().OfType<StatementSyntax>().FirstOrDefault())
            .Where(statement => statement is not ReturnStatementSyntax &&
                                statement?.Parent?.Parent is CompilationUnitSyntax)
            .MaxBy(statement => statement!.Span.End);
        if (last is null) return new RequireInsertion(0, 0, "");

        var end = last.GetLocation().GetLineSpan().EndLinePosition;
        var lines = tree.GetText().Lines;
        var behind = lines[end.Line].ToString()[end.Character..].TrimStart(' ', '\t', ';');
        var lineEnds = behind.Length == 0 || (behind.StartsWith("--", StringComparison.Ordinal) &&
                                              !behind.StartsWith("--[", StringComparison.Ordinal));
        return lineEnds && end.Line + 1 < lines.Count
            ? new RequireInsertion(end.Line + 1, 0, "")
            : new RequireInsertion(end.Line, end.Character, "\n");
    }

    /// <summary>
    ///     The quick fix's data: where the <c>require</c> goes and, for each file defining the global,
    ///     the name to require it by. Null when no defining file has a name the game loads it by.
    /// </summary>
    private static JObject? AddRequireData(List<string> definingUris, GameIndex index, RequireInsertion insertAt)
    {
        var names = definingUris
            .Select(uri => LuaRequireResolver.SpellingFor(uri, index.Documents))
            .OfType<string>()
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        if (names.Count == 0) return null;

        return new JObject
        {
            ["addRequire"] = new JObject
            {
                ["line"] = insertAt.Line,
                ["character"] = insertAt.Character,
                ["prefix"] = insertAt.Prefix,
                ["names"] = new JArray(names.Cast<object>().ToArray())
            }
        };
    }

    private readonly record struct RequireInsertion(int Line, int Character, string Prefix);

    /// <summary>The Lua globals the given files define, whether shared or not.</summary>
    private static HashSet<string> NamesDefinedIn(GameIndex index, HashSet<string> files)
    {
        var names = new HashSet<string>(StringComparer.Ordinal);
        foreach (var s in LuaNamesOf(index))
            if (s.Origin is FileOrigin fo && files.Contains(fo.Uri))
                names.Add(s.Id);
        return names;
    }

    /// <summary>Every global the workspace's scripts define: a function, or a variable they assign.</summary>
    private static IEnumerable<GameSymbol> LuaNamesOf(GameIndex index)
    {
        return index.WorkspaceDefinitions.Values.SelectMany(symbols => symbols)
            .Where(s => s.Kind == GameSymbolKind.LuaGlobal)
            .Concat(index.WorkspaceLuaVariables.Values.SelectMany(symbols => symbols));
    }

    /// <summary>The files requiring a file, transitively: the states that hold it are theirs.</summary>
    private sealed class Requirers(IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        private readonly Dictionary<string, HashSet<string>> _cache = new(StringComparer.OrdinalIgnoreCase);
        private Dictionary<string, List<string>>? _requiredBy;

        /// <summary>The file and every file requiring it, transitively.</summary>
        public HashSet<string> OfOrSelf(string uri)
        {
            return _cache.TryGetValue(uri, out var cached) ? cached : _cache[uri] = Walk(uri, RequiringByName);
        }

        /// <summary>
        ///     The file and every file it may run in the state of: as <see cref="OfOrSelf" />, and through
        ///     the computed requires that may load one of them.
        /// </summary>
        public HashSet<string> HoldersOf(string uri)
        {
            var computed = LuaComputedRequires.Of(documents);
            return Walk(uri, file => RequiringByName(file).Concat(computed.ScriptsLoading(file)));
        }

        private static HashSet<string> Walk(string uri, Func<string, IEnumerable<string>> callersOf)
        {
            var found = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var pending = new Queue<string>([uri]);
            while (pending.Count > 0)
            {
                var file = pending.Dequeue();
                if (!found.Add(file)) continue;
                foreach (var caller in callersOf(file)) pending.Enqueue(caller);
            }

            return found;
        }

        private IEnumerable<string> RequiringByName(string uri)
        {
            return (_requiredBy ??= RequiredBy()).TryGetValue(uri, out var callers) ? callers : [];
        }

        private Dictionary<string, List<string>> RequiredBy()
        {
            var map = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
            foreach (var (caller, doc) in documents)
            {
                if (doc.RequireArgs.IsDefaultOrEmpty) continue;
                foreach (var arg in doc.RequireArgs)
                {
                    var resolved = LuaRequireResolver.Resolve(arg, documents);
                    if (resolved is null) continue;
                    if (!map.TryGetValue(resolved, out var callers)) map[resolved] = callers = [];
                    callers.Add(caller);
                }
            }

            return map;
        }
    }

    // Returns a map: a global's name -> list of defining file URIs.
    // Only includes globals from shared files (Tier 1 libraries and Tier 2 dependencies).
    // Standalone files' globals are excluded to prevent cross-sandbox bleed.
    private static Dictionary<string, List<string>> BuildLuaGlobalsMap(
        GameIndex index, string documentUri, IReadOnlySet<string> sharedUris)
    {
        var map = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        foreach (var sym in LuaNamesOf(index))
        {
            if (sym.Origin is not FileOrigin fo) continue;
            if (string.Equals(fo.Uri, documentUri, StringComparison.OrdinalIgnoreCase)) continue;
            if (!sharedUris.Contains(fo.Uri)) continue;

            if (!map.TryGetValue(sym.Id, out var uris))
                map[sym.Id] = uris = new List<string>(1);
            if (!uris.Contains(fo.Uri, StringComparer.OrdinalIgnoreCase))
                uris.Add(fo.Uri);
        }

        return map;
    }

    // ── phase 4: unused require ───────────────────────────────────────────────

    /// <summary>
    ///     Whether the file is a library file of nothing but requires: it loads them for the files
    ///     requiring it and uses none itself.
    /// </summary>
    private static bool LoadsForItsRequirers(SyntaxNode root, string documentUri, List<RequireCall> requireCalls)
    {
        return LuaFileClassifier.IsLibraryUri(documentUri) && root is CompilationUnitSyntax file &&
               file.Statements.Statements.All(statement =>
                   statement is ExpressionStatementSyntax { Expression: FunctionCallExpressionSyntax call } &&
                   requireCalls.Any(require => require.Node == call));
    }

    /// <summary>
    ///     The functions the game calls by name in a script of this one's kind, such as the story
    ///     library's <c>Story_Event_Trigger</c>: in use without the script naming them, unless the
    ///     script defines its own.
    /// </summary>
    private static Func<string, bool> NamesTheGameCalls(SyntaxNode root, string documentUri,
        ILuaApiSchemaProvider schemaProvider)
    {
        var own = root.DescendantNodes().OfType<FunctionDeclarationStatementSyntax>()
            .Select(f => f.Name).OfType<SimpleFunctionNameSyntax>().Select(n => n.Name.Text)
            .ToHashSet(StringComparer.Ordinal);
        var kinds = LuaFileClassifier.KindsOf(documentUri);
        return name => !own.Contains(name) &&
                       schemaProvider.GetEntryPoint(name) is { Caller: LuaEntryPointCaller.ENGINE } entryPoint &&
                       string.Equals(entryPoint.Name, name, StringComparison.Ordinal) &&
                       (kinds is null || entryPoint.Kinds.Any(kinds.Contains));
    }

    /// <summary>
    ///     Reports each <c>require</c> no global in use needs, and returns the files they load. A global
    ///     in use counts for the require that reaches a file defining it in the fewest steps, and for
    ///     each of them on a tie, so removing every reported require together keeps every such global in
    ///     the script's state. A global a file still required takes from the state counts as in use too.
    ///     So does one a file takes that a computed <c>require</c> may load, unless it loads the global itself.
    ///     A require whose value the script uses is never reported, nor one that alone loads a library
    ///     the project does not contain while a name in use has no known source: it may be that library.
    /// </summary>
    private static HashSet<string> EmitUnusedRequireDiagnostics(
        string documentUri,
        List<RequireCall> requireCalls,
        LuaFileNames ownNames,
        Func<string, bool> calledByGame,
        IReadOnlySet<string> engineNames,
        GameIndex index,
        LuaIndexedFileNames files,
        List<LspDiagnostic> diagnostics, IMessageCatalog messages)
    {
        var resolved = requireCalls.Where(r => r.ResolvedUri is not null).ToList();
        var unused = resolved.Select(r => r.ResolvedUri!).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var loads = unused.ToDictionary(uri => uri,
            uri => LuaTransitiveRequireResolver.GetDistances(uri, index.Documents), StringComparer.OrdinalIgnoreCase);

        unused.ExceptWith(resolved.Where(r => r.ValueUsed).Select(r => r.ResolvedUri!));
        unused.ExceptWith(Bringing(InUse, files.DefinedIn));
        // The index holds a file's functions, task forces and top-level assignments. What one of its
        // functions assigns and what it adds to a table is read off its parse, and only where a require
        // would be reported.
        if (unused.Count > 0) unused.ExceptWith(Bringing(InUse, files.GivenBy));

        var ownModules = requireCalls.Where(r => r.ResolvedUri is null)
            .Select(r => LuaIndexedFileNames.Unread(r.Arg)).ToList();
        var computed = new List<Takers>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        for (var before = 0; unused.Count > 0 && unused.Count != before;)
        {
            before = unused.Count;
            var loaded = loads.Where(l => !unused.Contains(l.Key)).SelectMany(l => l.Value.Keys)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
            var given = loaded.SelectMany(files.GivenBy).Concat(files.DefinedIn(documentUri))
                .Concat(ownNames.Gives).Concat(ownModules).ToHashSet(StringComparer.Ordinal);
            computed.AddRange(LoadedByComputedNames(documentUri, loaded, seen, index, files));
            var takers = computed.Prepend(new Takers(NamesOf(loaded, files), given)).ToList();
            var known = unused.SelectMany(uri => loads[uri].Keys).SelectMany(files.GivenBy).Concat(given)
                .ToHashSet(StringComparer.Ordinal);
            var ofUnknownSource = takers.SelectMany(t => t.Needed).Concat(ownNames.Needed)
                .Any(name => !known.Contains(name) && !engineNames.Contains(name));
            unused.ExceptWith(Bringing(
                name => !given.Contains(name) &&
                        (LuaIndexedFileNames.IsUnread(name) ? ofUnknownSource : takers.Any(t => t.Needs(name))),
                files.GivenBy));
        }

        foreach (var call in resolved.Where(r => unused.Contains(r.ResolvedUri!)))
            diagnostics.Add(LuaDiagnostic.At(DiagnosticIds.LuaUnusedRequire, call.Node.GetLocation(),
                    messages.Format("LuaGlobalScope_UnusedRequire", call.Arg)) with
                {
                    Tags = new Container<LspDiagnosticTag>(LspDiagnosticTag.Unnecessary)
                });

        return unused;

        bool InUse(string name)
        {
            return ownNames.Takes(name) || calledByGame(name);
        }

        // Each block of statements by itself, against the requires that have run whenever it runs: one in
        // a function may never run and replaces none outside of it.
        IEnumerable<string> Bringing(Func<string, bool> inUse, Func<string, IEnumerable<string>> namesIn)
        {
            var namesInUse = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
            return resolved.GroupBy(r => r.Block).SelectMany(block => BringingAName(
                resolved.Where(r => r.RunsWith(block.First())).Select(r => r.ResolvedUri!)
                    .Distinct(StringComparer.OrdinalIgnoreCase).ToDictionary(uri => uri, uri => loads[uri]),
                file => namesInUse.TryGetValue(file, out var names)
                    ? names
                    : namesInUse[file] = namesIn(file).Where(inUse).Distinct().ToList()));
        }
    }

    /// <summary>
    ///     The required files that bring a name in use in the fewest steps, each of them on a tie.
    /// </summary>
    /// <param name="loads">Each required file with every file it loads and the steps to it.</param>
    /// <param name="namesInUse">The names a file gives that are in use, each once.</param>
    private static IEnumerable<string> BringingAName(
        Dictionary<string, IReadOnlyDictionary<string, int>> loads,
        Func<string, IEnumerable<string>> namesInUse)
    {
        var closest = new Dictionary<string, (int Steps, List<string> Required)>(StringComparer.Ordinal);
        foreach (var (required, distances) in loads)
        foreach (var (file, steps) in distances)
        foreach (var name in namesInUse(file))
            if (!closest.TryGetValue(name, out var known) || steps < known.Steps)
                closest[name] = (steps, [required]);
            else if (steps == known.Steps)
                known.Required.Add(required);

        return closest.Values.SelectMany(c => c.Required);
    }

    /// <summary>Files loaded together and the names they find without the script.</summary>
    private sealed record Takers(List<LuaFileNames> Files, HashSet<string> Given)
    {
        public IEnumerable<string> Needed => Files.SelectMany(file => file.Needed).Where(name => !Given.Contains(name));

        public bool Needs(string name)
        {
            return !Given.Contains(name) && Files.Any(file => file.Needs(name));
        }
    }

    /// <summary>
    ///     Each file the computed requires of a script and the files it loads may load, with the files it
    ///     requires by name, and on through the computed requires of those. One the script loads anyway
    ///     takes its names from the script's state and is left out, as is one <paramref name="seen" />.
    /// </summary>
    private static IEnumerable<Takers> LoadedByComputedNames(string documentUri, HashSet<string> loaded,
        HashSet<string> seen, GameIndex index, LuaIndexedFileNames files)
    {
        var computed = LuaComputedRequires.Of(index.Documents);
        var pending = new Queue<string>(loaded.Append(documentUri).SelectMany(computed.FilesLoadedBy));
        while (pending.Count > 0)
        {
            var file = pending.Dequeue();
            if (!seen.Add(file)) continue;
            var together = LuaTransitiveRequireResolver.GetDistances(file, index.Documents).Keys.ToList();
            foreach (var next in together.SelectMany(computed.FilesLoadedBy)) pending.Enqueue(next);
            yield return new Takers(NamesOf(together.Where(uri => !loaded.Contains(uri)), files),
                together.SelectMany(files.GivenBy).ToHashSet(StringComparer.Ordinal));
        }
    }

    private static List<LuaFileNames> NamesOf(IEnumerable<string> uris, LuaIndexedFileNames files)
    {
        return uris.Select(files.Of).OfType<LuaFileNames>().ToList();
    }

    // ── phase 5: cyclic require ───────────────────────────────────────────────

    private static void EmitCyclicRequireDiagnostics(string documentUri,
        List<RequireCall> requireCalls,
        GameIndex index,
        List<LspDiagnostic> diagnostics, IMessageCatalog messages)
    {
        foreach (var (arg, resolvedUri, callNode) in requireCalls)
        {
            if (resolvedUri is null) continue;

            var transitiveOfRequired = LuaTransitiveRequireResolver.GetTransitiveDependencies(
                new HashSet<string>(StringComparer.OrdinalIgnoreCase) { resolvedUri },
                index.Documents);

            if (!transitiveOfRequired.Contains(documentUri)) continue;

            diagnostics.Add(LuaDiagnostic.At(DiagnosticIds.LuaCyclicRequire, callNode.GetLocation(),
                messages.Format("LuaGlobalScope_CyclicRequire", arg)));
        }
    }

    // ── phase 6: global override ──────────────────────────────────────────────

    private static void EmitGlobalOverrideDiagnostics(
        SyntaxNode root,
        GameIndex index,
        IReadOnlySet<string> transitiveRequiredUris,
        IReadOnlySet<string> sharedUris,
        List<LspDiagnostic> diagnostics, IMessageCatalog messages)
    {
        var requiredGlobalNames = new HashSet<string>(StringComparer.Ordinal);
        foreach (var uri in transitiveRequiredUris)
        {
            if (!sharedUris.Contains(uri)) continue;
            if (index.Documents.TryGetValue(uri, out var doc))
                foreach (var sym in doc.Symbols)
                    if (sym.Kind.IsLuaName())
                        requiredGlobalNames.Add(sym.Id);
        }

        foreach (var funcDecl in root.DescendantNodes().OfType<FunctionDeclarationStatementSyntax>())
        {
            if (funcDecl.Name is not SimpleFunctionNameSyntax simpleName) continue;
            var name = simpleName.Name.Text;
            if (!requiredGlobalNames.Contains(name)) continue;

            var hasOverride = funcDecl.GetFirstToken().LeadingTrivia
                .Any(t => t.ToFullString().TrimStart()
                    .StartsWith("---@Override", StringComparison.OrdinalIgnoreCase));
            if (hasOverride) continue;

            diagnostics.Add(LuaDiagnostic.At(DiagnosticIds.LuaRequiredGlobalOverridden,
                simpleName.Name.GetLocation(), messages.Format("LuaGlobalScope_OverridesRequired", name)));
        }
    }

    // ── phase 7: redundant require ────────────────────────────────────────────

    private static void EmitRedundantRequireDiagnostics(
        List<RequireCall> requireCalls,
        IReadOnlySet<string> unusedUris,
        GameIndex index,
        List<LspDiagnostic> diagnostics, IMessageCatalog messages)
    {
        var resolved = requireCalls.Where(r => r.ResolvedUri is not null).ToList();
        if (resolved.Count < 2) return;

        // An unused require is reported for removal, so it makes no require the script needs redundant.
        // A require the script needs nothing from is still covered by every other one.
        var used = resolved.Where(r => !unusedUris.Contains(r.ResolvedUri!)).ToList();

        // Removing a require whose value the script uses would take the value with it.
        foreach (var call in resolved.Where(r => !r.ValueUsed))
        {
            // resolvedUri is non-null here: `resolved` was filtered by r.ResolvedUri is not null.
            var thisUri = call.ResolvedUri!;

            // Compute the transitive closure of every OTHER direct require that has run whenever this one
            // runs: a require in a function may never run and covers none outside of it.
            var covering = (unusedUris.Contains(thisUri) ? resolved : used)
                .Where(r => !string.Equals(r.ResolvedUri, thisUri, StringComparison.OrdinalIgnoreCase) &&
                            r.RunsWith(call))
                .ToList();
            var otherUris = covering
                .Select(r => r.ResolvedUri!)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            var transitiveOfOthers = LuaTransitiveRequireResolver.GetTransitiveDependencies(
                otherUris, index.Documents);

            if (!transitiveOfOthers.Contains(thisUri)) continue;

            // Covered only under another spelling, this require runs the file again: that is the
            // two-spellings finding, not a redundant one.
            if (!SpellingsInChain(covering, index.Documents).TryGetValue(thisUri, out var spellings) ||
                !spellings.Contains(call.Arg))
                continue;

            // Find which direct require already covers this one (for the message).
            var coveringArg = covering.First(r =>
            {
                var t = LuaTransitiveRequireResolver.GetTransitiveDependencies(
                    new HashSet<string>(StringComparer.OrdinalIgnoreCase) { r.ResolvedUri! },
                    index.Documents);
                return t.Contains(thisUri);
            }).Arg;

            diagnostics.Add(LuaDiagnostic.At(DiagnosticIds.LuaRedundantRequire, call.Node.GetLocation(),
                messages.Format("LuaGlobalScope_RedundantRequire", call.Arg, coveringArg)));
        }
    }

    // ── phase 8: duplicate require ────────────────────────────────────────────

    private static void EmitDuplicateRequireDiagnostics(
        List<RequireCall> requireCalls,
        List<LspDiagnostic> diagnostics, IMessageCatalog messages)
    {
        // Key: the file and the name exactly as written. The game remembers a required file by that
        // name, so only the same spelling is a duplicate that does nothing; another spelling runs the
        // file again and is the two-spellings finding. A call in a function may never have run, so it
        // makes none outside of it a duplicate.
        var seen = new Dictionary<(string File, string Name), List<RequireCall>>();

        foreach (var rc in requireCalls)
        {
            var key = (rc.ResolvedUri?.ToLowerInvariant() ?? string.Empty, rc.Arg);
            if (!seen.TryGetValue(key, out var earlier)) seen[key] = earlier = [];
            if (earlier.FirstOrDefault(call => call.RunsWith(rc)) is not { } first)
            {
                earlier.Add(rc);
                continue;
            }

            if (rc.ValueUsed) continue;

            var firstLine = first.Node.GetLocation().GetLineSpan().StartLinePosition.Line + 1;
            diagnostics.Add(LuaDiagnostic.At(DiagnosticIds.LuaDuplicateRequire, rc.Node.GetLocation(),
                messages.Format("LuaGlobalScope_DuplicateRequire", rc.Arg, firstLine)));
        }
    }

    // ── phase 9: one file under two spellings ─────────────────────────────────

    // Measured: the game keys a required file by its name exactly as written but finds the file
    // without regard to case, so every spelling of one file in a script's chain runs it once more.
    private static void EmitTwoSpellingsDiagnostics(
        List<RequireCall> requireCalls, IReadOnlyDictionary<string, DocumentIndex> documents,
        List<LspDiagnostic> diagnostics, IMessageCatalog messages)
    {
        var spellings = SpellingsInChain(requireCalls, documents);
        foreach (var (arg, resolvedUri, callNode) in requireCalls)
        {
            if (resolvedUri is null || !spellings.TryGetValue(resolvedUri, out var names)) continue;
            var other = names.Where(name => !string.Equals(name, arg, StringComparison.Ordinal))
                .Order(StringComparer.Ordinal).FirstOrDefault();
            if (other is null) continue;

            diagnostics.Add(LuaDiagnostic.At(DiagnosticIds.LuaRequiredUnderTwoSpellings, callNode.GetLocation(),
                messages.Format("LuaGlobalScope_RequiredUnderTwoSpellings", arg,
                    Path.GetFileName(Uri.UnescapeDataString(resolvedUri)), other)));
        }
    }

    /// <summary>
    ///     Every file the given requires reach, directly or through the files they require, with the
    ///     names it is required under, compared exactly as the game compares them.
    /// </summary>
    private static Dictionary<string, HashSet<string>> SpellingsInChain(
        IEnumerable<RequireCall> requireCalls, IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        var spellings = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
        var pending = new Queue<string>();
        foreach (var call in requireCalls) Note(call.Arg, call.ResolvedUri);
        while (pending.TryDequeue(out var uri))
            if (documents.TryGetValue(uri, out var doc) && !doc.RequireArgs.IsDefaultOrEmpty)
                foreach (var arg in doc.RequireArgs)
                    Note(arg, LuaRequireResolver.Resolve(arg, documents));
        return spellings;

        void Note(string name, string? uri)
        {
            if (uri is null) return;
            if (!spellings.TryGetValue(uri, out var names))
            {
                spellings[uri] = names = new HashSet<string>(StringComparer.Ordinal);
                pending.Enqueue(uri);
            }

            names.Add(name);
        }
    }

    // ── locally bound names ───────────────────────────────────────────────────

    private static HashSet<string> CollectLocallyBoundNames(
        SyntaxNode root, GameIndex index, string documentUri)
    {
        var names = new HashSet<string>(StringComparer.Ordinal);

        // 1. Globals declared in this file (from the workspace index).
        foreach (var s in LuaNamesOf(index))
            if (s.Origin is FileOrigin fo &&
                string.Equals(fo.Uri, documentUri, StringComparison.OrdinalIgnoreCase))
                names.Add(s.Id);

        // 2. Local variable declarations: local x, y = ...
        foreach (var lv in root.DescendantNodes().OfType<LocalVariableDeclarationStatementSyntax>())
        foreach (var decl in lv.Names)
            names.Add(decl.Name);

        // 3. Local function declarations: local function Foo() end
        foreach (var lf in root.DescendantNodes().OfType<LocalFunctionDeclarationStatementSyntax>())
            names.Add(lf.Name.Name);

        // 4. Function parameters in all function declarations (global and local) and function values.
        foreach (var funcDecl in root.DescendantNodes().OfType<FunctionDeclarationStatementSyntax>())
            CollectParameterNames(funcDecl.Parameters, names);
        foreach (var localFunc in root.DescendantNodes().OfType<LocalFunctionDeclarationStatementSyntax>())
            CollectParameterNames(localFunc.Parameters, names);
        foreach (var value in root.DescendantNodes().OfType<AnonymousFunctionExpressionSyntax>())
            CollectParameterNames(value.Parameters, names);

        // 5. Loop variables: for i = 1, n and for k, v in pairs(t).
        foreach (var numeric in root.DescendantNodes().OfType<NumericForStatementSyntax>())
            names.Add(numeric.Identifier.Name);
        foreach (var generic in root.DescendantNodes().OfType<GenericForStatementSyntax>())
        foreach (var identifier in generic.Identifiers)
            names.Add(identifier.Name);

        // 6. Globals the file assigns itself, inside a function too: the value it reads is its own.
        foreach (var assignment in root.DescendantNodes().OfType<AssignmentStatementSyntax>())
        foreach (var variable in assignment.Variables)
            if (variable is IdentifierNameSyntax identifier)
                names.Add(identifier.Name);

        return names;
    }

    private static void CollectParameterNames(ParameterListSyntax? paramList, HashSet<string> names)
    {
        if (paramList is null) return;
        foreach (var p in paramList.Parameters)
            if (p is NamedParameterSyntax np)
                names.Add(np.Identifier.Text);
    }

    // ── phase 1 ───────────────────────────────────────────────────────────────

    private sealed record RequireCall(string Arg, string? ResolvedUri, FunctionCallExpressionSyntax Node)
    {
        /// <summary>The call is part of a statement that uses what it returns, not a statement of its own.</summary>
        public bool ValueUsed => Node.Parent is not ExpressionStatementSyntax;

        /// <summary>The statements the call stands among: the file's, a function's or a branch's.</summary>
        public StatementListSyntax Block { get; } = Node.Ancestors().OfType<StatementListSyntax>().First();

        /// <summary>Whether this call has a part in every run of <paramref name="other" />'s block.</summary>
        public bool RunsWith(RequireCall other)
        {
            return other.Node.Ancestors().Contains(Block);
        }
    }
}
