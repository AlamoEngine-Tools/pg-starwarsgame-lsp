// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Xml.Validation;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     What one entry relates to (#270), computed for that entry alone when it is opened: the
///     entries its tags name, by what each is, what names it, and every layer that defines it.
/// </summary>
/// <remarks>
///     An object's tags come through the effective-object resolver, so a variant names what its base
///     names; one object is one cached document parse. A tag is put in a relation by what its schema
///     definition says it references, slot by slot for a tuple.
/// </remarks>
/// <param name="proxiesOf">
///     The proxy names a model file carries, by its game-relative path; a model's particle systems
///     are read from it, one file, when the model is opened.
/// </param>
/// <param name="fileOf">
///     The file on disk an asset or a script is, by its entry id - a game-relative path or a document
///     URI; null where none is, as for one that only ships inside the game's archives.
/// </param>
/// <param name="inMegaTexture">
///     Whether an asset is an icon a mega texture packs, by its entry id: an entry of the <c>.mtd</c>, with
///     no file of its own.
/// </param>
public sealed partial class SymbolRelations(
    GameIndex index,
    ISchemaProvider schema,
    IVariantTagSource tags,
    SymbolCatalog catalog,
    AssetNameTable names,
    Func<string, IReadOnlyList<string>>? proxiesOf = null,
    Func<string, string?>? fileOf = null,
    Func<string, IEnumerable<SymbolRow>>? loadersOf = null,
    Func<string, bool>? inMegaTexture = null)
{
    private const string GameObjects = "xml:GameObjectType";
    private const string ReferencedBy = "referencedBy";
    private const string Overrides = "overrides";
    private const string UsedBy = "usedBy";

    // The keys of the relations an asset, a script and a schema element have. Named here and never
    // written where a relation says its key: a literal there reads as a key of the message catalogue.
    private const string Animations = "animations";
    private const string Model = "model";
    private const string Values = "values";
    private const string Tags = "tags";
    private const string ModelParticles = "particleSystems";
    private const string Textures = "textures";
    private const string LoadedBy = "loadedBy";
    private const string Requires = "requires";
    private const string Objects = "objects";
    private const string PlayedBy = "playedBy";
    private const string PlayedThroughOverride = "playedThroughOverride";
    private static readonly char[] s_separators = [',', ' ', '\t', '\n', '\r'];

    // Which objects name each asset: every object's tags, read once per index on the first request
    // that needs it, never on open (about 830 ms on the EaW tree - measured in code comments). Kept
    // on the index snapshot under this key (#311).
    private const string AssetUsersKey = "assetUsers";

    // Which objects play the clips of each base name: every game object's model and override tags,
    // read once per index on the first request that asks who plays a clip, and kept like the asset
    // users (#293).
    private const string ClipPlayersKey = "clipPlayers";

    /// <summary>Whether a page lists the schema's own elements: no file of their own, nothing to reveal.</summary>
    private static bool IsSchema(string page)
    {
        return page is "enums" or "enumValues" or "schemaTypes" or "schemaTags" or "behaviours";
    }

    /// <summary>The relations a game object always shows, empty ones disabled with their reason.</summary>
    private static readonly string[] s_objectRelations =
    [
        "models", "particleSystems", "particles", "sfxEvents", "speechEvents", "hardpoints", "otherReferences",
        "textures", "luaScript"
    ];

    public GetSymbolNodeResult Node(string page, string id)
    {
        if (catalog.Find(page, id) is not { } entry) return new GetSymbolNodeResult(null, []);
        if (!page.StartsWith("xml:", StringComparison.Ordinal))
        {
            // An enum, a type, a tag and a behaviour are the schema's, no file of their own.
            var file = IsSchema(page) ? null : fileOf?.Invoke(entry.Id);
            return new GetSymbolNodeResult(entry,
            [
                .. RelationsOf(page)
                    .Select(r => r is IndexReference { NeedsEveryObject: true } needing
                                 && !index.HasDerived(needing.EveryObjectKey)
                        ? new SymbolRelation(r.Key, null, null) { Role = r.Role, Lists = r.Lists }
                        : Counted(r, RowsOf(r, entry).Count, "none"))
            ])
            {
                Location = page == "luaScripts" ? new SymbolLocation(entry.Id, 0) : null,
                Actions = AssetActions(page, entry, file),
                Open = new SymbolAction("open", SymbolPreviews.HasPreview(page) ? null : "noPreview"),
                File = file
            };
        }

        var (named, known) = TagRelations(entry);
        var keys = page == GameObjects
            ? s_objectRelations.AsEnumerable()
            : named.Where(r => r.Value.Count > 0).Select(r => r.Key);
        var relations = keys
            .Select(k => Counted(new NamedByTags(this, k), named.GetValueOrDefault(k)?.Count ?? 0,
                known ? "none" : "notInModFiles"))
            .Append(Counted(new ObjectsNamingIt(this), ReferencingObjects(entry).Count(), "none"))
            .Append(Counted(new OverriddenDefinitions(this), OverrideRows(entry).Count, "definedOnce"))
            .ToList();
        var defined = WorkspaceDefinition(entry);
        var shipped = index.ShippedSymbols.TryGetValue(entry.Id, out var shippedOfId)
            ? shippedOfId.FirstOrDefault(s => OfEntryType(s, entry))
            : null;
        var winner = defined ?? shipped;
        // Only a workspace definition is a document to go to: the baseline's origin is the game's own
        // path of the file, inside its packed data.
        var location = defined?.Origin is FileOrigin origin ? new SymbolLocation(origin.Uri, origin.Line) : null;
        return new GetSymbolNodeResult(entry, relations)
        {
            Location = location,
            VariantOf = winner?.VariantBaseId,
            Actions = ObjectActions(winner, location, page == GameObjects, entry.Type, defined is not null)
        };
    }

    // A script is a text file of the project; an asset is a file the game reads, an enum the schema's.
    // Revealing a file in the file manager is every file's last action: one that ships only inside
    // the game's archives has no file to show, and one listed but not found says so.
    private List<SymbolAction> AssetActions(string page, SymbolRow entry, string? file)
    {
        var definition = new SymbolAction("definition", page switch
        {
            "luaScripts" => null,
            _ when IsSchema(page) => "schema",
            _ => "binary"
        });
        if (IsSchema(page)) return [definition];
        List<SymbolAction> actions = page switch
        {
            "models" or "particleSystems" =>
                [definition, new SymbolAction("previewModel", null)],
            // A clip is worth seeing only on its model, which the preview pairs with it by name and
            // checks against the skeleton; one no model's name prefixes has nothing to play on.
            "animations" =>
            [
                definition, new SymbolAction("previewClip", ModelOf(entry.Name).Any() ? null : "unpaired")
            ],
            // A texture is looked at: its viewer is what opening one is for, so it comes first.
            "textures" => [new SymbolAction("viewTexture", null) { Default = true }, definition],
            // A sound is listened to: its player comes first (#499).
            "audio" => [new SymbolAction("playSound", null) { Default = true }, definition],
            _ => [definition]
        };
        actions.Add(new SymbolAction("reveal", file is not null
            ? null
            : inMegaTexture?.Invoke(entry.Id) == true
                ? "megaTexture"
                : entry.Origin == "game"
                    ? "packed"
                    : "notFound"));
        return actions;
    }

    // The code lens set, on the lenses' own rules. Assembling a unit and drawing its encyclopedia
    // card are a game object's; another type does not get them at all, rather than disabled. An SFX
    // event is listened to, so the sound player comes first (#499); the public baseline holds no tags of
    // a shipped event, so one the project does not define has no samples known to play.
    private List<SymbolAction> ObjectActions(GameSymbol? winner, SymbolLocation? location, bool gameObject,
        string? type, bool definedInWorkspace)
    {
        var sfxEvent = string.Equals(type, Preview.GetSfxEventHandler.SfxEventType,
            StringComparison.OrdinalIgnoreCase);
        var inherits = !string.IsNullOrEmpty(winner?.VariantBaseId) || !string.IsNullOrEmpty(winner?.PresetId);
        List<SymbolAction> actions =
        [
            new("definition", location is null ? "shipped" : null),
            new("previewUnit", winner is not null && TacticalModels.Declared(index, tags, winner)
                ? null
                : "noModel"),
            new("encyclopedia", winner is null || !EncyclopediaTags.DefinesBody(index, tags, winner)
                ? "noEncyclopedia"
                : EncyclopediaTags.HasCard(index, tags, winner, schema.GetKind(ObjectKindNames.Planet))
                    ? null
                    : "planet"),
            new("effectiveObject", inherits ? null : sfxEvent ? "copiesNoPreset" : "notAVariant")
        ];
        if (!gameObject)
            actions = [.. actions.Where(a => a.Action is not ("previewUnit" or "encyclopedia"))];
        if (sfxEvent)
            actions.Insert(0, new SymbolAction("playSound", definedInWorkspace ? null : "gameSamples")
                { Default = true });
        return actions;
    }

    // An entry is one type's object: a same-named object of another type is another entry.
    private static bool OfEntryType(GameSymbol? symbol, SymbolRow entry)
    {
        return symbol is not null && string.Equals(symbol.TypeName, entry.Type, StringComparison.OrdinalIgnoreCase);
    }

    // The highest layer's definition of the entry's type - with the game's, the one the catalog lists.
    private GameSymbol? WorkspaceDefinition(SymbolRow entry)
    {
        return index.DefinitionsOf(entry.Id, entry.Type)
            .FirstOrDefault(s => s is { Kind: GameSymbolKind.XmlObject, Origin: FileOrigin });
    }

    /// <summary>The rows of one relation of an entry; null for an entry or relation there is not.</summary>
    public IReadOnlyList<SymbolRow>? Rows(string page, string id, string relation)
    {
        if (catalog.Find(page, id) is not { } entry) return null;
        if (!page.StartsWith("xml:", StringComparison.Ordinal))
            return RelationsOf(page).FirstOrDefault(r => r.Key == relation) is { } found
                ? RowsOf(found, entry)
                : null;

        switch (relation)
        {
            case ReferencedBy:
                return new ObjectsNamingIt(this).Rows(entry);
            case Overrides:
                return new OverriddenDefinitions(this).Rows(entry);
        }

        var (named, _) = TagRelations(entry);
        if (!named.TryGetValue(relation, out var targets) && !s_objectRelations.Contains(relation)) return null;
        return NamedRows(relation, targets ?? []);
    }

    // What each relation of an asset, a script or a schema element lists. Each is asked for by the
    // class that is the relation - a page or a reference, in SymbolRelations.Relations.cs.

    private IEnumerable<SymbolRow> ClipsOf(SymbolRow model)
    {
        return ModelAnimationClips.For(index, names, model.Name)
            .Select(c => catalog.Find("animations", c) ?? Missing(c, ".ala"));
    }

    // A proxy names its particle system with the level tags the engine strips before loading.
    private IEnumerable<SymbolRow> ParticleSystemsOf(SymbolRow model)
    {
        return (proxiesOf?.Invoke(model.Id) ?? [])
            .Select(p => ModelLevelTag.Strip(p) + ".alo")
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(p => catalog.Find("particleSystems", p) ?? Missing(p.ToLowerInvariant(), ".alo"));
    }

    // By the file name the game looks up: a baseline built before #292 still carries the shipped
    // particle systems' absolute texture names.
    private IEnumerable<SymbolRow> TexturesOf(SymbolRow asset)
    {
        return index.ModelTextures.GetValueOrDefault(ModelBoneKey.From(asset.Name), [])
            .Select(GameTextureName.FileName)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(t => Texture(t) ?? Missing(t, null));
    }

    private IEnumerable<SymbolRow> LoadersOf(SymbolRow script)
    {
        // The objects whose tags name it, then what else attaches it: a story's plots, a battle's.
        return ObjectsReferencing(WorkspaceFileKey.Create(WorkspaceFileKey.LuaScriptType, script.Name))
            .Concat(loadersOf?.Invoke(script.Name) ?? []);
    }

    private IEnumerable<SymbolRow> RequiredBy(SymbolRow script)
    {
        return (index.Documents.GetValueOrDefault(script.Id)?.RequireArgs ?? [])
            .Select(a => catalog.Find("luaScripts", WithExtension(a, ".lua")) ?? Missing(a, ".lua"));
    }

    // An enum's values and a type's tags are rows of their own, by ids that start with their owner's.
    private IEnumerable<SymbolRow> OwnedBy(SymbolRow owner, string page)
    {
        return catalog.Rows(page).Where(r => r.Id.StartsWith(owner.Id + "/", StringComparison.Ordinal));
    }

    private IEnumerable<SymbolRow> ObjectsOf(SymbolRow kind)
    {
        return catalog.Rows(GameObjects)
            .Where(r => r.Kinds.Contains(kind.Name, StringComparer.OrdinalIgnoreCase));
    }

    private List<SymbolRow> NamedRows(string relation, IEnumerable<(string Name, string? Type)> targets)
    {
        return [.. targets.Select(t => RowOf(relation, t.Name, t.Type))];
    }

    private List<SymbolRow> ObjectsNaming(SymbolRow entry)
    {
        return [.. ReferencingObjects(entry).Select(o => catalog.FindObject(o.Id, o.Type) ?? Missing(o.Id, null))];
    }

    private SymbolRow? Entry(string page, string id)
    {
        return catalog.Find(page, id);
    }

    // The tags typed with an enum, as the tag pages they are on each type that has them; a schema
    // that lists no types names them as tags alone.
    private IEnumerable<SymbolRow> TagsTypedWith(string enumName)
    {
        var pages = schema.AllObjectTypes
            .SelectMany(t => schema.GetTagsForType(t.TypeName).Where(Takes)
                .Select(tag => catalog.Find("schemaTags", t.TypeName + "/" + tag.Tag)))
            .OfType<SymbolRow>()
            .ToList();
        return pages.Count > 0
            ? pages
            : schema.AllTags.Where(Takes).Select(t => new SymbolRow(t.Tag, t.Tag, "tag", [], "schema", null, []));

        bool Takes(XmlTagDefinition tag)
        {
            return string.Equals(tag.Enum?.Name, enumName, StringComparison.OrdinalIgnoreCase);
        }
    }

    // The model an animation belongs to: the longest model name its own name starts with.
    private IEnumerable<SymbolRow> ModelOf(string animation)
    {
        var stem = Path.GetFileNameWithoutExtension(animation);
        var model = catalog.Rows("models")
            .Where(m => stem.StartsWith(Path.GetFileNameWithoutExtension(m.Name) + "_",
                StringComparison.OrdinalIgnoreCase))
            .MaxBy(m => m.Name.Length);
        return model is null ? [] : [model];
    }

    private IEnumerable<SymbolRow> ModelsNaming(string texture)
    {
        // The models whose names the game opens as this file, by its texture lookup (#420).
        return index.ModelTextures
            .Where(m => m.Value.Any(named =>
                string.Equals(Texture(GameTextureName.FileName(named))?.Name, texture,
                    StringComparison.OrdinalIgnoreCase)))
            .Select(m => catalog.Find("models", m.Key) ?? catalog.Find("particleSystems", m.Key))
            .OfType<SymbolRow>()
            .OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase);
    }

    // The models whose proxies name a particle system, matched as the engine loads it: level tags stripped.
    private IEnumerable<SymbolRow> ModelsCarrying(string particleSystem)
    {
        var stem = Path.GetFileNameWithoutExtension(particleSystem);
        return index.ModelProxies
            .Where(m => m.Value.Any(p => string.Equals(ModelLevelTag.Strip(p), stem,
                StringComparison.OrdinalIgnoreCase)))
            .Select(m => catalog.Find("models", m.Key))
            .OfType<SymbolRow>()
            .OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase);
    }

    private IEnumerable<SymbolRow> Users(string asset)
    {
        var users = index.Derived(AssetUsersKey, _ => AllUsers());
        return users.TryGetValue(asset, out var objects)
            ? objects.Select(o => catalog.FindObject(o.Id, o.Type) ?? Missing(o.Id, null))
            : [];
    }

    private Dictionary<string, SortedSet<(string Id, string? Type)>> AllUsers()
    {
        var users = new Dictionary<string, SortedSet<(string Id, string? Type)>>(StringComparer.OrdinalIgnoreCase);
        foreach (var row in catalog.Objects)
        {
            var (named, _) = TagRelations(row);
            foreach (var (relation, targets) in named)
            {
                if (relation is not ("models" or "particleSystems" or "textures" or "samples")) continue;
                foreach (var (name, _) in targets)
                {
                    var asset = relation switch
                    {
                        "models" or "particleSystems" => ModelFile(name),
                        // A sample is written as a game-relative path; the audio page lists the file (#380).
                        "samples" => MergedAssetFileIndex.FileNameOf(name),
                        _ => name
                    };
                    if (!users.TryGetValue(asset, out var objects))
                        users[asset] = objects = new SortedSet<(string Id, string? Type)>(ObjectOrder);
                    objects.Add((row.Id, row.Type));
                }
            }
        }

        return users;
    }

    private IEnumerable<SymbolRow> ObjectsReferencing(string key)
    {
        return index.WorkspaceReferences.TryGetValue(key, out var references)
            ? Containing(references).Select(o => catalog.FindObject(o.Id, o.Type) ?? Missing(o.Id, null))
            : [];
    }

    /// <summary>
    ///     Why the game never opens a clip, with the file name that says so; null for a clip it reaches
    ///     under some base name, and for no clip at all (#293).
    /// </summary>
    /// <remarks>
    ///     <c>clipTypeUnknown</c>: its name is no take of a type of the game's table, so no base name builds
    ///     it - named by the clip. <c>clipTakeNotReached</c>: an earlier take is missing, and the game stops a
    ///     type at its first missing take - named by that take.
    /// </remarks>
    public (string Reason, string Name)? NeverOpened(string id)
    {
        if (catalog.Find("animations", id) is not { } clip) return null;
        var takes = AnimationClipFiles.TakesNamed(clip.Name);
        if (takes.Count == 0) return ("clipTypeUnknown", clip.Name);

        var path = GamePaths.Forward(clip.Id);
        var folder = path[..(path.LastIndexOf('/') + 1)];
        (string Reason, string Name)? stopped = null;
        foreach (var (baseName, type, take) in takes)
        {
            var missing = Enumerable.Range(0, take)
                .Select(earlier => AnimationClipFiles.FileName(baseName, type, earlier))
                .FirstOrDefault(name => names.Find(folder + name, [".ala"], AssetLookup.AsWritten) is null);
            if (missing is null) return null;
            stopped ??= ("clipTakeNotReached", missing);
        }

        return stopped;
    }

    /// <summary>One model of an object, as the clips that move it are found.</summary>
    /// <param name="OwnModel">The model, as its tag writes it.</param>
    /// <param name="ThroughOverride">Whether the clips are another base name's, by the model's override tag.</param>
    private sealed record ClipPlayer(string Id, string? Type, string OwnModel, bool ThroughOverride);

    /// <summary>
    ///     The objects that play a clip (#293): through their animation override, or as their own model's.
    /// </summary>
    /// <remarks>
    ///     By the game's rule (<see cref="AnimationClipFiles" />): a model loads the takes named after its
    ///     own file name in its own folder, or after its override's base name when the object sets one -
    ///     and then none of its own. A clip is a player's only where the game reaches it: a type of the
    ///     game's table, in a run of takes from 00 with no gap before it.
    /// </remarks>
    private IEnumerable<SymbolRow> PlayersOf(SymbolRow clip, bool throughOverride)
    {
        var players = index.Derived(ClipPlayersKey, _ => AllClipPlayers());
        var path = GamePaths.Forward(clip.Id);
        var folder = path[..(path.LastIndexOf('/') + 1)];
        foreach (var (baseName, _, _) in AnimationClipFiles.TakesNamed(clip.Name))
        {
            if (!players.TryGetValue(folder + baseName, out var ofBase)) continue;
            if (!AnimationClipFiles.Loaded(names, folder, baseName).Contains(path, StringComparer.OrdinalIgnoreCase))
                continue;

            foreach (var player in ofBase.Where(p => p.ThroughOverride == throughOverride)
                         .GroupBy(p => (p.Id, p.Type)))
            {
                var row = catalog.FindObject(player.Key.Id, player.Key.Type) ?? Missing(player.Key.Id, null);
                // An object that borrows the clips says which of its models they move: more than one where
                // a map environment puts another in the land model's place.
                yield return throughOverride
                    ? row with { Value = string.Join(", ", player.Select(p => p.OwnModel)) }
                    : row;
            }
        }
    }

    // Each object's models by the folder and base name their clips are opened under, objects in name order.
    // Every tag the schema types as a model counts, on every type: a planet's galactic model plays its
    // clips as a unit's land model does.
    private Dictionary<string, List<ClipPlayer>> AllClipPlayers()
    {
        var players = new Dictionary<string, List<ClipPlayer>>(StringComparer.OrdinalIgnoreCase);
        var resolver = new EffectiveObjectResolver(index, schema, tags);
        foreach (var row in catalog.Objects.OrderBy(r => r.Id, StringComparer.OrdinalIgnoreCase)
                     .ThenBy(r => r.Type, StringComparer.OrdinalIgnoreCase))
        {
            var effective = row.Type is { } type ? resolver.Resolve(row.Id, type) : resolver.Resolve(row.Id);
            foreach (var (modelTag, model) in ModelsOf(effective))
            {
                // An override belongs to its own model tag: with no such model it changes nothing.
                var borrowed = AnimationOverrideTags.OverrideOf(modelTag) is { } overrideTag
                    ? effective.ValueOf(overrideTag)?.Trim()
                    : null;
                var own = AnimationClipFiles.BaseName(model);
                var baseName = string.IsNullOrEmpty(borrowed) ? own : AnimationClipFiles.BaseName(borrowed);
                // An override that names the model's own base borrows nothing: the shipped Rebel_Trooper
                // writes its own model there, and the clips it plays are still its model's.
                var through = !baseName.Equals(own, StringComparison.OrdinalIgnoreCase);
                var key = GamePaths.Forward(AnimationClipFiles.FolderOf(model)) + baseName;
                if (!players.TryGetValue(key, out var ofBase)) players[key] = ofBase = [];
                // Two tags may name one model, as a planet's galactic and interface ones do.
                if (!ofBase.Any(p => p.Id == row.Id && p.Type == row.Type && p.ThroughOverride == through
                                     && p.OwnModel.Equals(model, StringComparison.OrdinalIgnoreCase)))
                    ofBase.Add(new ClipPlayer(row.Id, row.Type, model, through));
            }
        }

        return players;
    }

    // The models an object's tags name, each with its tag. Not an animation override's: the game reads
    // that one's base name and never loads the model.
    private IEnumerable<(string Tag, string Model)> ModelsOf(EffectiveObject effective)
    {
        foreach (var tag in effective.Tags)
        {
            if (AnimationOverrideTags.IsOverride(tag.TagName)
                || schema.GetTag(tag.TagName) is not { } definition) continue;
            foreach (var (token, kind, _) in NamesIn(definition, tag.Value))
                if (kind == ReferenceKind.ModelFile)
                    yield return (tag.TagName, token);
        }
    }

    // The names a tag's value holds, each with what it names: by the tuple slot it stands in where the tag
    // has slots, by the tag itself otherwise.
    private static IEnumerable<(string Name, ReferenceKind Kind, string? Type)> NamesIn(XmlTagDefinition definition,
        string value)
    {
        var tokens = value.Split(s_separators, StringSplitOptions.RemoveEmptyEntries);
        for (var i = 0; i < tokens.Length; i++)
            yield return definition.Slots.Count > 0
                ? (tokens[i], definition.Slots[i % definition.Slots.Count].ReferenceKind,
                    definition.Slots[i % definition.Slots.Count].ReferenceTypeName)
                : (tokens[i], definition.ReferenceKind, definition.ReferenceTypeName);
    }

    // Objects by id, then type - one id may name objects of several types.
    private static readonly Comparer<(string Id, string? Type)> ObjectOrder =
        Comparer<(string Id, string? Type)>.Create((a, b) =>
            StringComparer.OrdinalIgnoreCase.Compare(a.Id, b.Id) is var byId and not 0
                ? byId
                : StringComparer.OrdinalIgnoreCase.Compare(a.Type, b.Type));

    // The objects references sit in, each once, ordered.
    private IEnumerable<(string Id, string? Type)> Containing(IEnumerable<GameReference> references)
    {
        return references.Select(ContainingObject).OfType<(string Id, string? Type)>()
            .Distinct().Order(ObjectOrder);
    }

    // A relation as an entry lists it. There is no listing one without the class that is the
    // relation, so each says whether it is a page or a reference.
    private static SymbolRelation Counted(IDossierRelation relation, int count, string emptyReason)
    {
        return new SymbolRelation(relation.Key, count, count == 0 ? emptyReason : null)
            { Role = relation.Role, Lists = relation.Lists, Inline = relation.IsInline };
    }

    // The entries an object's tags name, by relation, each once; and whether its tags are known.
    private (Dictionary<string, List<(string Name, string? Type)>> Named, bool Known) TagRelations(SymbolRow entry)
    {
        var named = new Dictionary<string, List<(string Name, string? Type)>>(StringComparer.Ordinal);
        var resolver = new EffectiveObjectResolver(index, schema, tags);
        var effective = entry.Type is { } entryType
            ? resolver.Resolve(entry.Id, entryType)
            : resolver.Resolve(entry.Id);
        foreach (var tag in effective.Tags)
        {
            if (schema.GetTag(tag.TagName) is not { } definition) continue;
            // A grouping key - a campaign's Campaign_Set - is a value every member writes, and names
            // no object.
            if (definition.SemanticType == TagSemanticType.ReferenceGroup) continue;
            foreach (var (name, kind, type) in NamesIn(definition, tag.Value))
            {
                if (RelationOf(kind, type, name) is not { } relation) continue;
                if (!named.TryGetValue(relation, out var list)) named[relation] = list = [];
                if (!list.Any(n => n.Name.Equals(name, StringComparison.OrdinalIgnoreCase)))
                    list.Add((name, type));
            }
        }

        // The game's own definition whose tags the baseline does not hold names nothing that can be shown.
        var known = effective.Tags.Length > 0 || entry.Origin != "game";
        return (named, known);
    }

    private string? RelationOf(ReferenceKind kind, string? type, string token)
    {
        return kind switch
        {
            ReferenceKind.ModelFile => index.ParticleSystems.Contains(ModelBoneKey.From(ModelFile(token)))
                ? "particleSystems"
                : "models",
            ReferenceKind.TextureFile => "textures",
            ReferenceKind.AudioFile => "samples",
            // A file of the project by its type. A campaign's plot manifest is no script: it is
            // the story of the faction it is named for, which the campaign lists as such (#497).
            ReferenceKind.WorkspaceFile => string.Equals(type, WorkspaceFileKey.LuaScriptType,
                StringComparison.OrdinalIgnoreCase)
                ? "luaScript"
                : null,
            ReferenceKind.XmlObject => type switch
            {
                "Particle" => "particles",
                "SFXEvent" => "sfxEvents",
                "SpeechEvent" => "speechEvents",
                "HardPoint" => "hardpoints",
                _ => "otherReferences"
            },
            _ => null
        };
    }

    /// <summary>
    ///     The list the rows of a relation <see cref="RelationOf" /> names are rows of; null for
    ///     <c>otherReferences</c>, which names objects of any type.
    /// </summary>
    private static string? ListOfTagRelation(string relation)
    {
        return relation switch
        {
            "models" or "particleSystems" or "textures" => relation,
            "samples" => "audio",
            "luaScript" => "luaScripts",
            "particles" => "xml:Particle",
            "sfxEvents" => "xml:SFXEvent",
            "speechEvents" => "xml:SpeechEvent",
            "hardpoints" => "xml:HardPoint",
            _ => null
        };
    }

    private SymbolRow RowOf(string relation, string name, string? type)
    {
        var found = relation switch
        {
            "models" => catalog.Find("models", ModelFile(name)),
            "particleSystems" => catalog.Find("particleSystems", ModelFile(name)),
            "textures" => Texture(name),
            "samples" => catalog.Find("audio", MergedAssetFileIndex.FileNameOf(name)),
            "luaScript" => catalog.Find("luaScripts", WithExtension(name, ".lua")),
            // A kind is a predicate over game objects; a type is its own id space.
            _ => catalog.FindObject(name, type is not null && schema.GetKind(type) is not null
                ? GameTypeNames.GameObjectType
                : type)
        };
        return found ?? Missing(name, type);
    }

    /// <summary>
    ///     The texture a name means, by the game's texture lookup: the name as written, else its first-dot
    ///     stem as a <c>.dds</c> (<see cref="GameTextureName.Candidates" />, #420) - a model routinely names a
    ///     <c>.tga</c> that only ever ships as a <c>.dds</c>, and a missing <c>.dds</c> never means the
    ///     <c>.tga</c>. The asset resolver's rule, so the browser and the model preview agree on what is missing.
    /// </summary>
    private SymbolRow? Texture(string name)
    {
        return GameTextureName.Candidates(name)
            .Select(candidate => catalog.Find("textures", candidate))
            .FirstOrDefault(found => found is not null);
    }

    /// <summary>
    ///     The model file a name means, by the game's model lookup: the name as written when a model or particle
    ///     system of that name is listed, else the <c>.alo</c> of its stem (<see cref="GameModelName.Candidates" />)
    ///     - the shipped <c>NI_EWOK</c> loads <c>NI_EWOK.alo</c>. The asset resolver's rule, so the browser and
    ///     the model preview agree on what a model tag loads.
    /// </summary>
    private string ModelFile(string name)
    {
        var candidates = GameModelName.Candidates(name);
        return candidates.FirstOrDefault(c =>
                   catalog.Find("models", c) is not null || catalog.Find("particleSystems", c) is not null)
               ?? candidates[^1];
    }

    private static SymbolRow Missing(string name, string? type)
    {
        return new SymbolRow(name, name, type, [], "missing", null, []);
    }

    private static string WithExtension(string name, string extension)
    {
        return Path.HasExtension(name) ? name : name + extension;
    }

    // The objects whose definitions name this one - the references that mean its type - each mapped
    // to the object it sits in.
    private IEnumerable<(string Id, string? Type)> ReferencingObjects(SymbolRow entry)
    {
        return Containing(index.ReferencesTo(entry.Id, entry.Type))
            .Where(o => !(o.Id.Equals(entry.Id, StringComparison.OrdinalIgnoreCase)
                          && string.Equals(o.Type, entry.Type, StringComparison.OrdinalIgnoreCase)));
    }

    private (string Id, string? Type)? ContainingObject(GameReference reference)
    {
        if (!index.Documents.TryGetValue(reference.DocumentUri, out var document)) return null;
        var symbol = document.Symbols
            .Where(s => s is { Kind: GameSymbolKind.XmlObject, Origin: FileOrigin fo } && fo.Line <= reference.Line)
            .MaxBy(s => ((FileOrigin)s.Origin).Line);
        if (symbol is null) return null;
        // An ability defined inside an object (OWNER$Ability) is indexed on its own; the reference is
        // the owner's, whose definition sits in the same document.
        var owner = symbol.Id.IndexOf(GameIndex.OwnerScopeSeparator);
        if (owner <= 0) return (symbol.Id, symbol.TypeName);
        var ownerId = symbol.Id[..owner];
        var ownerSymbol = document.Symbols.FirstOrDefault(s =>
            s.Kind == GameSymbolKind.XmlObject && s.Id.Equals(ownerId, StringComparison.OrdinalIgnoreCase));
        return (ownerId, ownerSymbol?.TypeName);
    }

    // Every layer's definition of the object, the one the game uses first, then the game's own.
    // The definitions the one the game uses replaces, highest layer first: every layer's below the
    // winner, then the game's. One in a file the editor can open carries its location for a go-to;
    // one inside packed data - a MEG's, the game's - is marked so.
    private List<SymbolRow> OverrideRows(SymbolRow entry)
    {
        var rows = index.DefinitionsOf(entry.Id, entry.Type)
            .Where(s => s is { Kind: GameSymbolKind.XmlObject, Origin: FileOrigin })
            .Select(definition =>
            {
                var origin = (FileOrigin)definition.Origin;
                var layer = index.Documents.GetValueOrDefault(origin.Uri)?.LayerName;
                return new SymbolRow(origin.Uri + "#" + origin.Line,
                    $"{origin.Uri[(origin.Uri.LastIndexOf('/') + 1)..]}:{origin.Line + 1}", definition.TypeName, [],
                    "layer:" + index.LayerRankOf(definition), layer, [])
                {
                    Location = origin.IsNavigable ? new SymbolLocation(origin.Uri, origin.Line) : null,
                    Packed = !origin.IsNavigable
                };
            })
            .ToList();

        if (index.ShippedSymbols.TryGetValue(entry.Id, out var shippedOfId) && shippedOfId.FirstOrDefault(s =>
                s.Kind == GameSymbolKind.XmlObject && OfEntryType(s, entry)) is { } shipped)
            rows.Add(new SymbolRow(entry.Id, entry.Id, shipped.TypeName, [], "game", null, []) { Packed = true });
        return [.. rows.Skip(1)];
    }
}
