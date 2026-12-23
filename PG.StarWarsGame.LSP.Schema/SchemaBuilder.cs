// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Schema.Yaml;

namespace PG.StarWarsGame.LSP.Schema;

/// <summary>
///     Builds a <see cref="SchemaIndex" /> from the files a manifest lists, wherever they are read from:
///     a schema folder, the web, or the cache a web load left behind. Every source parses each file the
///     same way and reports the same problems in it.
/// </summary>
public static class SchemaBuilder
{
    /// <param name="manifest">The files to read, by category.</param>
    /// <param name="readFile">The text of a file, by its path relative to the schema root.</param>
    /// <param name="logger">Where a problem in a file is reported.</param>
    public static SchemaIndex Build(SchemaManifest manifest, Func<string, string> readFile, ILogger logger)
    {
        var tagsByType = manifest.Tags
            .Select(path => (Path.GetFileNameWithoutExtension(path),
                (IReadOnlyList<RawTagDefinition>)YamlSchemaParser.ParseTagFile(readFile(path), logger)))
            .ToList();
        var types = manifest.Types.SelectMany(path => YamlSchemaParser.ParseTypeFile(readFile(path))).ToList();
        var kinds = manifest.Kinds.SelectMany(path => YamlSchemaParser.ParseKindFile(readFile(path))).ToList();
        var enums = manifest.Enums.Select(path => YamlSchemaParser.ParseEnumFile(readFile(path), logger)).ToList();

        // The scanned directories live in the metafile file, so one read serves both.
        var metafiles = new List<MetafileDefinition>();
        var scannedDirectories = new List<ScannedDirectoryDefinition>();
        foreach (var path in manifest.Meta)
        {
            var yaml = readFile(path);
            metafiles.AddRange(YamlSchemaParser.ParseMetafileFile(yaml));
            scannedDirectories.AddRange(YamlSchemaParser.ParseScannedDirectories(yaml));
        }

        var referenceTypes = manifest.References
            .SelectMany(path => YamlSchemaParser.ParseReferenceTypeFile(readFile(path)))
            .ToList();

        return new SchemaIndex(tagsByType, types, enums, metafiles, kinds, scannedDirectories, referenceTypes);
    }
}