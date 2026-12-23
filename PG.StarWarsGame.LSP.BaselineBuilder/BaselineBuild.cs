// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.CommandLine;
using System.IO.Abstractions;
using System.Security.Cryptography;
using System.Xml;
using System.Xml.Linq;
using AnakinRaW.CommonUtilities.Hashing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using PG.Commons;
using PG.StarWarsGame.Engine;
using PG.StarWarsGame.Engine.GameObjects;
using PG.StarWarsGame.Files.ALO;
using PG.StarWarsGame.Files.ALO.Services;
using PG.StarWarsGame.Files.MEG;
using PG.StarWarsGame.Files.MEG.Data.EntryLocations;
using PG.StarWarsGame.Files.MEG.Services;
using PG.StarWarsGame.Files.MTD;
using PG.StarWarsGame.Files.MTD.Services;
using PG.StarWarsGame.Files.XML;
using PG.StarWarsGame.LSP.Assets.Icons;
using PG.StarWarsGame.LSP.Assets.Projection;
using PG.StarWarsGame.LSP.Assets.Serialization;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Core.Xml;
using PG.StarWarsGame.LSP.Schema.Providers;
using PG.StarWarsGame.LSP.Story.Discovery;
// Aliased: BaselineTag would otherwise read ambiguously beside the engine's own XML tag types.
using Tag = PG.StarWarsGame.LSP.Core.Symbols.BaselineTag;


namespace PG.StarWarsGame.LSP.BaselineBuilder;

/// <summary>The baseline of one game, step by step: what the two verbs of the program run.</summary>
internal static class BaselineBuild
{
// ── Main logic ────────────────────────────────────────────────────────────────

// The baseline of one game, step by step: read what the game ships, project it into symbols, add what
// its archives and registries hold, and write the file and its icon sidecar.
    internal static async Task<int> RunAsync(string enginePath, string? eawLayerPath, string outputFile,
        string? schemaPath)
    {
        var sp = BuildServices(schemaPath);
        var engine = await InitializeEngineAsync(sp, enginePath, eawLayerPath);

        // Compute source manifest hash from StarWarsG.exe + PerceptionFunctionG.dll
        var manifestHash = ComputeManifestHash(enginePath);
        Console.WriteLine($"Manifest hash: {manifestHash}");

        // Adapt engine entries to ProjectableEntry.
        // NOT CARRIED: the tag tree of a shipped game object. ProjectableEntry.Tags stays empty for game
        // objects, so ObjectTags holds none of them and a variant whose base is a shipped object is not
        // merged with its base's tags. Carrying it means reading every child of every shipped object
        // through the engine's GameObjectType - each a BaselineTag(TagName, Value, Fragment, StartLine)
        // with the trimmed inner text, the verbatim outer XML and the 0-based source line - and a file
        // size nobody has measured yet.
        //
        // BEHAVIOURS are read separately and already, in ReadGameObjects: they say what an object IS, so
        // everything that matches objects by kind is blank for the whole base game without them, and
        // waiting for the full tag tree would hold that hostage to a much larger question (every tag of
        // every shipped object, carried verbatim, is a size worth measuring before committing to).
        var gameObjectTypes = engine.GameObjectTypeManager.GameObjectTypes.ToList();
        Console.WriteLine($"Game object types: {gameObjectTypes.Count}");

        var sfxEvents = engine.SfxGameManager.Entries
            .Select(s => new ProjectableEntry(s.Name, "SFXEVENT", s.Location))
            .ToList();
        Console.WriteLine($"SFX events: {sfxEvents.Count}");

        // Read GameConstants.xml via the engine's virtual file system (handles MEG archives)
        var gameConstantsXml = await ReadGameFileAsync(engine, "Data\\XML\\GameConstants.xml");
        var musicEvents = await ReadMusicEventsAsync(engine);
        var shadowBlobMaterials = await ReadShadowBlobMaterialsAsync(engine);
        var factions = ReadFactions(engine);
        var singletons = ReadSingletons(gameConstantsXml);

        var schemaProvider = sp.GetService<ISchemaProvider>();
        var gameObjects = ReadGameObjects(engine, gameObjectTypes, schemaProvider);

        var projector = new GameSymbolProjector(schemaProvider ?? new NullSchemaProvider());
        var baseline = projector.Project(
            gameObjects, sfxEvents, manifestHash, musicEvents, shadowBlobMaterials, singletons, factions);
        Console.WriteLine($"Projected {baseline.SymbolCount} symbol(s) under {baseline.Symbols.Count} id(s)");

        var mtdFileService = sp.GetRequiredService<IMtdService>();
        var (megEntries, openMegEntry) =
            ReadMegArchives(sp.GetRequiredService<IMegService>(), eawLayerPath, enginePath);
        baseline = baseline with { DynamicEnumValues = ExtractDynamicEnums(engine, schemaProvider, gameConstantsXml) };
        baseline = baseline with { GroupMemberships = ExtractGroupMemberships(engine, schemaProvider) };
        baseline = await WithFileTypeRegistryAsync(baseline, engine, schemaProvider);
        baseline = WithAssetCatalog(baseline, engine, megEntries, openMegEntry, sp);
        await WriteBaselineAsync(baseline, outputFile);

        // ── Icon sidecar ──────────────────────────────────────────────────────────
        //
        // Baking the base game's UI icons HERE, rather than reading them in the server, is the whole
        // point: this is the only place holding the engine's MEG-aware GameRepository, so a fully
        // MEG-packed install resolves for free and the running server never needs engine initialisation.
        // Written as a sidecar so the ~3 MB payload is only paid for by sessions that open a preview.
        await WriteIconSidecarAsync(engine, mtdFileService, outputFile, manifestHash);

        return 0;
    }

// ── Steps ─────────────────────────────────────────────────────────────────────

    static ServiceProvider BuildServices(string? schemaPath)
    {
        var services = new ServiceCollection();
        services.AddLogging(b => b.AddConsole().SetMinimumLevel(LogLevel.Information));
        services.AddSingleton<IFileSystem, FileSystem>();
        services.AddSingleton<IHashingService>(sp => new HashingService(sp));
        PetroglyphCommons.ContributeServices(services);
        services.SupportMEG();
        services.SupportALO();
        services.SupportXML();
        services.SupportMTD();
        PetroglyphEngineServiceContribution.ContributeServices(services);

        if (schemaPath is not null && Directory.Exists(schemaPath))
        {
            services.AddSingleton<ISchemaProvider>(sp =>
            {
                var logger = sp.GetRequiredService<ILogger<LocalFileSchemaProvider>>();
                var provider = new LocalFileSchemaProvider(schemaPath,
                    sp.GetRequiredService<IFileSystem>(), logger);
                provider.Load();
                return provider;
            });
            Console.WriteLine($"Schema: {schemaPath}");
        }
        else
        {
            Console.Error.WriteLine(
                $"Schema directory not found ({schemaPath ?? "none"}) - type names will fall back to GameObjectType.");
        }

        return services.BuildServiceProvider();
    }

    static async Task<IStarWarsGameEngineHandle> InitializeEngineAsync(
        IServiceProvider sp, string enginePath, string? eawLayerPath)
    {
        var engineService = sp.GetRequiredService<IPetroglyphStarWarsGameEngineService>();

        Console.WriteLine($"Initializing engine from: {enginePath}");
        // For foc: enginePath=FoC, eawLayerPath=EaW - FocGameRepository loads EaW MEGs from the
        // fallback path first, then FoC MEGs on top. Without the EaW fallback, only FoC-specific
        // game objects are found and EaW-defined objects are absent from the symbol set.
        var locations = new GameLocations(enginePath, eawLayerPath ?? enginePath);
        return await engineService.InitializeAsync(GameEngineType.Foc, locations);
    }

// A file of the game's virtual file system as text, or null when the game has none.
    static async Task<string?> ReadGameFileAsync(IStarWarsGameEngineHandle engine, string path)
    {
        await using var stream = engine.GameRepository.TryOpenFile(path);
        return stream is null ? null : await new StreamReader(stream).ReadToEndAsync();
    }

// ── Music events ──────────────────────────────────────────────────────────────
//
// !!! STOPGAP - DO NOT TREAT AS THE PERMANENT SHAPE OF THIS FEATURE !!!
//
// PG.StarWarsGame.Engine has NO MusicEvent support at all today: no game manager, no entity
// type - unlike SFXEvent, which has a real ISfxEventGameManager (see engine.SfxGameManager
// in RunAsync). This reads and parses MusicEvents.xml directly against the engine's virtual
// file system, entirely bypassing the engine's game-manager abstraction, purely so the LSP
// baseline can carry MusicEvent symbols for go-to-definition/rename/find-references parity
// with SFXEvent. It intentionally does NOT replicate anything else ISfxEventGameManager does
// (locale-aware MEG loading, engine-level validation/error reporting) - those aren't needed
// for symbol-level baseline projection, and adding them here would be reimplementing engine
// internals in the wrong layer.
//
// MusicEvents.xml is a single direct-content file (schema/eaw/meta/metafiles.yaml declares it
// as `metaFileType: directContent`), not a MEG-packed file-list registry like SFXEventFiles.XML
// - so a flat `<MusicEvents><MusicEvent Name="...">...</MusicEvent></MusicEvents>` parse is
// sufficient; there is no per-language variation to resolve.
//
// It stays for as long as PG.StarWarsGame.Engine has no music event manager. With one, this
// reads `engine.MusicEventGameManager` as the SFX events are read, and the parse below goes.
    static async Task<List<ProjectableEntry>> ReadMusicEventsAsync(IStarWarsGameEngineHandle engine)
    {
        var musicEvents = await ReadGameFileAsync(engine, "Data\\XML\\MusicEvents.xml") is { } musicEventsXml
            ? ParseMusicEvents(musicEventsXml)
            : [];

        Console.WriteLine($"Music events: {musicEvents.Count} (parsed from the file itself)");
        return musicEvents;
    }

// ── Shadow blob materials ─────────────────────────────────────────────────────
//
// Same stopgap as music events above (see that comment for the full rationale):
// PG.StarWarsGame.Engine has no shadow-blob-material support, and Shadowblobmaterials.xml is
// another single direct-content file - a flat <Shadow_Blob_Materials><Material name="...">
// list, so a direct parse is sufficient. Note the LOWERCASE `name` attribute (unlike every
// other object type's `Name`); matched case-insensitively for robustness.
//
// It stays for the same reason, and goes with the same change to the engine.
    static async Task<List<ProjectableEntry>> ReadShadowBlobMaterialsAsync(IStarWarsGameEngineHandle engine)
    {
        var shadowBlobMaterials =
            await ReadGameFileAsync(engine, "Data\\XML\\ShadowBlobMaterials.xml") is { } shadowBlobXml
                ? ParseShadowBlobMaterials(shadowBlobXml)
                : [];

        Console.WriteLine($"Shadow blob materials: {shadowBlobMaterials.Count} (parsed from the file itself)");
        return shadowBlobMaterials;
    }

// The music events a MusicEvents.xml declares: each <MusicEvent Name="..."> below the root, with
// the line it stands on. A file that is no XML declares none, and says so.
    internal static List<ProjectableEntry> ParseMusicEvents(string musicEventsXml)
    {
        var musicEvents = new List<ProjectableEntry>();
        try
        {
            var musicDoc = XDocument.Parse(musicEventsXml, LoadOptions.SetLineInfo);
            foreach (var element in musicDoc.Root?.Elements("MusicEvent") ?? [])
            {
                var name = element.Attribute("Name")?.Value;
                if (string.IsNullOrEmpty(name)) continue;
                var line = element is IXmlLineInfo li && li.HasLineInfo() ? li.LineNumber : (int?)null;
                musicEvents.Add(new ProjectableEntry(name, "MUSIC_EVENT",
                    new XmlLocationInfo("Data\\XML\\MusicEvents.xml", line)));
            }
        }
        catch (XmlException ex)
        {
            Console.Error.WriteLine($"Warning: Failed to parse MusicEvents.xml: {ex.Message}");
        }

        return musicEvents;
    }

// The materials a ShadowBlobMaterials.xml declares: each <Material name="..."> below the root, the
// attribute in any case, with the line it stands on.
    internal static List<ProjectableEntry> ParseShadowBlobMaterials(string shadowBlobXml)
    {
        var shadowBlobMaterials = new List<ProjectableEntry>();
        try
        {
            var blobDoc = XDocument.Parse(shadowBlobXml, LoadOptions.SetLineInfo);
            foreach (var element in blobDoc.Root?.Elements() ?? [])
            {
                if (!element.Name.LocalName.Equals("Material", StringComparison.OrdinalIgnoreCase))
                    continue;
                var name = element.Attributes()
                    .FirstOrDefault(a => a.Name.LocalName.Equals("name", StringComparison.OrdinalIgnoreCase))
                    ?.Value;
                if (string.IsNullOrEmpty(name)) continue;
                var line = element is IXmlLineInfo li && li.HasLineInfo() ? li.LineNumber : (int?)null;
                shadowBlobMaterials.Add(new ProjectableEntry(name, "SHADOW_BLOB_MATERIAL",
                    new XmlLocationInfo("Data\\XML\\ShadowBlobMaterials.xml", line)));
            }
        }
        catch (XmlException ex)
        {
            Console.Error.WriteLine($"Warning: Failed to parse ShadowBlobMaterials.xml: {ex.Message}");
        }

        return shadowBlobMaterials;
    }

// ── Factions ──────────────────────────────────────────────────────────────────
//
// The engine keeps factions in a manager of their own that PG.StarWarsGame.Engine does not
// expose, so this is the same direct-parse stopgap as the two above, over the files the
// FactionFiles registry lists. Without it no baseline carried a faction, and a project that
// ships no Factions.xml of its own - a library whose consumers supply it - had vanilla's Rebel
// and Empire reported as missing (2026-11-07).
    static IReadOnlyList<ProjectableEntry> ReadFactions(IStarWarsGameEngineHandle engine)
    {
        var factions = FactionReader.Read("DATA\\XML\\FACTIONFILES.XML",
            path => engine.GameRepository.TryOpenFile(path),
            problem => Console.Error.WriteLine($"Warning: faction file unread - {problem}"));
        Console.WriteLine($"Factions: {factions.Count} (direct-parsed stopgap)");
        return factions;
    }

// ── Singletons (GameConstants) ────────────────────────────────────────────────
//
// A singleton type is declared in the schema with no `nameTag`: one instance, no Name
// attribute, so its TYPE NAME is its id. The engine exposes no manager for these either, so
// this is the same direct-parse stopgap as the ones above.
//
// The TAGS are the whole point. GameConstants holds everything the enum extractor does NOT
// reach - ShipNameTextFiles, the Encyclopedia_* header geometry, the Corruption_* block - and
// without them a mod that ships no GameConstants.xml of its own falls back to nothing.
//
// AudioConstants is declared a singleton too but no such file ships (the audio settings live
// in Audio.xml), so only the files actually present are read.
// Reuses the GameConstants.xml text RunAsync already read rather than opening it a second time.
// A second singleton would want the same treatment against its own file.
    internal static List<ProjectableEntry> ReadSingletons(string? gameConstantsXml)
    {
        var singletons = new List<ProjectableEntry>();
        if (gameConstantsXml is not null)
        {
            const string typeName = "GameConstants";
            const string vfsPath = "Data\\XML\\GameConstants.xml";
            try
            {
                var root = XDocument.Parse(gameConstantsXml, LoadOptions.SetLineInfo).Root;
                if (root is not null
                    && root.Name.LocalName.Equals(typeName, StringComparison.OrdinalIgnoreCase))
                {
                    var tags = root.Elements().Select(child => new Tag(
                        child.Name.LocalName,
                        child.Value.Trim(),
                        // Verbatim element, matching what the workspace tag source captures - sub-object
                        // lists are read back out of the fragment.
                        child.ToString(),
                        child is IXmlLineInfo cli && cli.HasLineInfo() ? cli.LineNumber : 0)).ToList();

                    var rootLine = root is IXmlLineInfo rli && rli.HasLineInfo() ? rli.LineNumber : (int?)null;
                    singletons.Add(new ProjectableEntry(
                        typeName, typeName, new XmlLocationInfo(vfsPath, rootLine), tags));
                }
            }
            catch (XmlException ex)
            {
                Console.Error.WriteLine($"Warning: Failed to parse {vfsPath} for singleton tags: {ex.Message}");
            }
        }

        Console.WriteLine($"Singletons: {singletons.Count} "
                          + $"({singletons.Sum(s => s.Tags?.Count ?? 0)} tag(s), direct-parsed stopgap)");
        return singletons;
    }

// Kind facts, read here because the schema says which flags are worth carrying: exactly the
// ones some kind tests. Behaviours say what an object IS, so everything that matches objects
// by kind is blank for the whole base game without this - the engine's own object model
// carries neither behaviours nor the hero flags. The affiliation and the variant base ride
// along (#286): no tag tree is captured for game objects, and without the base a shipped
// variant could not show its base's faction or behaviours. So do the names each squadron and
// company lists (#347), which make a shipped fighter a Unit - names only, never the counts.
    static List<ProjectableEntry> ReadGameObjects(
        IStarWarsGameEngineHandle engine, IReadOnlyList<GameObjectType> gameObjectTypes,
        ISchemaProvider? schemaProvider)
    {
        var facts = GameObjectFactsReader.Read(
            gameObjectTypes.Select(t => (t.Name, (string?)t.Location.XmlFile)),
            path => engine.GameRepository.TryOpenFile(path),
            ObjectKinds.FlagTagsUsedBy(schemaProvider?.AllKinds ?? []),
            problem => Console.Error.WriteLine($"Warning: kind facts unread for {problem}"),
            (schemaProvider?.AllTags ?? [])
            .Where(t => t.SemanticType == TagSemanticType.VariantParent)
            .Select(t => t.Tag)
            .ToList(),
            ObjectKinds.ListTagsUsedBy(schemaProvider?.AllKinds ?? []));

        var gameObjects = gameObjectTypes
            .Select(t => facts.TryGetValue(t.Name, out var f)
                ? new ProjectableEntry(t.Name, t.ClassificationName, t.Location,
                    Behaviors: f.Behaviors, Flags: f.Flags, Affiliation: f.Affiliation, VariantBaseId: f.VariantBaseId,
                    MemberLists: f.MemberLists)
                : new ProjectableEntry(t.Name, t.ClassificationName, t.Location))
            .ToList();
        Console.WriteLine($"Kind facts: {facts.Values.Count(f => f.Behaviors.Length > 0)} object(s) with behaviours, "
                          + $"{facts.Values.Count(f => f.Flags.Length > 0)} with a tracked flag, "
                          + $"{facts.Values.Count(f => f.Affiliation is not null)} with an affiliation, "
                          + $"{facts.Values.Count(f => f.VariantBaseId is not null)} variant(s), "
                          + $"{facts.Values.Count(f => f.MemberLists.Count > 0)} with a unit list, "
                          + $"{facts.Count} of {gameObjectTypes.Count} read");
        return gameObjects;
    }

// ── MEG loading (EaW layer first, then engine layer) ──────────────────────────
//
// MegLoadOrderResolver ensures non-patch MEGs come first (sorted), then
// patch.meg -> patch2.meg -> 64patch.meg.  SFX MEGs are filtered to
// non_localized + English.  The entry lookup is built with last-wins
// semantics: EaW entries are written first, engine (FoC) entries overwrite
// them for the same normalised path.
    static (List<(string megName, IEnumerable<string> entryPaths)> MegEntries, Func<string, Stream?> OpenMegEntry)
        ReadMegArchives(IMegService megFileService, string? eawLayerPath, string enginePath)
    {
        var entryLookup = new Dictionary<string, MegDataEntryLocationReference>(StringComparer.OrdinalIgnoreCase);
        var megEntries = new List<(string megName, IEnumerable<string> entryPaths)>();

        // Ordered list: EaW paths (if provided) followed by engine paths.
        var orderedMegPaths = BuildOrderedMegPaths(eawLayerPath, enginePath);
        Console.WriteLine($"MEG archives to scan: {orderedMegPaths.Count}");

        foreach (var megPath in orderedMegPaths)
            try
            {
                var megFile = megFileService.LoadFile(megPath);
                var entryPaths = new List<string>(megFile.Archive.Count);
                foreach (var entry in megFile.Archive)
                {
                    var normalized = MegAssetCatalogBuilder.NormalizeMegPath(entry.Path);
                    entryLookup[normalized] = new MegDataEntryLocationReference(megFile, entry);
                    entryPaths.Add(entry.Path);
                }

                megEntries.Add((Path.GetFileName(megPath), entryPaths));
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"Warning: Could not load MEG '{megPath}': {ex.Message}");
            }

        Stream? OpenMegEntry(string normalizedPath)
        {
            if (!entryLookup.TryGetValue(normalizedPath, out var locationRef)) return null;
            try
            {
                // 4.1.4 moved this off the extractor and onto the reference; same read-only stream.
                return locationRef.GetData();
            }
            catch (Exception e)
            {
                // An entry the archive cannot hand out counts as missing, and the build goes on without it.
                Console.WriteLine($"MEG entry skipped - {normalizedPath}: {e.Message}");
                return null;
            }
        }

        return (megEntries, OpenMegEntry);
    }

// ── Dynamic enum extraction ───────────────────────────────────────────────────
    static ImmutableDictionary<string, ImmutableArray<string>> ExtractDynamicEnums(
        IStarWarsGameEngineHandle engine, ISchemaProvider? schemaProvider, string? gameConstantsXml)
    {
        string? EnumFileReader(string path)
        {
            if (path.Contains("gameconstants", StringComparison.OrdinalIgnoreCase))
                return gameConstantsXml;
            // Bare filenames (no directory component) live in data/xml/enum/ in the game archive.
            var fullPath = path.Contains('/') ? path : $"data/xml/enum/{path}";
            using var enumStream = engine.GameRepository.TryOpenFile(fullPath.ToUpperInvariant().Replace('/', '\\'));
            return enumStream is null ? null : new StreamReader(enumStream).ReadToEnd();
        }

        var dynEnums = DynamicEnumExtractor.Extract(schemaProvider ?? new NullSchemaProvider(), EnumFileReader);
        Console.WriteLine(
            $"Dynamic enums: {dynEnums.Count} enum(s), {dynEnums.Sum(kv => kv.Value.Length)} value(s) total");
        return dynEnums;
    }

// ── Group membership extraction ───────────────────────────────────────────────
    static ImmutableDictionary<string, ImmutableArray<GroupMembership>> ExtractGroupMemberships(
        IStarWarsGameEngineHandle engine, ISchemaProvider? schemaProvider)
    {
        var sfxEntries = engine.SfxGameManager.Entries
            .Where(s => !string.IsNullOrEmpty(s.Location.XmlFile))
            .Select(s => (s.Name, s.Location.XmlFile));

        string? GroupFileReader(string path)
        {
            using var groupStream = engine.GameRepository.TryOpenFile(path.ToUpperInvariant().Replace('/', '\\'));
            return groupStream is null ? null : new StreamReader(groupStream).ReadToEnd();
        }

        var groupMemberships = GroupMembershipExtractor.Extract(
            sfxEntries, GroupFileReader, schemaProvider ?? new NullSchemaProvider());
        Console.WriteLine($"Group memberships: {groupMemberships.Count} group(s)");
        return groupMemberships;
    }

// ── File type registry ────────────────────────────────────────────────────────
    static async Task<BaselineIndex> WithFileTypeRegistryAsync(
        BaselineIndex baseline, IStarWarsGameEngineHandle engine, ISchemaProvider? schemaProvider)
    {
        var fileTypeMapBuilder =
            ImmutableDictionary.CreateBuilder<string, ImmutableArray<string>>(StringComparer.OrdinalIgnoreCase);
        var registryListsBuilder =
            ImmutableDictionary.CreateBuilder<string, ImmutableArray<string>>(StringComparer.OrdinalIgnoreCase);
        if (schemaProvider is not null)
            foreach (var def in schemaProvider.AllMetafiles)
            {
                if (def.MetafileType == MetafileType.Special)
                {
                    // Campaign story chain: type every reachable plot manifest and story thread so
                    // workspaces without these files still validate references into vanilla data.
                    var chain = new StoryChainScanner(
                            new GameRepositoryStoryChainFileResolver(p => engine.GameRepository.TryOpenFile(p)))
                        .Scan(def.Path);
                    foreach (var rel in chain.ManifestFiles)
                        fileTypeMapBuilder[NormalizeChainPath(rel)] = ["StoryPlotManifest"];
                    foreach (var rel in chain.ThreadFiles)
                        fileTypeMapBuilder[NormalizeChainPath(rel)] = [StoryReferenceTypes.ThreadFileTypeName];
                    Console.WriteLine(
                        $"Story chain: {chain.ManifestFiles.Count} manifest(s), {chain.ThreadFiles.Count} thread file(s), " +
                        $"{chain.LuaScripts.Count} Lua script(s), {chain.Problems.Count} problem(s)");
                    foreach (var problem in chain.Problems)
                        Console.WriteLine($"  [story-chain] {problem.SourceFile}: {problem.Message}");
                    continue;
                }

                if (def.MetafileType == MetafileType.FileRegistry)
                {
                    var enginePath2 = def.Path.ToUpperInvariant().Replace('/', '\\');
                    await using var stream = engine.GameRepository.TryOpenFile(enginePath2);
                    if (stream is not null)
                        try
                        {
                            var xmlContent = await new StreamReader(stream).ReadToEndAsync();
                            var listed = MetafileReader.ReadFileKeys(xmlContent);
                            registryListsBuilder[GamePaths.Key(def.Path)] = [.. listed];
                            foreach (var normalizedPath in listed)
                                fileTypeMapBuilder[normalizedPath] = [.. def.Types];
                        }
                        catch (Exception ex)
                        {
                            Console.Error.WriteLine($"Warning: Failed to read metafile '{def.Path}': {ex.Message}");
                        }
                }
                else
                {
                    fileTypeMapBuilder[def.Path] = [.. def.Types];
                }
            }

        baseline = baseline with
        {
            FileTypeMap = fileTypeMapBuilder.ToImmutable(), RegistryLists = registryListsBuilder.ToImmutable()
        };
        Console.WriteLine($"File type registry: {baseline.FileTypeMap.Count} file(s) registered");
        Console.WriteLine($"Registry lists: {baseline.RegistryLists.Count} in load order");
        return baseline;
    }

// ── Asset catalog (MEG + loose) ───────────────────────────────────────────────
    static BaselineIndex WithAssetCatalog(BaselineIndex baseline, IStarWarsGameEngineHandle engine,
        List<(string megName, IEnumerable<string> entryPaths)> megEntries, Func<string, Stream?> openMegEntry,
        IServiceProvider sp)
    {
        var aloFileService = sp.GetRequiredService<IAloFileService>();
        var mtdFileService = sp.GetRequiredService<IMtdService>();
        var assetLogger = sp.GetRequiredService<ILoggerFactory>().CreateLogger(nameof(MegAssetCatalogBuilder));
        var looseFileSystem = engine.GameRepository.PGFileSystem.UnderlyingFileSystem;

        // A bone reference resolves against the model's bones OR its mesh names (the engine synthesises a
        // bone at each mesh origin), so the catalog stores the union. The mesh-name shim reads the buffered
        // bytes, but the ALO loader must get the ORIGINAL entry stream: it resolves the model's path via
        // StreamExtensions.GetFilePath, which only understands FileStream / FileSystemStream / IMegFileDataStream
        // - a MemoryStream throws "Unable to get file path from Stream", which the swallowing scan turned into a
        // silently empty baseline. openMegEntry hands us an IMegFileDataStream, so rewind and reuse it; do not
        // dispose it here (TryExtractBones owns it).
        IReadOnlyList<string> GetBones(Stream stream)
        {
            using var buffer = new MemoryStream();
            stream.CopyTo(buffer);
            var bytes = buffer.ToArray();
            return ModelNameCatalog.ReadBoneReferenceTargets(bytes, _ =>
            {
                stream.Seek(0, SeekOrigin.Begin);
                using var model = aloFileService.LoadModel(stream);
                return model.Content.Bones as IReadOnlyList<string> ?? [.. model.Content.Bones];
            });
        }

        IEnumerable<string> GetMtdIcons(Stream stream)
        {
            try
            {
                return mtdFileService.LoadFile(stream).Content.Select(e => e.FileName);
            }
            catch (Exception e)
            {
                // A mega texture that cannot be parsed names no icons, and the build goes on without them.
                Console.WriteLine($"Mega texture skipped - {e.Message}");
                return [];
            }
        }

        // Textures and the model/particle-system kind come straight off the bytes, so this needs none
        // of the stream care above.
        AloScan GetTextures(Stream stream)
        {
            using var buffer = new MemoryStream();
            stream.CopyTo(buffer);
            return ModelTextureNames.Scan(buffer.ToArray());
        }

        var (assetFiles, modelBones, modelTextures, particleSystems, modelProxies, modelParts) =
            MegAssetCatalogBuilder.Build(
                megEntries, looseFileSystem, engine.GameRepository.Path,
                openMegEntry, GetBones, GetMtdIcons, assetLogger, GetTextures);

        baseline = baseline with
        {
            AssetFiles = assetFiles, ModelBones = modelBones, ModelTextures = modelTextures,
            ParticleSystems = particleSystems, ModelProxies = modelProxies, ModelParts = modelParts
        };
        Console.WriteLine($"Asset files: {baseline.AssetFiles.Count} asset file(s) (MEG + loose)");
        Console.WriteLine($"Model bones: {baseline.ModelBones.Count} model(s) with bone data");
        Console.WriteLine($"Model textures: {baseline.ModelTextures.Count} model(s) scanned for textures");
        Console.WriteLine($"Model parts: {baseline.ModelParts.Count} model(s) with part data");
        return baseline;
    }

// ── Serialize ─────────────────────────────────────────────────────────────────
    static async Task WriteBaselineAsync(BaselineIndex baseline, string outputFile)
    {
        // Over the file it replaces, so a rebuild that changes nothing leaves it - and its manifest hash -
        // byte for byte as it was.
        var previous = File.Exists(outputFile) ? await File.ReadAllBytesAsync(outputFile) : null;
        var data = BaselineSerializer.SerializeOver(baseline, previous);

        var outputDir = Path.GetDirectoryName(outputFile);
        if (!string.IsNullOrEmpty(outputDir))
            Directory.CreateDirectory(outputDir);

        await File.WriteAllBytesAsync(outputFile, data);
        Console.WriteLine(ReferenceEquals(data, previous)
            ? $"Unchanged: {outputFile} ({data.Length:N0} bytes)"
            : $"Written: {outputFile} ({data.Length:N0} bytes)");

        var manifestFile = Path.ChangeExtension(outputFile, ".manifest.json");
        await File.WriteAllTextAsync(manifestFile,
            // version 2: symbols carry their behaviour tokens (2026-09-21). The payload itself stays
            // backward compatible - the key is additive - so this marks which artefact answers kind
            // questions, for a human or a future version check, rather than gating the load.
            // schemaVersion: the DTO version a server has to read to load this file. A release of the
            // baseline repository is tagged v<schemaVersion>.<version>.<patch>, the patch counting
            // rebuilds at one manifest version; its workflow checks the tag against these two numbers,
            // and the server resolves the newest tag inside its DTO major.
            $$"""{ "version": 2, "schemaVersion": {{SerializedBaseline.CurrentSchemaVersion}}, "hash": "{{Convert.ToHexString(SHA256.HashData(data)).ToLowerInvariant()}}" }""");
        Console.WriteLine($"Manifest: {manifestFile}");
    }

    static async Task WriteIconSidecarAsync(
        IStarWarsGameEngineHandle engine,
        IMtdService mtdFileService,
        string outputFile,
        string manifestHash)
    {
        // The engine's virtual file system wants backslashed, uppercase paths.
        const string mtdPath = @"DATA\ART\TEXTURES\MT_COMMANDBAR.MTD";
        const string texturePath = @"DATA\ART\TEXTURES\MT_COMMANDBAR.TGA";

        try
        {
            IReadOnlyDictionary<string, byte[]> icons;

            await using (var mtdStream = engine.GameRepository.TryOpenFile(mtdPath))
            await using (var textureStream = engine.GameRepository.TryOpenFile(texturePath))
            {
                if (mtdStream is null || textureStream is null)
                {
                    Console.WriteLine(
                        $"Icons: skipped - {(mtdStream is null ? mtdPath : texturePath)} not found in the game repository.");
                    return;
                }

                var directory = mtdFileService.LoadFile(mtdStream).Content;
                icons = MegaTextureIconExtractor.ExtractAll(directory, textureStream);
            }

            var sidecarFile = IconPackSerializer.SidecarPathFor(outputFile);
            var previous = File.Exists(sidecarFile) ? await File.ReadAllBytesAsync(sidecarFile) : null;
            var pack = IconPackSerializer.SerializeOver(icons, manifestHash, DateTimeOffset.UtcNow, previous);
            await File.WriteAllBytesAsync(sidecarFile, pack);
            Console.WriteLine($"Icons: {sidecarFile} ({icons.Count} icon(s), {pack.Length:N0} bytes)");
        }
        catch (Exception ex)
        {
            // A missing or malformed mega texture must not fail an otherwise good baseline build - the
            // server falls back to its embedded placeholder when the sidecar is absent.
            Console.WriteLine($"Icons: skipped - {ex.Message}");
        }
    }

// ── Helpers ───────────────────────────────────────────────────────────────────

    internal static IReadOnlyList<string> BuildOrderedMegPaths(string? eawLayerPath, string enginePath)
    {
        var result = new List<string>();

        if (eawLayerPath is not null)
        {
            var eawMegs = Directory.GetFiles(eawLayerPath, "*.meg", SearchOption.AllDirectories);
            result.AddRange(MegLoadOrderResolver.Resolve(eawMegs, eawLayerPath));
        }

        var engineMegs = Directory.GetFiles(enginePath, "*.meg", SearchOption.AllDirectories);
        result.AddRange(MegLoadOrderResolver.Resolve(engineMegs, enginePath));

        return result;
    }

// Stored in BaselineIndex.SourceManifestHash as informational metadata only; the LSP server does not
// validate it at runtime. Intended for future version-mismatch tooling - which is now actually
// reachable: the server since gained GameAssetResolver, which reads the configured
// baseGameDirectory/expansionDirectory, so it could compare a live install against the hash the
// baseline was built from and warn when they diverge.
    internal static string ComputeManifestHash(string gamePath)
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var name in new[] { "StarWarsG.exe", "PerceptionFunctionG.dll" })
        {
            var path = Path.Combine(gamePath, name);
            if (File.Exists(path))
                hash.AppendData(File.ReadAllBytes(path));
        }

        return Convert.ToHexString(hash.GetHashAndReset()).ToLowerInvariant();
    }

// Story-chain paths arrive xml-dir-relative with original casing; FileTypeMap keys use the same
// normalization as file-registry entries (forward slashes, lowercase).
    internal static string NormalizeChainPath(string xmlRelativePath)
    {
        return GamePaths.Key(xmlRelativePath);
    }

// Walk up from the binary's directory until we find schema/eaw
// A folder of the repository the builder runs from, found upwards from the binary.
    internal static string? FindInRepository(params string[] relative)
    {
        var dir = AppContext.BaseDirectory;
        for (var i = 0; i < 8; i++)
        {
            var candidate = Path.Combine([dir, .. relative]);
            if (Directory.Exists(candidate))
                return candidate;
            var parent = Directory.GetParent(dir)?.FullName;
            if (parent is null) break;
            dir = parent;
        }

        return null;
    }

    internal static DirectoryInfo? FromEnvironment(string variable)
    {
        return Environment.GetEnvironmentVariable(variable) is { Length: > 0 } path ? new DirectoryInfo(path) : null;
    }

// A game folder from its option or its variable; a missing or absent one is an error naming both.
    internal static string? Folder(DirectoryInfo? folder, string option, string variable)
    {
        if (folder is { Exists: true }) return folder.FullName;
        Console.Error.WriteLine(folder is null
            ? $"No game folder: pass {option} or set {variable}."
            : $"Game folder not found: {folder.FullName}");
        return null;
    }

// The output file from its option, or the repository's baseline/<game>/ file.
    internal static string? Output(FileInfo? output, string game)
    {
        if (output is not null) return output.FullName;
        if (FindInRepository("baseline", game) is { } folder)
            return Path.Combine(folder, $"aet-pg-swg-lsp-{game}-baseline.aet");
        Console.Error.WriteLine($"No output: pass --output, or run from a repository with baseline/{game}/.");
        return null;
    }
}

// MEG-aware story-chain resolver over the game repository (same TryOpenFile access the group
// membership and dynamic-enum extraction already use).
file sealed class GameRepositoryStoryChainFileResolver(Func<string, Stream?> openFile)
    : IStoryChainFileResolver
{
    public StoryChainFile? ReadFile(string xmlRelativePath)
    {
        var enginePath = "DATA\\XML\\" + xmlRelativePath.ToUpperInvariant().Replace('/', '\\');
        using var stream = openFile(enginePath);
        return stream is null ? null : new StoryChainFile(new StreamReader(stream).ReadToEnd(), null);
    }

    // The game repository IS the baseline source - there is nothing behind it to fall back to.
    public bool IsKnownToBaseline(string xmlRelativePath)
    {
        return false;
    }

    // The builder records what the game ships; a hint for the author has no reader here.
    public IReadOnlyList<string> FindByFileName(string fileName)
    {
        return [];
    }
}

// Minimal fallback when no schema is wired - all types become GameObjectType.
file sealed class NullSchemaProvider : ISchemaProvider
{
    public event EventHandler? SchemaRefreshed
    {
        add { }
        remove { }
    }

    public IReadOnlyList<XmlTagDefinition> AllTags => [];
    public IReadOnlyList<GameObjectTypeDefinition> AllObjectTypes => [];
    public IReadOnlyList<EnumDefinition> AllEnums => [];
    public IReadOnlyList<MetafileDefinition> AllMetafiles => [];

    public XmlTagDefinition? GetTag(string t)
    {
        return null;
    }

    public IReadOnlyList<XmlTagDefinition> GetAllTagDefinitions(string t)
    {
        return [];
    }

    public IReadOnlyList<XmlTagDefinition> GetTagsForType(string t)
    {
        return [];
    }

    public EnumDefinition? GetEnum(string e)
    {
        return null;
    }

    public GameObjectTypeDefinition? GetObjectType(string t)
    {
        return null;
    }
}
