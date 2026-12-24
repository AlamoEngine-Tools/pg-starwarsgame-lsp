// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Enumeration;
using System.Runtime.CompilerServices;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Lua.Analysis;

/// <summary>
///     The files the project's computed <c>require</c>s may load, as a plugin loader's
///     <c>require(folder .. "/" .. name .. "/init")</c> does.
/// </summary>
/// <remarks>
///     Which file such a call loads is known only while the script runs, so every library file no script
///     requires by its name counts, for the calls whose name fits it most closely: a bare
///     <c>require(name)</c> fits every file, and it is no loader of the plugins another call names. A
///     file required by its name runs in the states known to require it, and the game starts a script of
///     its other directories itself.
/// </remarks>
internal sealed class LuaComputedRequires
{
    // An index snapshot's document map is immutable: built once per snapshot, as LuaRequireResolver does.
    private static readonly ConditionalWeakTable<IReadOnlyDictionary<string, DocumentIndex>, LuaComputedRequires>
        s_known = new();

    private readonly ILookup<string, string> _files;
    private readonly ILookup<string, string> _scripts;

    private LuaComputedRequires(IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        var loads = LoadsIn(documents);
        _files = loads.ToLookup(l => l.Script, l => l.File, StringComparer.OrdinalIgnoreCase);
        _scripts = loads.ToLookup(l => l.File, l => l.Script, StringComparer.OrdinalIgnoreCase);
    }

    public static LuaComputedRequires Of(IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        return s_known.GetValue(documents, d => new LuaComputedRequires(d));
    }

    /// <summary>The files a script's computed requires may load.</summary>
    public IEnumerable<string> FilesLoadedBy(string scriptUri)
    {
        return _files[scriptUri];
    }

    /// <summary>The scripts whose computed requires may load a file.</summary>
    public IEnumerable<string> ScriptsLoading(string fileUri)
    {
        return _scripts[fileUri];
    }

    private static List<(string Script, string File)> LoadsIn(IReadOnlyDictionary<string, DocumentIndex> documents)
    {
        var scripts = documents.Values.Where(doc => !doc.ComputedRequires.IsDefaultOrEmpty).ToList();
        if (scripts.Count == 0) return [];

        var requiredByName = documents.Values.Where(doc => !doc.RequireArgs.IsDefaultOrEmpty)
            .SelectMany(doc => doc.RequireArgs).Distinct(StringComparer.Ordinal)
            .Select(name => LuaRequireResolver.Resolve(name, documents)).OfType<string>()
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        var files = documents.Keys
            .Where(uri => LuaFileClassifier.IsLibraryUri(uri) && !requiredByName.Contains(uri))
            .Select(uri => (Uri: uri, Name: LuaRequireResolver.NameFor(uri, documents)))
            .Where(file => file.Name is not null)
            .ToList();

        // The calls by the length of the text they are written with, the longest first: the closest fits.
        var calls = scripts
            .SelectMany(script => script.ComputedRequires, (script, name) => (Script: script.DocumentUri, Name: name))
            .Distinct()
            .GroupBy(call => call.Name.Count(c => c != '*'))
            .OrderByDescending(length => length.Key)
            .Select(length => length.ToList())
            .ToList();

        return files.SelectMany(file => calls
                .Select(length => length
                    .Where(call => FileSystemName.MatchesSimpleExpression(call.Name, file.Name))
                    .Select(call => (call.Script, file.Uri)).ToList())
                .FirstOrDefault(fitting => fitting.Count > 0) ?? [])
            .ToList();
    }
}
