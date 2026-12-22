// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Loretta.CodeAnalysis;
using Loretta.CodeAnalysis.Lua;
using Loretta.CodeAnalysis.Lua.Syntax;
using Newtonsoft.Json.Linq;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Lua.Schema;
using LspDiagnostic = OmniSharp.Extensions.LanguageServer.Protocol.Models.Diagnostic;
using LspDiagnosticCode = OmniSharp.Extensions.LanguageServer.Protocol.Models.DiagnosticCode;
using LspDiagnosticTag = OmniSharp.Extensions.LanguageServer.Protocol.Models.DiagnosticTag;
using LspPosition = OmniSharp.Extensions.LanguageServer.Protocol.Models.Position;
using LspRange = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Lua.Analysis;

internal static class LuaGlobalScopeAnalyzer
{
    private static readonly LuaParseOptions s_parseOptions = new(LuaSyntaxOptions.Lua51);

    public static IReadOnlyList<LspDiagnostic> Analyze(
        string documentUri, string text, GameIndex index, ILuaApiSchemaProvider schemaProvider,
        IFileHelper fileHelper, IMessageCatalog messages)
    {
        return Analyze(documentUri, LuaSyntaxTree.ParseText(text, s_parseOptions), index, schemaProvider,
            fileHelper, messages);
    }

    public static IReadOnlyList<LspDiagnostic> Analyze(
        string documentUri, SyntaxTree tree, GameIndex index, ILuaApiSchemaProvider schemaProvider,
        IFileHelper fileHelper, IMessageCatalog messages)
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
            requiredUris, index.Documents, fileHelper);

        // Compute the shared URIs (Tier 1 library + Tier 2 dependency files) once for
        // sandbox isolation - standalone files' globals must not bleed into other files.
        var sharedUris = LuaFileClassifier.GetSharedUris(index.Documents, fileHelper);

        // Phase 2: collect all identifier names used in this file.
        var usedIdentifiers = CollectUsedIdentifiers(root);

        // Phase 3: missing-require diagnostics (uses transitive set + locallyBound skip).
        EmitMissingRequireDiagnostics(
            root, documentUri, index, schemaProvider,
            locallyBound, transitiveRequiredUris, sharedUris, new Requirers(index.Documents),
            InsertionPoint(tree, requireCalls), diagnostics, messages);

        // Phase 4: unused-require diagnostics (each used global counts for its closest require).
        var unusedUris = EmitUnusedRequireDiagnostics(requireCalls, usedIdentifiers, index, diagnostics, messages);

        // Phase 5: cyclic-require diagnostics.
        EmitCyclicRequireDiagnostics(documentUri, requireCalls, index, fileHelper, diagnostics, messages);

        // Phase 6: global override diagnostics.
        EmitGlobalOverrideDiagnostics(root, index, transitiveRequiredUris, sharedUris, diagnostics, messages);

        // Phase 7: redundant require diagnostics.
        EmitRedundantRequireDiagnostics(requireCalls, unusedUris, index, fileHelper, diagnostics, messages);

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

        foreach (var call in root.DescendantNodes().OfType<FunctionCallExpressionSyntax>())
        {
            if (call.Expression is not IdentifierNameSyntax { Name: "require" }) continue;

            var arg = ExtractStringArg(call);
            if (arg is null) continue;

            var resolved = LuaRequireResolver.Resolve(arg, documents);
            calls.Add(new RequireCall(arg, resolved, call));
        }

        return calls;
    }

    // ── phase 2 ───────────────────────────────────────────────────────────────

    private static HashSet<string> CollectUsedIdentifiers(SyntaxNode root)
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var id in root.DescendantNodes().OfType<IdentifierNameSyntax>())
            names.Add(id.Name);
        return names;
    }

    // ── phase 3: missing require ──────────────────────────────────────────────

    private static void EmitMissingRequireDiagnostics(
        SyntaxNode root,
        string documentUri,
        GameIndex index,
        ILuaApiSchemaProvider schemaProvider,
        HashSet<string> locallyBound,
        IReadOnlySet<string> requiredUris,
        IReadOnlySet<string> sharedUris,
        Requirers requirers,
        RequireInsertion insertAt,
        List<LspDiagnostic> diagnostics, IMessageCatalog messages)
    {
        // Build a map from LuaGlobal name → defining URIs (library/dependency files only).
        var luaGlobalsByName = BuildLuaGlobalsMap(index, documentUri, sharedUris);
        // A shared file runs in the state of every script requiring it, so a name one of those
        // states holds - a hook such as Definitions, which the library calls and the script defines -
        // is in scope there. The holder is most often a script of its own, never in the map above.
        var holders = sharedUris.Contains(documentUri) ? requirers.OfOrSelf(documentUri) : null;
        HashSet<string>? heldNames = null;

        // Track names already warned about to deduplicate across occurrences.
        var warned = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var id in root.DescendantNodes().OfType<IdentifierNameSyntax>())
        {
            var name = id.Name;

            // What the engine itself links - its functions and the standard library it opens -
            // comes from the stubs, never from a Lua version's list: the engine opens a subset.
            if (schemaProvider.DeclaredGlobalNames.Contains(name)) continue;
            if (locallyBound.Contains(name)) continue;
            if (!luaGlobalsByName.TryGetValue(name, out var defUris)) continue;
            // No warning if at least one defining file is in the transitive require closure.
            if (defUris.Any(uri => requiredUris.Contains(uri))) continue;
            if (holders is not null && defUris.Any(uri => holders.Overlaps(requirers.OfOrSelf(uri)))) continue;
            if (holders is not null && (heldNames ??= NamesDefinedIn(index, holders)).Contains(name)) continue;

            if (!warned.Add(name)) continue;

            var span = id.GetLocation().GetLineSpan();
            var start = span.StartLinePosition;
            var end = span.EndLinePosition;
            var filename = Path.GetFileNameWithoutExtension(defUris[0]);

            diagnostics.Add(new LspDiagnostic
            {
                Severity = DiagnosticIds.LuaGlobalNotRequired.DeclaredLevel.ToLsp(),
                Code = new LspDiagnosticCode(DiagnosticIds.LuaGlobalNotRequired.ToString()),
                Message = messages.Format("LuaGlobalScope_DefinedInNotRequired", name, filename),
                Range = new LspRange(
                    new LspPosition(start.Line, start.Character),
                    new LspPosition(end.Line, end.Character)),
                Source = AppProperties.LspServerId,
                Data = AddRequireData(defUris, index, insertAt)
            });
        }
    }

    /// <summary>
    ///     Where a new <c>require</c> goes: on the line after the script's last top-level
    ///     <c>require</c>, at the end of that line behind a line break when nothing follows it, and at
    ///     the top of a script that has none.
    /// </summary>
    private static RequireInsertion InsertionPoint(SyntaxTree tree, List<RequireCall> requireCalls)
    {
        var ends = requireCalls
            .Select(r => r.Node.Ancestors().OfType<StatementSyntax>().FirstOrDefault())
            .Where(statement => statement?.Parent?.Parent is CompilationUnitSyntax)
            .Select(statement => statement!.GetLocation().GetLineSpan().EndLinePosition)
            .ToList();
        if (ends.Count == 0) return new RequireInsertion(0, 0, "");

        var last = ends.MaxBy(end => end.Line);
        return last.Line + 1 < tree.GetText().Lines.Count
            ? new RequireInsertion(last.Line + 1, 0, "")
            : new RequireInsertion(last.Line, last.Character, "\n");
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
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (id, symbols) in index.WorkspaceDefinitions)
            if (symbols.Any(s => s.Kind == GameSymbolKind.LuaGlobal && s.Origin is FileOrigin fo &&
                                 files.Contains(fo.Uri)))
                names.Add(id);
        return names;
    }

    /// <summary>The files requiring a file, transitively: the states that hold it are theirs.</summary>
    private sealed class Requirers(IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        private readonly Dictionary<string, HashSet<string>> _cache = new(StringComparer.OrdinalIgnoreCase);
        private Dictionary<string, List<string>>? _requiredBy;

        /// <summary>The file and every file requiring it, transitively.</summary>
        public HashSet<string> OfOrSelf(string uri)
        {
            if (_cache.TryGetValue(uri, out var cached)) return cached;
            var requiredBy = _requiredBy ??= RequiredBy();
            var found = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var pending = new Queue<string>([uri]);
            while (pending.Count > 0)
            {
                var file = pending.Dequeue();
                if (!found.Add(file) || !requiredBy.TryGetValue(file, out var callers)) continue;
                foreach (var caller in callers) pending.Enqueue(caller);
            }

            return _cache[uri] = found;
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

    // Returns a map: LuaGlobal name → list of defining file URIs.
    // Only includes globals from shared files (Tier 1 libraries and Tier 2 dependencies).
    // Standalone files' globals are excluded to prevent cross-sandbox bleed.
    private static Dictionary<string, List<string>> BuildLuaGlobalsMap(
        GameIndex index, string documentUri, IReadOnlySet<string> sharedUris)
    {
        var map = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
        foreach (var (id, symbols) in index.WorkspaceDefinitions)
        foreach (var sym in symbols)
        {
            if (sym.Kind != GameSymbolKind.LuaGlobal) continue;
            if (sym.Origin is not FileOrigin fo) continue;
            if (string.Equals(fo.Uri, documentUri, StringComparison.OrdinalIgnoreCase)) continue;
            if (!sharedUris.Contains(fo.Uri)) continue;

            if (!map.TryGetValue(id, out var uris))
                map[id] = uris = new List<string>(1);
            if (!uris.Contains(fo.Uri, StringComparer.OrdinalIgnoreCase))
                uris.Add(fo.Uri);
        }

        return map;
    }

    // ── phase 4: unused require ───────────────────────────────────────────────

    /// <summary>
    ///     Reports each <c>require</c> no used global needs, and returns the files they load. A used
    ///     global counts for the require that reaches a file defining it in the fewest steps, and for
    ///     each of them on a tie, so removing every reported require together keeps every global the
    ///     script uses in its state.
    /// </summary>
    private static HashSet<string> EmitUnusedRequireDiagnostics(
        List<RequireCall> requireCalls,
        HashSet<string> usedIdentifiers,
        GameIndex index,
        List<LspDiagnostic> diagnostics, IMessageCatalog messages)
    {
        var required = requireCalls
            .Where(r => r.ResolvedUri is not null)
            .Select(r => r.ResolvedUri!)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        // For each required file, the used globals it brings and in how few steps; for each global, the fewest.
        var reach = new Dictionary<string, Dictionary<string, int>>(StringComparer.OrdinalIgnoreCase);
        var closest = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        foreach (var uri in required)
        {
            var brings = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            foreach (var (file, steps) in LuaTransitiveRequireResolver.GetDistances(uri, index.Documents))
            {
                if (!index.Documents.TryGetValue(file, out var doc)) continue;
                foreach (var symbol in doc.Symbols)
                {
                    if (symbol.Kind != GameSymbolKind.LuaGlobal || !usedIdentifiers.Contains(symbol.Id)) continue;
                    if (!brings.TryGetValue(symbol.Id, out var known) || steps < known) brings[symbol.Id] = steps;
                }
            }

            reach[uri] = brings;
            foreach (var (name, steps) in brings)
                if (!closest.TryGetValue(name, out var known) || steps < known)
                    closest[name] = steps;
        }

        var unused = required
            .Where(uri => !reach[uri].Any(brought => brought.Value == closest[brought.Key]))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        foreach (var (arg, resolvedUri, callNode) in requireCalls)
        {
            if (resolvedUri is null || !unused.Contains(resolvedUri)) continue;

            var span = callNode.GetLocation().GetLineSpan();
            var start = span.StartLinePosition;
            var end = span.EndLinePosition;

            diagnostics.Add(new LspDiagnostic
            {
                Severity = DiagnosticIds.LuaUnusedRequire.DeclaredLevel.ToLsp(),
                Code = new LspDiagnosticCode(DiagnosticIds.LuaUnusedRequire.ToString()),
                Message = messages.Format("LuaGlobalScope_UnusedRequire", arg),
                Range = new LspRange(
                    new LspPosition(start.Line, start.Character),
                    new LspPosition(end.Line, end.Character)),
                Source = AppProperties.LspServerId,
                Tags = new Container<LspDiagnosticTag>(LspDiagnosticTag.Unnecessary)
            });
        }

        return unused;
    }

    // ── phase 5: cyclic require ───────────────────────────────────────────────

    private static void EmitCyclicRequireDiagnostics(
        string documentUri,
        List<RequireCall> requireCalls,
        GameIndex index,
        IFileHelper fileHelper,
        List<LspDiagnostic> diagnostics, IMessageCatalog messages)
    {
        foreach (var (arg, resolvedUri, callNode) in requireCalls)
        {
            if (resolvedUri is null) continue;

            var transitiveOfRequired = LuaTransitiveRequireResolver.GetTransitiveDependencies(
                new HashSet<string>(StringComparer.OrdinalIgnoreCase) { resolvedUri },
                index.Documents,
                fileHelper);

            if (!transitiveOfRequired.Contains(documentUri)) continue;

            var span = callNode.GetLocation().GetLineSpan();
            var start = span.StartLinePosition;
            var end = span.EndLinePosition;

            diagnostics.Add(new LspDiagnostic
            {
                Severity = DiagnosticIds.LuaCyclicRequire.DeclaredLevel.ToLsp(),
                Code = new LspDiagnosticCode(DiagnosticIds.LuaCyclicRequire.ToString()),
                Message = messages.Format("LuaGlobalScope_CyclicRequire", arg),
                Range = new LspRange(
                    new LspPosition(start.Line, start.Character),
                    new LspPosition(end.Line, end.Character)),
                Source = AppProperties.LspServerId
            });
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
        var requiredGlobalNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var uri in transitiveRequiredUris)
        {
            if (!sharedUris.Contains(uri)) continue;
            if (index.Documents.TryGetValue(uri, out var doc))
                foreach (var sym in doc.Symbols)
                    if (sym.Kind == GameSymbolKind.LuaGlobal)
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

            var nameSpan = simpleName.Name.GetLocation().GetLineSpan();
            var start = nameSpan.StartLinePosition;
            var end = nameSpan.EndLinePosition;

            diagnostics.Add(new LspDiagnostic
            {
                Severity = DiagnosticIds.LuaRequiredGlobalOverridden.DeclaredLevel.ToLsp(),
                Code = new LspDiagnosticCode(DiagnosticIds.LuaRequiredGlobalOverridden.ToString()),
                Message = messages.Format("LuaGlobalScope_OverridesRequired", name),
                Range = new LspRange(
                    new LspPosition(start.Line, start.Character),
                    new LspPosition(end.Line, end.Character)),
                Source = AppProperties.LspServerId
            });
        }
    }

    // ── phase 7: redundant require ────────────────────────────────────────────

    private static void EmitRedundantRequireDiagnostics(
        List<RequireCall> requireCalls,
        IReadOnlySet<string> unusedUris,
        GameIndex index,
        IFileHelper fileHelper,
        List<LspDiagnostic> diagnostics, IMessageCatalog messages)
    {
        var resolved = requireCalls.Where(r => r.ResolvedUri is not null).ToList();
        if (resolved.Count < 2) return;

        // An unused require is reported for removal, so it makes no require the script needs redundant.
        // A require the script needs nothing from is still covered by every other one.
        var used = resolved.Where(r => !unusedUris.Contains(r.ResolvedUri!)).ToList();

        foreach (var (arg, resolvedUri, callNode) in resolved)
        {
            // resolvedUri is non-null here: `resolved` was filtered by r.ResolvedUri is not null.
            var thisUri = resolvedUri!;

            // Compute the transitive closure of every OTHER direct require.
            var covering = unusedUris.Contains(thisUri) ? resolved : used;
            var otherUris = covering
                .Where(r => !string.Equals(r.ResolvedUri, thisUri, StringComparison.OrdinalIgnoreCase))
                .Select(r => r.ResolvedUri!)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            var transitiveOfOthers = LuaTransitiveRequireResolver.GetTransitiveDependencies(
                otherUris, index.Documents, fileHelper);

            if (!transitiveOfOthers.Contains(thisUri)) continue;

            // Covered only under another spelling, this require runs the file again: that is the
            // two-spellings finding, not a redundant one.
            var others = requireCalls.Where(r =>
                (unusedUris.Contains(thisUri) || r.ResolvedUri is null || !unusedUris.Contains(r.ResolvedUri)) &&
                !string.Equals(r.ResolvedUri, thisUri, StringComparison.OrdinalIgnoreCase));
            if (!SpellingsInChain(others, index.Documents).TryGetValue(thisUri, out var spellings) ||
                !spellings.Contains(arg))
                continue;

            // Find which direct require already covers this one (for the message).
            var coveringArg = covering
                .Where(r => !string.Equals(r.ResolvedUri, thisUri, StringComparison.OrdinalIgnoreCase))
                .FirstOrDefault(r =>
                {
                    var t = LuaTransitiveRequireResolver.GetTransitiveDependencies(
                        new HashSet<string>(StringComparer.OrdinalIgnoreCase) { r.ResolvedUri! },
                        index.Documents, fileHelper);
                    return t.Contains(thisUri);
                })!.Arg;

            var span = callNode.GetLocation().GetLineSpan();
            var start = span.StartLinePosition;
            var end = span.EndLinePosition;

            diagnostics.Add(new LspDiagnostic
            {
                Code = new LspDiagnosticCode(DiagnosticIds.LuaRedundantRequire.ToString()),
                Severity = DiagnosticIds.LuaRedundantRequire.DeclaredLevel.ToLsp(),
                Message =
                    messages.Format("LuaGlobalScope_RedundantRequire", arg, coveringArg),
                Range = new LspRange(
                    new LspPosition(start.Line, start.Character),
                    new LspPosition(end.Line, end.Character)),
                Source = AppProperties.LspServerId
            });
        }
    }

    // ── phase 8: duplicate require ────────────────────────────────────────────

    private static void EmitDuplicateRequireDiagnostics(
        List<RequireCall> requireCalls,
        List<LspDiagnostic> diagnostics, IMessageCatalog messages)
    {
        // Key: the file and the name exactly as written. The game remembers a required file by that
        // name, so only the same spelling is a duplicate that does nothing; another spelling runs the
        // file again and is the two-spellings finding.
        var seen = new Dictionary<(string File, string Name), RequireCall>();

        foreach (var rc in requireCalls)
        {
            var key = (rc.ResolvedUri?.ToLowerInvariant() ?? string.Empty, rc.Arg);
            if (!seen.TryGetValue(key, out var first))
            {
                seen[key] = rc;
                continue;
            }

            var firstLine = first.Node.GetLocation().GetLineSpan().StartLinePosition.Line + 1;
            var span = rc.Node.GetLocation().GetLineSpan();
            var start = span.StartLinePosition;
            var end = span.EndLinePosition;

            diagnostics.Add(new LspDiagnostic
            {
                Code = new LspDiagnosticCode(DiagnosticIds.LuaDuplicateRequire.ToString()),
                Severity = DiagnosticIds.LuaDuplicateRequire.DeclaredLevel.ToLsp(),
                Message = messages.Format("LuaGlobalScope_DuplicateRequire", rc.Arg, firstLine),
                Range = new LspRange(
                    new LspPosition(start.Line, start.Character),
                    new LspPosition(end.Line, end.Character)),
                Source = AppProperties.LspServerId
            });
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

            var span = callNode.GetLocation().GetLineSpan();
            diagnostics.Add(new LspDiagnostic
            {
                Code = new LspDiagnosticCode(DiagnosticIds.LuaRequiredUnderTwoSpellings.ToString()),
                Severity = DiagnosticIds.LuaRequiredUnderTwoSpellings.DeclaredLevel.ToLsp(),
                Message = messages.Format("LuaGlobalScope_RequiredUnderTwoSpellings", arg,
                    Path.GetFileName(Uri.UnescapeDataString(resolvedUri)), other),
                Range = new LspRange(
                    new LspPosition(span.StartLinePosition.Line, span.StartLinePosition.Character),
                    new LspPosition(span.EndLinePosition.Line, span.EndLinePosition.Character)),
                Source = AppProperties.LspServerId
            });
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

    // ── utilities ─────────────────────────────────────────────────────────────

    private static string? ExtractStringArg(FunctionCallExpressionSyntax call)
    {
        if (call.Argument is StringFunctionArgumentSyntax strArg)
            return strArg.Expression.Token.ValueText;

        if (call.Argument is ExpressionListFunctionArgumentSyntax exprList &&
            exprList.Expressions.FirstOrDefault() is LiteralExpressionSyntax lit)
            return lit.Token.ValueText;

        return null;
    }

    // ── locally bound names ───────────────────────────────────────────────────

    private static HashSet<string> CollectLocallyBoundNames(
        SyntaxNode root, GameIndex index, string documentUri)
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        // 1. Globals declared in this file (from the workspace index).
        foreach (var (id, syms) in index.WorkspaceDefinitions)
            if (syms.Any(s => s.Kind == GameSymbolKind.LuaGlobal &&
                              s.Origin is FileOrigin fo &&
                              string.Equals(fo.Uri, documentUri, StringComparison.OrdinalIgnoreCase)))
                names.Add(id);

        // 2. Local variable declarations: local x, y = ...
        foreach (var lv in root.DescendantNodes().OfType<LocalVariableDeclarationStatementSyntax>())
        foreach (var decl in lv.Names)
            names.Add(decl.Name);

        // 3. Local function declarations: local function Foo() end
        foreach (var lf in root.DescendantNodes().OfType<LocalFunctionDeclarationStatementSyntax>())
            names.Add(lf.Name.Name);

        // 4. Function parameters in all function declarations (global and local).
        foreach (var funcDecl in root.DescendantNodes().OfType<FunctionDeclarationStatementSyntax>())
            CollectParameterNames(funcDecl.Parameters, names);
        foreach (var localFunc in root.DescendantNodes().OfType<LocalFunctionDeclarationStatementSyntax>())
            CollectParameterNames(localFunc.Parameters, names);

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

    private sealed record RequireCall(string Arg, string? ResolvedUri, FunctionCallExpressionSyntax Node);
}