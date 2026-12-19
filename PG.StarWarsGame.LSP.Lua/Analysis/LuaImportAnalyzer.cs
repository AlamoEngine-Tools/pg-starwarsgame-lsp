// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Loretta.CodeAnalysis;
using Loretta.CodeAnalysis.Lua;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using LspDiagnostic = OmniSharp.Extensions.LanguageServer.Protocol.Models.Diagnostic;

namespace PG.StarWarsGame.LSP.Lua.Analysis;

internal static class LuaImportAnalyzer
{
    private static readonly LuaParseOptions s_parseOptions = new(LuaSyntaxOptions.Lua51);

    public static IReadOnlyList<LspDiagnostic> Analyze(
        string documentUri, string text, IReadOnlyDictionary<string, DocumentIndex> documents, IFileHelper fileHelper,
        IMessageCatalog messages, AssetNameTable? names = null)
    {
        return Analyze(documentUri, LuaSyntaxTree.ParseText(text, s_parseOptions), documents, fileHelper,
            messages, names ?? AssetNameTable.Empty);
    }

    /// <summary>The unresolved requires of a script.</summary>
    /// <param name="documentUri">The script.</param>
    /// <param name="tree">Its syntax tree.</param>
    /// <param name="documents">Every indexed document: the project's and its dependencies'.</param>
    /// <param name="fileHelper">The URI normalization of the server.</param>
    /// <param name="messages">The message catalogue.</param>
    /// <param name="names">
    ///     The resolver's name table, which names every script the game ships (#498). The game packs its
    ///     Lua libraries into its archives, so a mod that requires one carries no copy of it and no
    ///     document is indexed for it - the game loads it all the same.
    /// </param>
    public static IReadOnlyList<LspDiagnostic> Analyze(
        string documentUri, SyntaxTree tree, IReadOnlyDictionary<string, DocumentIndex> documents,
        IFileHelper fileHelper, IMessageCatalog messages, AssetNameTable names)
    {
        var root = tree.GetRoot();
        var diagnostics = new List<LspDiagnostic>();

        // A relative name is searched like any other (measured): a require that reaches no project
        // script is a real error unless the game ships a script where the name leads.
        foreach (var (call, module, _) in LuaRequireCalls.In(root))
            if (LuaRequireResolver.Resolve(module, documents) is null && !names.ScriptsNamed(module).Any())
                diagnostics.Add(LuaDiagnostic.At(DiagnosticIds.LuaUnresolvedModule, call.GetLocation(),
                    messages.Format("LuaImport_CannotFindModule", module)));

        return diagnostics;
    }
}