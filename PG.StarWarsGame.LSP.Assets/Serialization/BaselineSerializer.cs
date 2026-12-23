// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Compression;
using MessagePack;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Assets.Serialization;

/// <remarks>
///     Reproducible: every set and map is written in ordinal order, since a hashed collection
///     enumerates in an order .NET randomises per process, and <see cref="SerializeOver" /> keeps a
///     previous file whose content is the same, so a rebuild that changes nothing changes no byte.
/// </remarks>
public static class BaselineSerializer
{
    /// <summary>
    ///     The most a baseline may inflate to: the cap of an index snapshot, since a baseline is the
    ///     index of a game or of a mod built on it. Measured on 2026-12-22: the game's baseline inflates
    ///     to 3.4 MB.
    /// </summary>
    public const int InflatedCap = ProjectIndexSerializer.InflatedCap;

    /// <summary>
    ///     The bytes to write over <paramref name="previous" />: those bytes themselves when they hold
    ///     the same baseline, their build time included; otherwise a new build.
    /// </summary>
    public static byte[] SerializeOver(BaselineIndex baseline, byte[]? previous)
    {
        if (previous is null || Readable(previous) is not { } earlier) return Serialize(baseline);
        var same = Serialize(baseline with { BuiltAt = earlier.BuiltAt });
        return same.AsSpan().SequenceEqual(previous) ? previous : Serialize(baseline);
    }

    // A previous file too large to read is replaced like any other that cannot be read.
    private static BaselineIndex? Readable(byte[] previous)
    {
        try
        {
            return Deserialize(previous);
        }
        catch (SnapshotTooLargeException)
        {
            return null;
        }
    }

    public static byte[] Serialize(BaselineIndex baseline)
    {
        var dto = new SerializedBaseline
        {
            // A stable sort: within one id the definitions keep their projection order, which is what a
            // bare id resolves to once read back.
            Symbols = [.. baseline.AllSymbols.OrderBy(s => s.Id, StringComparer.Ordinal)],
            BuiltAtMs = baseline.BuiltAt.ToUnixTimeMilliseconds(),
            SourceManifestHash = baseline.SourceManifestHash,
            DynamicEnumValues = ToSerializedArray(baseline.DynamicEnumValues),
            FileTypeMap = ToSerializedArray(baseline.FileTypeMap),
            GroupMemberships = ToSerializedGroupMemberships(baseline.GroupMemberships),
            AssetFiles = [.. baseline.AssetFiles.Order(StringComparer.Ordinal)],
            ModelBones = ToSerializedArray(baseline.ModelBones),
            ModelTextures = ToSerializedArray(baseline.ModelTextures),
            ParticleSystems = [.. baseline.ParticleSystems.Order(StringComparer.Ordinal)],
            ModelProxies = ToSerializedArray(baseline.ModelProxies),
            ModelParts =
            [
                .. baseline.ModelParts.OrderBy(kv => kv.Key, StringComparer.Ordinal)
                    .Select(kv => new SerializedModelParts { Name = kv.Key, Parts = [.. kv.Value] })
            ],
            RegistryLists = ToSerializedArray(baseline.RegistryLists),
            ObjectTags = ToSerializedObjectTags(baseline.ObjectTags),
            SchemaVersion = SerializedBaseline.CurrentSchemaVersion
        };
        var msgpack = MessagePackSerializer.Serialize(dto);
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.Optimal))
        {
            gz.Write(msgpack);
        }

        return ms.ToArray();
    }

    /// <summary>
    ///     Returns the baseline, or <see langword="null" /> for a damaged file or one of another format.
    ///     A baseline comes from a path or an address a setting names, so it is read as untrusted: see
    ///     <see cref="UntrustedSnapshot" />.
    /// </summary>
    /// <exception cref="SnapshotTooLargeException">The file inflates past <see cref="InflatedCap" />.</exception>
    public static BaselineIndex? Deserialize(byte[] data)
    {
        return Deserialize(data, InflatedCap);
    }

    /// <summary>The same, with the cap named: a test reads a small file against a small cap.</summary>
    /// <exception cref="SnapshotTooLargeException">The file inflates past <paramref name="cap" />.</exception>
    public static BaselineIndex? Deserialize(byte[] data, int cap)
    {
        try
        {
            var dto = UntrustedSnapshot.Read<SerializedBaseline>(data, cap);
            return dto.SchemaVersion != SerializedBaseline.CurrentSchemaVersion ? null : FromDto(dto);
        }
        catch (Exception ex) when (ex is not SnapshotTooLargeException)
        {
            // A damaged file, or one of another format, is no baseline. BaselineLoader logs it with its path.
            return null;
        }
    }

    private static BaselineIndex FromDto(SerializedBaseline dto)
    {
        var builtAt = DateTimeOffset.FromUnixTimeMilliseconds(dto.BuiltAtMs);
        // Case folded, as the game reads names and as the index keys everything else.
        var symbols = dto.Symbols.GroupBy(s => s.Id, StringComparer.OrdinalIgnoreCase)
            .ToImmutableDictionary(g => g.Key, g => g.ToImmutableArray(), StringComparer.OrdinalIgnoreCase);
        var enums = FromSerializedArray(dto.DynamicEnumValues);
        var fileTypeMap = FromSerializedArray(dto.FileTypeMap);
        var groupMemberships = FromSerializedGroupMemberships(dto.GroupMemberships);
        var assetFiles = dto.AssetFiles.ToImmutableHashSet(StringComparer.OrdinalIgnoreCase);
        // ReSharper disable once NullCoalescingConditionIsAlwaysNotNullAccordingToAPIContract - deserialized data; the declared type is not the payload's contract
        var modelBones = (dto.ModelBones ?? []).ToImmutableDictionary(
            e => e.Name, e => e.Values.ToImmutableArray(), StringComparer.OrdinalIgnoreCase);
        // ReSharper disable once NullCoalescingConditionIsAlwaysNotNullAccordingToAPIContract - deserialized data; the declared type is not the payload's contract
        var modelTextures = (dto.ModelTextures ?? []).ToImmutableDictionary(
            e => e.Name, e => e.Values.ToImmutableArray(), StringComparer.OrdinalIgnoreCase);
        // ReSharper disable once NullCoalescingConditionIsAlwaysNotNullAccordingToAPIContract - deserialized data; the declared type is not the payload's contract
        var objectTags = FromSerializedObjectTags(dto.ObjectTags ?? []);
        return new BaselineIndex(symbols, builtAt, dto.SourceManifestHash, enums, fileTypeMap)
        {
            GroupMemberships = groupMemberships,
            AssetFiles = assetFiles,
            ModelBones = modelBones,
            ModelTextures = modelTextures,
            // ReSharper disable once NullCoalescingConditionIsAlwaysNotNullAccordingToAPIContract - deserialized data; the declared type is not the payload's contract
            ParticleSystems = (dto.ParticleSystems ?? []).ToImmutableHashSet(StringComparer.OrdinalIgnoreCase),
            // ReSharper disable once NullCoalescingConditionIsAlwaysNotNullAccordingToAPIContract - deserialized data; the declared type is not the payload's contract
            ModelProxies = (dto.ModelProxies ?? []).ToImmutableDictionary(
                e => e.Name, e => e.Values.ToImmutableArray(), StringComparer.OrdinalIgnoreCase),
            // ReSharper disable once NullCoalescingConditionIsAlwaysNotNullAccordingToAPIContract - deserialized data; the declared type is not the payload's contract
            ModelParts = (dto.ModelParts ?? []).ToImmutableDictionary(
                e => e.Name, e => e.Parts.ToImmutableArray(), StringComparer.OrdinalIgnoreCase),
            // ReSharper disable once NullCoalescingConditionIsAlwaysNotNullAccordingToAPIContract - deserialized data; the declared type is not the payload's contract
            RegistryLists = (dto.RegistryLists ?? []).ToImmutableDictionary(
                e => e.Name, e => e.Values.ToImmutableArray(), StringComparer.OrdinalIgnoreCase),
            ObjectTags = objectTags
        };
    }

    private static SerializedObjectTags[] ToSerializedObjectTags(
        ImmutableDictionary<string, ImmutableArray<BaselineTag>> dict)
    {
        return
        [
            .. dict.OrderBy(kv => kv.Key, StringComparer.Ordinal)
                .Select(kv => new SerializedObjectTags { Name = kv.Key, Tags = [.. kv.Value] })
        ];
    }

    private static ImmutableDictionary<string, ImmutableArray<BaselineTag>> FromSerializedObjectTags(
        SerializedObjectTags[] arr)
    {
        return arr.ToImmutableDictionary(
            e => e.Name,
            e => e.Tags.ToImmutableArray(),
            StringComparer.OrdinalIgnoreCase);
    }

    private static SerializedEnumValues[] ToSerializedArray(
        ImmutableDictionary<string, ImmutableArray<string>> dict)
    {
        return
        [
            .. dict.OrderBy(kv => kv.Key, StringComparer.Ordinal)
                .Select(kv => new SerializedEnumValues { Name = kv.Key, Values = [.. kv.Value] })
        ];
    }

    private static ImmutableDictionary<string, ImmutableArray<string>> FromSerializedArray(
        SerializedEnumValues[] arr)
    {
        return arr.ToImmutableDictionary(e => e.Name, e => e.Values.ToImmutableArray());
    }

    private static SerializedGroupMemberships[] ToSerializedGroupMemberships(
        ImmutableDictionary<string, ImmutableArray<GroupMembership>> dict)
    {
        return
        [
            .. dict.OrderBy(kv => kv.Key, StringComparer.Ordinal)
                .Select(kv => new SerializedGroupMemberships { GroupKey = kv.Key, Members = [.. kv.Value] })
        ];
    }

    private static ImmutableDictionary<string, ImmutableArray<GroupMembership>> FromSerializedGroupMemberships(
        SerializedGroupMemberships[] arr)
    {
        return arr.ToImmutableDictionary(
            e => e.GroupKey,
            e => e.Members.ToImmutableArray(),
            StringComparer.OrdinalIgnoreCase);
    }
}