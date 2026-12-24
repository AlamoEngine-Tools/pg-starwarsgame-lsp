// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using MessagePack;

namespace PG.StarWarsGame.LSP.Core.Caching;

[MessagePackObject]
public sealed class ProjectIndexSnapshot
{
    // Bumped whenever the DTO layout changes OR the parser's output semantics change (new
    // reference kinds, id scoping, group membership shapes, ...); a mismatched snapshot is treated
    // as a full miss. Content hashes cannot catch semantic staleness: a snapshot written by an
    // older parser replays its pre-fix output forever, file by file, until each file happens to
    // be edited - so any change to what XmlGameDocumentParser/LuaGameDocumentParser emit MUST
    // come with a bump here.
    // History: 1 = initial; 2 = discard pre-2026-07 snapshots lacking enum:-prefixed references
    // and owner-scoped ability ids (parser changes of 2026-07-02/04 shipped without a bump);
    // 3 = owner-id resolution gained the Name-attribute fallback (2026-07-05) - ability
    // symbol/reference ids changed from bare to owner-scoped for real game files;
    // 4 = Presence_Induced_Animations object references added (2026-07-05);
    // 5 = RelativePath keeps the file's real case (2026-09-09). Every snapshot written before this
    // holds lowercased keys, which are not names a case-sensitive host can open - so they are
    // discarded and rebuilt rather than read back and handed to the filesystem.
    // 6 = symbols carry their behaviour tokens (2026-09-21). A snapshot written before this replays
    // objects with no behaviours, which reads as "this planet is not a planet" - every kind-filtered
    // proposal and check over those files would come back empty rather than wrong-looking.
    // 7 = cross-layer staleness moved from DependencyHashes to CrossLayerFingerprint (2026-09-30).
    // An older snapshot carries no fingerprint, and believing it would keep a layer whose
    // dependency retyped its files - so they are discarded rather than read with an empty key.
    // 8 = entries carry ParserState (2026-09-30). A snapshot written before this has none, so a
    // Lua document served from it contributes no annotations - the very defect the field fixes.
    // Anything that changes the LAYOUT of those opaque bytes needs a bump here too.
    // 9 = 0.4.1 (2026-10-02): tuple and ListMap values are read through the tag's slots - object
    // items become references, an object-keyed ListMap records every item untyped and an enum key
    // none. The schema fingerprint folds in slots too, but a snapshot whose schema did not change
    // would replay the old parser's references.
    // 10 = 0.5.0 (2026-10-28): a reference records the id space it is looked up in (LookupType) -
    // GameObjectType for a tag or slot that names an object kind; it used to resolve by id alone.
    // Still 10 (2026-11-07): a reference records whether the game matches it by the name as written
    // (ExactCase, SerializedReference key 8). Appended, so an older snapshot reads it as false.
    // One bump per release, not per change: within a cycle, clear local caches when parser output
    // changes; only the difference between two releases reaches anyone.
    // 11 = 0.6.0: a game-object symbol carries the preset it copies (GameSymbol.PresetId, #499) and
    // its own affiliation (GameSymbol.Affiliation, #286) and unit lists (GameSymbol.MemberLists,
    // #347). A 0.5.x snapshot has none of them, so every cached object would show no faction, and
    // no fighter its squadron's page, until its file changed. Also in 11: a Lua file's top-level
    // global assignments are symbols (#556); a 0.5.x snapshot would hide every library table. And a Lua
    // file keeps its computed requires (SerializedDocument key 7), which a 0.5.x snapshot does not have.
    public const int CurrentSchemaVersion = 11;

    [Key(0)] public int SchemaVersion { get; set; }

    [Key(1)] public string OverallHash { get; set; } = string.Empty;

    /// <summary>
    ///     Superseded by <see cref="CrossLayerFingerprint" /> and no longer read.
    /// </summary>
    /// <remarks>
    ///     Kept so the Key numbering stays append-only, and written as empty. It asked "did any
    ///     dependency change at all", which discarded a whole dependent layer for one changed line
    ///     - on a four-leaf mod, an edit in the shared core re-parsed everything.
    /// </remarks>
    [Key(2)]
    public SerializedDependencyHash[] DependencyHashes { get; set; } = [];

    [Key(3)] public ProjectFileEntry[] Files { get; set; } = [];

    // SchemaFingerprint.Compute of the schema the snapshot was built under (append-only Key).
    // The schema drives what the parser emits, so a snapshot from a different schema is stale
    // even when every file's content hash matches; empty (pre-fingerprint snapshots) never
    // matches a computed value and is discarded.
    [Key(4)] public string SchemaFingerprint { get; set; } = string.Empty;

    /// <summary>
    ///     <see cref="CrossLayerInputFingerprint" /> of everything this layer's documents read
    ///     from outside their own layer. A mismatch discards the snapshot; a match means a
    ///     dependency's changes cannot have altered how these files parse, so per-file content
    ///     hashes are enough.
    /// </summary>
    [Key(5)]
    public string CrossLayerFingerprint { get; set; } = string.Empty;
}