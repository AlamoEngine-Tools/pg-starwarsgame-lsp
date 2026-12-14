// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using MessagePack;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Assets.Serialization;

[MessagePackObject]
public sealed class SerializedBaseline
{
    // Bumped whenever the DTO layout OR the content contract changes (e.g. new required
    // FileTypeMap entries); a mismatched (or absent - see Deserialize) baseline is discarded
    // cleanly instead of being interpreted against the wrong layout. Key(10) is appended after
    // the original 10 fields rather than inserted at Key(0), so pre-versioning baselines (which
    // never wrote this key) deserialize it as the CLR default 0 - itself a natural version
    // mismatch, with no separate migration path needed.
    // v2: FileTypeMap now carries the story chain (StoryPlotManifest/StoryParser entries).
    // v3: ModelBones re-keyed from full relative path to bare filename (ModelBoneKey); old caches
    //     carry the wrong keys and must regenerate or every model reads as bones-unavailable.
    // v4: `.ala` added to the asset catalogue, so a model can be asked which animations exist for
    //     it. An older cache simply has none and every model would read as having no clips.
    // v5: ModelTextures added - the texture names inside each shipped .alo. An older baseline has
    //     none, and an absent entry means "never scanned", so every shipped model would be parsed
    //     during validation exactly as before rather than answered from the catalog.
    public const int CurrentSchemaVersion = 5;

    [Key(0)] public GameSymbol[] Symbols { get; set; } = [];
    [Key(1)] public long BuiltAtMs { get; set; }
    [Key(2)] public string SourceManifestHash { get; set; } = string.Empty;
    [Key(3)] public SerializedEnumValues[] DynamicEnumValues { get; set; } = [];

    /// <summary>
    ///     Not read since 0.6.0, and never to be used for anything else. Written as an empty list: the
    ///     servers up to 0.5.2 download every new baseline of this version and refuse one without it.
    /// </summary>
    [Key(4)]
    public SerializedEnumValues[] Unread { get; set; } = [];

    [Key(5)] public SerializedEnumValues[] FileTypeMap { get; set; } = [];
    [Key(6)] public SerializedGroupMemberships[] GroupMemberships { get; set; } = [];
    [Key(7)] public string[] AssetFiles { get; set; } = [];
    [Key(8)] public SerializedEnumValues[] ModelBones { get; set; } = [];
    [Key(9)] public SerializedObjectTags[] ObjectTags { get; set; } = [];
    [Key(10)] public int SchemaVersion { get; set; }

    /// <summary>Texture names inside each shipped model, keyed like <see cref="ModelBones" />.</summary>
    [Key(11)]
    public SerializedEnumValues[] ModelTextures { get; set; } = [];

    /// <summary>
    ///     The shipped <c>.alo</c> files that are particle systems, keyed like <see cref="ModelBones" />
    ///     (#270). Needs no new <see cref="CurrentSchemaVersion" />: a baseline written before it reads
    ///     as none, which lists every <c>.alo</c> as a model - the behaviour before the field.
    /// </summary>
    [Key(12)]
    public string[] ParticleSystems { get; set; } = [];

    /// <summary>
    ///     The proxy names inside each shipped model, keyed like <see cref="ModelBones" /> (#270). Needs
    ///     no new <see cref="CurrentSchemaVersion" />: a baseline written before it reads as none, which
    ///     names no shipped model as a particle system's user - the behaviour before the field.
    /// </summary>
    [Key(13)]
    public SerializedEnumValues[] ModelProxies { get; set; } = [];

    /// <summary>
    ///     Each shipped registry's entries in load order, keyed by the registry's path. Needs no new
    ///     <see cref="CurrentSchemaVersion" />: a baseline written before it reads as none, and every
    ///     registry falls back to <see cref="FileTypeMap" /> - the behaviour before the field.
    /// </summary>
    [Key(14)]
    public SerializedEnumValues[] RegistryLists { get; set; } = [];

    /// <summary>
    ///     Each shipped model's parts with their visible and surface flags, keyed like
    ///     <see cref="ModelBones" /> (#449). Needs no new <see cref="CurrentSchemaVersion" />: a baseline
    ///     written before it reads as none, every model's parts are unknown, and the rule that reads
    ///     them stays silent.
    /// </summary>
    [Key(15)]
    public SerializedModelParts[] ModelParts { get; set; } = [];
}

/// <summary>One model's parts, keyed the way every other consumer spells a model.</summary>
[MessagePackObject]
public sealed class SerializedModelParts
{
    [Key(0)] public string Name { get; set; } = string.Empty;
    [Key(1)] public ModelPart[] Parts { get; set; } = [];
}