// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Server.Story;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     Everything the Mod Browser lists (#270), by page: every indexed entry once, as the definition
///     the game uses - the highest layer's, else the game's own.
/// </summary>
/// <remarks>
///     Built once per <see cref="GameIndex" /> instance and kept beside it: an index never changes,
///     a change is a new index. Kinds rest on the behaviours, flags and unit lists the index already
///     holds, so no row reads a file. Relations are not here; they are computed for one entry when it
///     is opened.
/// </remarks>
public sealed class SymbolCatalog
{
    private const string GameObjectType = GameTypeNames.GameObjectType;

    private static readonly string[] s_audioExtensions = [".wav", ".mp3"];

    private readonly Dictionary<string, IReadOnlyList<string>> _outlines;

    private readonly Dictionary<string, List<SymbolRow>> _pages;

    // Every XML object's rows by id: one id may name objects of several types, one row each.
    private readonly Dictionary<string, List<SymbolRow>> _xmlById;
    private readonly Dictionary<string, Dictionary<string, SymbolRow>> _byName;
    private readonly IReadOnlyList<string> _kinds;

    private SymbolCatalog(Dictionary<string, List<SymbolRow>> pages, Dictionary<string, IReadOnlyList<string>> outlines,
        IReadOnlyList<string> kinds)
    {
        _pages = pages;
        _outlines = outlines;
        _kinds = kinds;
        _xmlById = new Dictionary<string, List<SymbolRow>>(StringComparer.OrdinalIgnoreCase);
        _byName = new Dictionary<string, Dictionary<string, SymbolRow>>(StringComparer.Ordinal);
        foreach (var (page, rows) in pages)
        {
            var byName = _byName[page] = new Dictionary<string, SymbolRow>(StringComparer.OrdinalIgnoreCase);
            foreach (var row in rows)
            {
                byName.TryAdd(row.Name, row);
                if (!page.StartsWith("xml:", StringComparison.Ordinal)) continue;
                if (!_xmlById.TryGetValue(row.Id, out var same)) _xmlById[row.Id] = same = [];
                same.Add(row);
            }
        }
    }

    /// <summary>The catalog of an index, built on first use and kept as long as the index is.</summary>
    /// <param name="index">The index the catalog is built from and kept on.</param>
    /// <param name="names">The resolver's name table over the same index, which lists its assets (#498).</param>
    /// <param name="schema">The schema whose kinds and enums the catalog lists.</param>
    public static SymbolCatalog For(GameIndex index, AssetNameTable names, ISchemaProvider schema)
    {
        return index.Derived("symbolCatalog", i => Build(i, names, schema.AllKinds, schema.AllEnums, schema));
    }

    /// <param name="index">The index the catalog is built from.</param>
    /// <param name="names">The resolver's name table, which lists the assets (#498).</param>
    /// <param name="kinds">The object kinds the schema defines.</param>
    /// <param name="enums">The enums the schema defines.</param>
    /// <param name="schema">The schema whose types and tags the Schema outline lists.</param>
    public static SymbolCatalog Build(GameIndex index, AssetNameTable names, IReadOnlyList<ObjectKindDefinition> kinds,
        IReadOnlyList<EnumDefinition> enums, ISchemaProvider schema)
    {
        var pages = new Dictionary<string, List<SymbolRow>>(StringComparer.Ordinal);

        foreach (var row in XmlRows(index, kinds))
            Add(pages, "xml:" + row.Type, row);
        // A story's events and what they name are entries of their story (#497): one name is one
        // thing per story, so a list of every story's is a list of nothing. Their pages stay, for
        // an object that names one.
        var xmlPages = pages.Keys
            .Where(p => !OfAStory(p["xml:".Length..]))
            .OrderBy(p => p == "xml:" + GameObjectType ? 0 : 1)
            .ThenBy(p => p, StringComparer.OrdinalIgnoreCase)
            .ToList();

        string[] assetPages = ["models", "particleSystems", "animations", "textures", "audio"];
        foreach (var page in assetPages) pages[page] = [];
        foreach (var (page, row) in AssetRows(index, names)) Add(pages, page, row);
        // Every script is on the scripts' page, which its relations find it by and it opens on; the
        // Scripts outline lists them by the folder they sit in.
        pages["luaScripts"] = [];
        var scriptPages = ScriptFolders.Select(f => ScriptsPrefix + f).Append(ScriptsPrefix + OtherScripts).ToList();
        foreach (var page in scriptPages) pages[page] = [];
        foreach (var row in ScriptRows(index))
        {
            Add(pages, "luaScripts", row);
            Add(pages, ScriptsPrefix + ScriptFolder(row.Id), row);
        }

        // An enum by whether it is built in or read from the game's files; its values each a row of
        // their own, the enum's children.
        pages["enums"] =
        [
            .. enums.Select(e =>
                new SymbolRow(e.Name, e.Name, EnumValueList.KindKey(e.Kind), [], "game", null, [], "enums"))
        ];
        pages["enumValues"] =
        [
            .. enums.SelectMany(e => EnumValueList.Of(index, e).Select(v =>
                new SymbolRow(e.Name + "/" + v.Name, v.Name, e.Name, [], v.Origin, null, [], "enumValues")
                    { Value = v.EngineValue }))
        ];
        // The schema's types, each tag of each type - a tag by its type and name, as a tag name means
        // something else on another type - and the behaviours.
        var types = schema.AllObjectTypes;
        pages["schemaTypes"] =
        [
            .. types.Select(t => new SymbolRow(t.TypeName, t.TypeName, null, [], "game", null, [], "schemaTypes"))
        ];
        pages["schemaTags"] =
        [
            .. types.SelectMany(t => schema.GetTagsForType(t.TypeName).Select(tag => new SymbolRow(
                t.TypeName + "/" + tag.Tag, tag.Tag, tag.ValueType.ToString(), [], "game", null, [], "schemaTags")))
        ];
        pages["behaviours"] =
        [
            .. kinds.DistinctBy(k => k.Kind, StringComparer.OrdinalIgnoreCase)
                .Select(k => new SymbolRow(k.Kind, k.Kind, null, [], "game", null, [], "behaviours"))
        ];

        foreach (var rows in pages.Values)
            rows.Sort((a, b) => StringComparer.OrdinalIgnoreCase.Compare(a.Name, b.Name));

        return new SymbolCatalog(pages, new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal)
            {
                [SymbolOutlines.GameData] = xmlPages,
                [SymbolOutlines.Assets] = assetPages,
                [SymbolOutlines.Scripts] = scriptPages,
                [SymbolOutlines.Schema] = ["schemaTypes", "enums", "behaviours"]
            },
            [
                .. kinds.Select(k => k.Kind).Distinct(StringComparer.OrdinalIgnoreCase)
                    .Order(StringComparer.OrdinalIgnoreCase)
            ]);
    }

    /// <summary>An outline's pages with their counts; none for an outline that does not exist.</summary>
    public IReadOnlyList<SymbolPageSummary> Outline(string outline)
    {
        return _outlines.TryGetValue(outline, out var pages)
            ? pages.Select(p => new SymbolPageSummary(p, _pages[p].Count)).ToList()
            : [];
    }

    /// <summary>
    ///     Whether a page is the catalog's: one it holds, listed by an outline or not, or an XML
    ///     type's - a type no object is of still has a page, an empty one.
    /// </summary>
    public bool Has(string page)
    {
        return page.StartsWith("xml:", StringComparison.Ordinal) || _pages.ContainsKey(page);
    }

    /// <summary>One page, filtered and paged; empty for a page that does not exist.</summary>
    public GetSymbolPageResult Page(GetSymbolPageParams request)
    {
        return _pages.TryGetValue(request.Page, out var rows)
            ? Filter(rows, request)
            : new GetSymbolPageResult([], 0);
    }

    /// <summary>The row an entry of a page is listed as, by its id or name; null when there is none.</summary>
    public SymbolRow? Find(string page, string idOrName)
    {
        // An XML page is one type's: the row is that type's, whatever other types share the id.
        if (page.StartsWith("xml:", StringComparison.Ordinal))
            return FindObject(idOrName, page["xml:".Length..]);
        return _byName.TryGetValue(page, out var byName)
            ? byName.GetValueOrDefault(idOrName) ?? _pages[page].FirstOrDefault(r => r.Id == idOrName)
            : null;
    }

    /// <summary>
    ///     The row of the XML object <paramref name="id" /> of <paramref name="typeName" />, on whatever
    ///     page its type puts it - every type is an id space of its own. With no type, or none of it, the
    ///     game object's row, else the first; null when none defines the id.
    /// </summary>
    public SymbolRow? FindObject(string id, string? typeName)
    {
        if (!_xmlById.TryGetValue(id, out var rows)) return null;
        return rows.FirstOrDefault(r => string.Equals(r.Type, typeName, StringComparison.OrdinalIgnoreCase))
               ?? rows.FirstOrDefault(r => string.Equals(r.Type, GameObjectType, StringComparison.OrdinalIgnoreCase))
               ?? rows[0];
    }

    /// <summary>Every row of a page, sorted by name; none for a page that does not exist.</summary>
    public IReadOnlyList<SymbolRow> Rows(string page)
    {
        return _pages.GetValueOrDefault(page) ?? [];
    }

    /// <summary>Every XML object's row, on every page.</summary>
    public IEnumerable<SymbolRow> Objects => _xmlById.Values.SelectMany(rows => rows);

    // Whether a type is a story's own: an event - as its plot file's type indexes it, and by its
    // name - a flag, a notification or an AI trigger.
    private static bool OfAStory(string type)
    {
        return StoryReferenceTypes.IsStorySymbolType(type) ||
               string.Equals(type, StoryReferenceTypes.ThreadFileTypeName, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    ///     Rows filtered and paged as every Mod Browser list is, with the kinds a game object of this
    ///     catalog can be.
    /// </summary>
    public GetSymbolPageResult Filter(IReadOnlyList<SymbolRow> rows, GetSymbolPageParams request)
    {
        return SymbolPageFilter.Apply(rows, request, _kinds);
    }

    // A row opens on the page it is listed on, unless it names its own: a script listed under its
    // folder still opens as a script.
    private static void Add(Dictionary<string, List<SymbolRow>> pages, string page, SymbolRow row)
    {
        if (!pages.TryGetValue(page, out var rows)) pages[page] = rows = [];
        rows.Add(row with { Page = row.Page ?? page });
    }

    // One row per object name: the highest layer's definition, else the game's.
    private static IEnumerable<SymbolRow> XmlRows(GameIndex index, IReadOnlyList<ObjectKindDefinition> kinds)
    {
        var ids = new HashSet<string>(index.WorkspaceDefinitions.Keys, StringComparer.Ordinal);
        ids.UnionWith(index.ShippedSymbols.Keys);
        var campaignSets = CampaignSets.ByDefinition(index);
        var membership = KindMembership.Of(index, kinds);

        // An ability's own name inside an object (MY_UNIT$Medic_Healing) is not an entry of its own.
        foreach (var id in ids.Where(id => !id.Contains(GameIndex.OwnerScopeSeparator)))
        {
            var workspace = index.WorkspaceDefinitions.TryGetValue(id, out var definitions)
                ? definitions.Where(symbol => symbol is { Kind: GameSymbolKind.XmlObject, Origin: FileOrigin })
                    .OrderByDescending(index.LayerRankOf)
                    .ToList()
                : [];
            var shipped = index.ShippedSymbols.TryGetValue(id, out var s)
                ? s.Where(symbol => symbol.Kind == GameSymbolKind.XmlObject).ToList()
                : [];
            // One row per type: the metafile that lists a file types it, and every type is an id space
            // of its own - the shipped game has a Sarlacc faction and a Sarlacc unit.
            var types = workspace.Select(d => d.TypeName).Concat(shipped.Select(d => d.TypeName)).OfType<string>()
                .Distinct(StringComparer.OrdinalIgnoreCase);
            foreach (var type in types)
            {
                var ofType = workspace.Where(d => string.Equals(d.TypeName, type, StringComparison.OrdinalIgnoreCase))
                    .ToList();
                var shippedOfType = shipped.FirstOrDefault(d =>
                    string.Equals(d.TypeName, type, StringComparison.OrdinalIgnoreCase));
                var winner = ofType.FirstOrDefault() ?? shippedOfType!;

                var origins = ofType.Select(d => OriginOf(index, d)).Distinct().ToList();
                if (shippedOfType is not null) origins.Add(("game", null));

                yield return new SymbolRow(id, id, type, KindsOf(index, winner, kinds, membership), origins[0].Key,
                    origins[0].Name, [.. origins.Skip(1).Select(o => o.Key)])
                {
                    Factions = FactionsOf(index, winner),
                    // A campaign is listed under the campaign set its definition is a member of (#497).
                    Group = winner.Origin is FileOrigin written &&
                            string.Equals(type, "Campaign", StringComparison.OrdinalIgnoreCase)
                        ? campaignSets.GetValueOrDefault((written.Uri, written.Line))
                        : null
                };
            }
        }
    }

    private static (string Key, string? Name) OriginOf(GameIndex index, GameSymbol symbol)
    {
        var uri = ((FileOrigin)symbol.Origin).Uri;
        var document = index.Documents.GetValueOrDefault(uri);
        return ("layer:" + index.LayerRankOf(symbol), document?.LayerName);
    }

    private static List<string> KindsOf(GameIndex index, GameSymbol symbol,
        IReadOnlyList<ObjectKindDefinition> kinds, KindMembership membership)
    {
        return string.Equals(symbol.TypeName, GameObjectType, StringComparison.OrdinalIgnoreCase)
            ?
            [
                .. kinds.Where(k => ObjectKinds.Match(index, symbol, k, membership) == KindMatch.Yes)
                    .Select(k => k.Kind)
            ]
            : [];
    }

    // A game object's factions, each once: the engine adds a repeated Affiliation's names to the list,
    // and a name written twice is still one faction (#286).
    private static List<string> FactionsOf(GameIndex index, GameSymbol symbol)
    {
        return string.Equals(symbol.TypeName, GameObjectType, StringComparison.OrdinalIgnoreCase)
            ? [.. index.AffiliationOf(symbol).Distinct(StringComparer.OrdinalIgnoreCase)]
            : [];
    }

    // One row per file name: the game resolves an asset by name, so a second row would open the same
    // file. The project's copy is the one kept, the highest project's of several, as the scene
    // resolves to it; it is named by that project, as an object or a script is.
    private static IEnumerable<(string Page, SymbolRow Row)> AssetRows(GameIndex index, AssetNameTable names)
    {
        IEnumerable<(string Page, string Path)> files =
        [
            .. names.Enumerate(".alo").Select(p =>
                (index.ParticleSystems.Contains(ModelBoneKey.From(p)) ? "particleSystems" : "models", p)),
            .. names.Enumerate(".ala").Select(p => ("animations", p)),
            // Every format the game's texture lookup loads, PNG among them (#420).
            .. GameTextureName.Extensions.SelectMany(names.Enumerate).Select(p => ("textures", p)),
            .. s_audioExtensions.SelectMany(names.Enumerate).Select(p => ("audio", p))
        ];

        return files
            .Select(f => (f.Page, Name: MergedAssetFileIndex.FileNameOf(f.Path), f.Path,
                Shipped: names.IsShipped(f.Path), Rank: names.LayerOf(f.Path)))
            .OrderBy(f => f.Shipped)
            .ThenByDescending(f => f.Rank ?? -1)
            .DistinctBy(f => (f.Page, f.Name.ToLowerInvariant()))
            .Select(f => (f.Page, new SymbolRow(f.Path, f.Name, Path.GetExtension(f.Name).ToLowerInvariant(), [],
                f.Shipped ? "game" : f.Rank is { } rank ? "layer:" + rank : "project", null, [])));
    }

    private static IEnumerable<SymbolRow> ScriptRows(GameIndex index)
    {
        return index.Documents.Values
            .Where(d => d.DocumentUri.EndsWith(".lua", StringComparison.OrdinalIgnoreCase))
            .Select(d => new SymbolRow(d.DocumentUri, d.DocumentUri[(d.DocumentUri.LastIndexOf('/') + 1)..], ".lua",
                [], "layer:" + d.LayerRank, d.LayerName, [], "luaScripts"));
    }

    private const string ScriptsPrefix = "scripts:";
    private const string OtherScripts = "Other";

    /// <summary>
    ///     The folders both games ship their scripts in under <c>Data/Scripts</c>, in the order the
    ///     outline lists them. Folder names, not engine rules: only GameObject is a lookup the
    ///     engine makes (#133).
    /// </summary>
    private static readonly string[] ScriptFolders =
        ["GameObject", "Library", "Story", "AI", "Evaluators", "FreeStore", "Interventions", "Miscellaneous"];

    // The folder right under Data/Scripts a script sits in, as the outline spells it; Other for a
    // script in none of them, or not under Data/Scripts at all.
    private static string ScriptFolder(string uri)
    {
        const string root = "/data/scripts/";
        var at = uri.IndexOf(root, StringComparison.OrdinalIgnoreCase);
        if (at < 0) return OtherScripts;
        var rest = uri[(at + root.Length)..];
        var slash = rest.IndexOf('/');
        if (slash < 0) return OtherScripts;
        var folder = rest[..slash];
        return ScriptFolders.FirstOrDefault(f => f.Equals(folder, StringComparison.OrdinalIgnoreCase)) ??
               OtherScripts;
    }
}