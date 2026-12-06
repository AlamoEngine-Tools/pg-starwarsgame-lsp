// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Schema.Yaml.YamlKind;
using PG.StarWarsGame.LSP.Schema.Yaml.YamlReferenceType;
using PG.StarWarsGame.LSP.Schema.Yaml.YamlType;
using YamlDotNet.Serialization;
using YamlDotNet.Serialization.NamingConventions;

namespace PG.StarWarsGame.LSP.Schema.Yaml;

internal static class YamlSchemaParser
{
    private static readonly IDeserializer Deserializer = new DeserializerBuilder()
        .WithNamingConvention(CamelCaseNamingConvention.Instance)
        .IgnoreUnmatchedProperties()
        .Build();

    /// <summary>
    ///     Reads an element's notes.
    ///     <para>
    ///         Fails closed on a kind this server does not know. A note is the schema telling the
    ///         author that something is wrong with what they are using; dropping one we cannot
    ///         classify would turn "this never fires" into silence, which is worse than refusing to
    ///         load. The version gate is what normally catches a newer schema - this is the backstop
    ///         for a kind added within the same major.
    ///     </para>
    /// </summary>
    private static IReadOnlyList<SchemaNote> ReadNotes(List<YamlNote> notes)
    {
        if (notes.Count == 0) return [];

        var read = new List<SchemaNote>(notes.Count);
        foreach (var note in notes)
        {
            if (!Enum.TryParse<SchemaNoteKind>(note.Kind, true, out var kind))
                throw new InvalidOperationException(
                    $"Unknown note kind '{note.Kind}'. The schema declares a note this version of " +
                    "aet-eaw-edit cannot classify, so it cannot say what it means - update the " +
                    $"extension. Known kinds: {string.Join(", ", Enum.GetNames<SchemaNoteKind>())}.");

            read.Add(new SchemaNote(kind, note.Text, note.Value));
        }

        // Ranked here, once, rather than at each of the places that show notes: the order is a fact
        // about the kinds, so every reader should get the same one without having to ask for it.
        return SchemaNote.Ranked(read);
    }

    public static List<RawTagDefinition> ParseTagFile(string yaml, ILogger? logger = null)
    {
        var file = Deserializer.Deserialize<YamlTagFile>(yaml);
        var result = new List<RawTagDefinition>(file.Tags.Count);
        foreach (var entry in file.Tags)
        {
            if (!Enum.TryParse<XmlValueType>(entry.Type, true, out var valueType))
            {
                logger?.LogWarning("Unknown tag type '{Type}' for tag '{Tag}' - skipping", entry.Type, entry.Tag);
                continue;
            }

            var rk = ReferenceKind.None;
            if (entry.ReferenceKind is not null && !Enum.TryParse(entry.ReferenceKind, true, out rk))
                logger?.LogWarning("Unknown referenceKind '{Kind}' for tag '{Tag}' - defaulting to None",
                    entry.ReferenceKind, entry.Tag);

            var st = TagSemanticType.Default;
            if (entry.SemanticType is not null && !Enum.TryParse(entry.SemanticType, true, out st))
            {
                // Fail closed. semanticType describes the SHAPE of the value, so treating an
                // unrecognised one as Default does not ignore it - it makes the server read the
                // value the wrong way and report problems that are not there (a newer schema's
                // "Faction, PlotFile" tuple read as a single filename, then flagged as missing).
                // Dropping the reference kind leaves the tag in place - hover, completion and
                // tag-name features still work - while withholding any claim about its value.
                logger?.LogWarning(
                    "Unknown semanticType '{SemanticType}' for tag '{Tag}' - the value shape is " +
                    "unknown to this server, so its reference validation is disabled. Update the " +
                    "extension if this schema is newer than it.",
                    entry.SemanticType, entry.Tag);
                st = TagSemanticType.Default;
                rk = ReferenceKind.None;
            }

            var variantMode = VariantMode.Replace;
            if (entry.VariantMode is not null && !Enum.TryParse(entry.VariantMode, true, out variantMode))
            {
                logger?.LogWarning("Unknown variantMode '{VariantMode}' for tag '{Tag}' - defaulting to Replace",
                    entry.VariantMode, entry.Tag);
                variantMode = VariantMode.Replace;
            }

            var repeatMode = RepeatMode.REPLACE;
            if (entry.RepeatMode is not null && !Enum.TryParse(entry.RepeatMode, true, out repeatMode))
            {
                logger?.LogWarning("Unknown repeatMode '{RepeatMode}' for tag '{Tag}' - defaulting to replace",
                    entry.RepeatMode, entry.Tag);
                repeatMode = RepeatMode.REPLACE;
            }

            TagValidationOverride? validationOverride = null;
            if (entry.ValidationOverride is { } vo && !string.IsNullOrEmpty(vo.ValidationId))
            {
                var mode = ValidationOverrideMode.Additive;
                if (vo.Mode is not null && !Enum.TryParse(vo.Mode, true, out mode))
                {
                    logger?.LogWarning(
                        "Unknown validationOverride mode '{Mode}' for tag '{Tag}' - defaulting to Additive",
                        vo.Mode, entry.Tag);
                    mode = ValidationOverrideMode.Additive;
                }

                var order = ValidationOverrideOrder.Append;
                if (vo.Order is not null && !Enum.TryParse(vo.Order, true, out order))
                {
                    logger?.LogWarning(
                        "Unknown validationOverride order '{Order}' for tag '{Tag}' - defaulting to Append",
                        vo.Order, entry.Tag);
                    order = ValidationOverrideOrder.Append;
                }

                validationOverride = new TagValidationOverride
                {
                    ValidationId = vo.ValidationId,
                    Mode = mode,
                    Order = order
                };
            }

            result.Add(new RawTagDefinition
            {
                Tag = entry.Tag,
                ValueType = valueType,
                ReferenceKind = rk,
                ReferenceType = entry.ReferenceType,
                EnumName = entry.EnumName,
                AllowedValues = entry.AllowedValues ?? [],
                SemanticType = st,
                ValueGroups = ParseValueGroups(entry.ValueGroup),
                Description = entry.Description,
                Notes = ReadNotes(entry.Notes),
                MultipleAllowed = entry.MultipleAllowed,
                CaseSensitive = entry.CaseSensitive,
                VariantMode = variantMode,
                RepeatMode = repeatMode,
                ValidationOverride = validationOverride,
                Slots = ReadSlots(entry, logger)
            });
        }

        return result;
    }

    /// <summary>
    ///     A tag's tuple slots. An unknown referenceKind leaves the slot untyped rather than
    ///     dropping it: the position still counts, and an untyped slot checks nothing, which is the
    ///     safe failure - a guessed type would report problems that are not there.
    /// </summary>
    private static IReadOnlyList<RawTupleSlot> ReadSlots(YamlTagEntry entry, ILogger? logger)
    {
        if (entry.Slots is not { Count: > 0 } slots) return [];

        return slots.Select(slot =>
        {
            var kind = ReferenceKind.None;
            if (slot.ReferenceKind is not null && !Enum.TryParse(slot.ReferenceKind, true, out kind))
            {
                logger?.LogWarning(
                    "Unknown referenceKind '{Kind}' on slot '{Slot}' of tag '{Tag}' - the slot is left untyped",
                    slot.ReferenceKind, slot.Label, entry.Tag);
                kind = ReferenceKind.None;
            }

            return new RawTupleSlot(slot.Label, kind, slot.ReferenceType, slot.EnumName);
        }).ToList();
    }

    public static List<GameObjectTypeDefinition> ParseTypeFile(string yaml)
    {
        var file = Deserializer.Deserialize<YamlTypeFile>(yaml);
        var result = new List<GameObjectTypeDefinition>(file.Types.Count);
        foreach (var entry in file.Types)
            result.Add(new GameObjectTypeDefinition
            {
                TypeName = entry.TypeName,
                NameTag = entry.NameTag,
                Description = entry.Description,
                Notes = ReadNotes(entry.Notes)
            });
        return result;
    }

    public static List<ObjectKindDefinition> ParseKindFile(string yaml)
    {
        var file = Deserializer.Deserialize<YamlKindFile>(yaml);
        var result = new List<ObjectKindDefinition>(file.Kinds.Count);
        foreach (var entry in file.Kinds)
            result.Add(new ObjectKindDefinition
            {
                Kind = entry.Kind,
                Behaviors = entry.Behaviors,
                Flags = entry.Flags,
                MemberOf = entry.MemberOf,
                Description = entry.Description,
                Notes = ReadNotes(entry.Notes)
            });
        return result;
    }

    public static List<ReferenceTypeDefinition> ParseReferenceTypeFile(string yaml)
    {
        var file = Deserializer.Deserialize<YamlReferenceTypeFile>(yaml);
        var result = new List<ReferenceTypeDefinition>(file.ReferenceTypes.Count);
        foreach (var entry in file.ReferenceTypes)
            result.Add(new ReferenceTypeDefinition
            {
                Name = entry.Name,
                Description = entry.Description,
                Notes = ReadNotes(entry.Notes)
            });
        return result;
    }

    public static HardcodedReferenceSet ParseHardcodedSetFile(string yaml)
    {
        var file = Deserializer.Deserialize<YamlHardcodedSetFile>(yaml);
        var values = new List<HardcodedReferenceSetValue>(file.Values.Count);
        foreach (var v in file.Values)
            values.Add(new HardcodedReferenceSetValue
            {
                Name = v.Name,
                Description = v.Description,
                Notes = ReadNotes(v.Notes),
                Groups = v.Groups
            });
        return new HardcodedReferenceSet
        {
            Name = file.Name,
            Description = file.Description,
            Notes = ReadNotes(file.Notes),
            Values = values
        };
    }

    public static RawEnumDefinition ParseEnumFile(string yaml, ILogger? logger = null)
    {
        var file = Deserializer.Deserialize<YamlEnumFile>(yaml);
        var kind = Enum.TryParse<EnumKind>(file.Kind, true, out var k)
            ? k
            : EnumKind.SchemaFixed;

        if (kind is EnumKind.DynamicXml or EnumKind.GameConstants)
        {
            if (string.IsNullOrEmpty(file.SourceFile))
                logger?.LogWarning("DynamicXml enum '{Name}' is missing sourceFile", file.Name);
            if (file.Values.Count > 0)
                logger?.LogWarning(
                    "DynamicXml enum '{Name}' should not define values in schema; {Count} value(s) will be ignored",
                    file.Name, file.Values.Count);
        }

        var values = new List<RawEnumValueDefinition>(file.Values.Count);
        foreach (var v in file.Values)
        {
            List<RawParamDefinition>? paramDefs = null;
            if (v.Params is { Count: > 0 })
            {
                paramDefs = new List<RawParamDefinition>(v.Params.Count);
                foreach (var p in v.Params)
                {
                    if (!Enum.TryParse<XmlValueType>(p.Type, true, out var paramValueType))
                    {
                        logger?.LogWarning(
                            "Unknown param type '{Type}' at position {Position} for enum value '{Value}' - skipping",
                            p.Type, p.Position, v.Name);
                        continue;
                    }

                    var prk = ReferenceKind.None;
                    if (p.ReferenceKind is not null && !Enum.TryParse(p.ReferenceKind, true, out prk))
                        logger?.LogWarning(
                            "Unknown referenceKind '{Kind}' for param at position {Position} for enum value '{Value}' - defaulting to None",
                            p.ReferenceKind, p.Position, v.Name);

                    paramDefs.Add(new RawParamDefinition
                    {
                        Position = p.Position,
                        ValueType = paramValueType,
                        ReferenceKind = prk,
                        ReferenceType = p.ReferenceType,
                        EnumName = p.EnumName,
                        Optional = p.Optional,
                        Label = p.Label,
                        Description = p.Description,
                        Notes = ReadNotes(p.Notes)
                    });
                }
            }

            values.Add(new RawEnumValueDefinition
            {
                Name = v.Name,
                Value = string.IsNullOrWhiteSpace(v.Value) ? null : v.Value,
                Label = v.Label,
                Description = v.Description,
                Notes = ReadNotes(v.Notes),
                Groups = v.Groups,
                Params = paramDefs?.Count > 0 ? paramDefs : null
            });
        }

        return new RawEnumDefinition
        {
            Name = file.Name,
            Kind = kind,
            IsBitfield = file.IsBitfield,
            SourceFile = file.SourceFile,
            Description = file.Description,
            Notes = ReadNotes(file.Notes),
            Values = values
        };
    }

    private static IReadOnlyList<string> ParseValueGroups(object? raw)
    {
        return raw switch
        {
            string s when s.Length > 0 => [s],
            List<object> list => list.OfType<string>().ToList(),
            _ => []
        };
    }

    public static IReadOnlyList<MetafileDefinition> ParseMetafileFile(string yaml)
    {
        var file = Deserializer.Deserialize<YamlMetafileFile>(yaml);
        var result = new List<MetafileDefinition>(file.Metafiles.Count);
        foreach (var entry in file.Metafiles)
        {
            // Fails closed, for the same reason an unknown note kind does. Skipping the entry
            // registers nothing for that path, so every file behind it stays untyped - and an
            // untyped file is indistinguishable from one the schema never mentioned, which is
            // exactly the question the unregistered-file check has to answer.
            if (!Enum.TryParse<MetafileType>(entry.MetaFileType, true, out var metafileType))
                throw new InvalidOperationException(
                    $"Unknown metaFileType '{entry.MetaFileType}' on '{entry.Path}'. The schema " +
                    "declares a metafile this version of aet-eaw-edit cannot classify, so it " +
                    "cannot register what the file holds - update the extension. Known types: " +
                    $"{string.Join(", ", Enum.GetNames<MetafileType>())}.");

            var normalizedPath = GamePaths.Key(entry.Path);
            result.Add(new MetafileDefinition(normalizedPath, metafileType, entry.Types)
            {
                Notes = ReadNotes(entry.Notes),
                DuplicateNames = ReadDuplicateNames(entry, metafileType)
            });
        }

        return result;
    }

    /// <summary>
    ///     The registry's rule for a name two of its files share. Required on a file registry and
    ///     refused when unknown: without it the server cannot say which definition the game uses, and
    ///     any default would be wrong for some registry - the engine handles them three ways.
    /// </summary>
    private static DuplicateNameRule? ReadDuplicateNames(YamlMetafileEntry entry, MetafileType metafileType)
    {
        if (entry.DuplicateNames is null)
            return metafileType == MetafileType.FileRegistry
                ? throw new InvalidOperationException(
                    $"The file registry '{entry.Path}' declares no duplicateNames. The schema must say " +
                    "which of two same-named definitions the game uses: firstWins, lastWins, merge or firstByName.")
                : null;

        return entry.DuplicateNames switch
        {
            "firstWins" => DuplicateNameRule.FIRST_WINS,
            "lastWins" => DuplicateNameRule.LAST_WINS,
            "merge" => DuplicateNameRule.MERGE,
            "firstByName" => DuplicateNameRule.FIRST_BY_NAME,
            _ => throw new InvalidOperationException(
                $"Unknown duplicateNames '{entry.DuplicateNames}' on '{entry.Path}'. Known rules: " +
                "firstWins, lastWins, merge, firstByName - update the extension if the schema is newer.")
        };
    }

    /// <summary>
    ///     Reads the directories the engine walks, from the same file the metafiles come from.
    ///     <para>
    ///         Kept a separate call rather than folded into <see cref="ParseMetafileFile" />'s return
    ///         so that the three providers already reading metafiles do not change shape for a
    ///         second list; they pick this up where they need it.
    ///     </para>
    /// </summary>
    public static IReadOnlyList<ScannedDirectoryDefinition> ParseScannedDirectories(string yaml)
    {
        var file = Deserializer.Deserialize<YamlMetafileFile>(yaml);
        var result = new List<ScannedDirectoryDefinition>(file.ScannedDirectories.Count);
        foreach (var entry in file.ScannedDirectories)
        {
            // A trailing slash is what tells a directory from a file downstream, so it is added
            // here rather than trusted to the author of the YAML.
            var normalizedPath = GamePaths.Key(entry.Path) + "/";
            result.Add(new ScannedDirectoryDefinition(normalizedPath, entry.Types)
            {
                Notes = ReadNotes(entry.Notes)
            });
        }

        return result;
    }
}