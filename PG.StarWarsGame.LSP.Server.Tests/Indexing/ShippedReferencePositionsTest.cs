// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Schema.Providers;
using PG.StarWarsGame.LSP.Xml.Parsing;
using PG.StarWarsGame.LSP.Xml.Util;

namespace PG.StarWarsGame.LSP.Server.Tests.Indexing;

/// <summary>
///     Every reference in the shipped files is recorded where its name is written: the file says the name
///     there. Rename, go-to-definition and the diagnostics all use that span.
/// </summary>
/// <remarks>Local only, like the other corpus tests: set <c>AET_XML_CORPUS=1</c>.</remarks>
public sealed class ShippedReferencePositionsTest
{
    [Fact]
    public async Task EveryReference_IsPlacedOnItsName()
    {
        if (Environment.GetEnvironmentVariable("AET_XML_CORPUS") is not "1")
            Assert.Skip("Set AET_XML_CORPUS=1 to sweep the extracted game trees.");
        var roots = new[] { "eaw", "foc" }.Select(g => Path.Combine(RepositoryFiles.Root, g, "Data", "Xml"))
            .Where(Directory.Exists).ToList();
        if (roots.Count == 0)
            Assert.Skip("No extracted game tree found at the repository root.");

        var ct = TestContext.Current.CancellationToken;
        using var schema = new LocalFileSchemaProvider(Path.Combine(RepositoryFiles.Root, "schema", "eaw"),
            new FileSystem(), NullLogger<LocalFileSchemaProvider>.Instance);
        var files = new FileHelper(new FileSystem());
        var types = new FakeFileTypeRegistry();
        var cache = new XmlParseCache(
            new DocumentTextSource(new FakeGameWorkspaceHost(), files, NullLogger<DocumentTextSource>.Instance), 4,
            NullLogger<XmlParseCache>.Instance);
        var parser = new XmlGameDocumentParser(files, schema, types, NullLogger<XmlGameDocumentParser>.Instance,
            cache, new EveryFile());

        var read = 0;
        var wrong = new List<string>();
        foreach (var path in roots.SelectMany(r => Directory.EnumerateFiles(r, "*.xml", SearchOption.AllDirectories)))
        {
            var text = await File.ReadAllTextAsync(path, ct);
            var uri = new Uri(path).ToString();
            // The story files are the only ones whose references depend on the type of the file.
            if (Path.GetFileName(path).StartsWith("Story_", StringComparison.OrdinalIgnoreCase))
                types.With(uri, "StoryParser");

            var lines = text.Split('\n');
            foreach (var r in (await parser.ParseAsync(uri, text, 1, ct)).References)
            {
                read++;
                var name = Name(r);
                if (!lines[r.Line].AsSpan(r.Column).StartsWith(name, StringComparison.OrdinalIgnoreCase))
                    wrong.Add($"{Path.GetFileName(path)}:{r.Line + 1}:{r.Column + 1} {name}");
            }
        }

        Assert.Empty(wrong);
        Assert.True(read > 100_000, $"Only {read} references were read.");
    }

    /// <summary>The name without the namespace its id carries: an enum, a file kind, an owner.</summary>
    private static string Name(GameReference reference)
    {
        var id = reference.TargetId;
        var start = id.StartsWith("enum:", StringComparison.Ordinal) ? id.IndexOf('/') : id.LastIndexOfAny([':', '$']);
        return id[(start + 1)..];
    }

    private sealed class EveryFile : IEaWXmlContext
    {
        public bool HasDirectories => true;

        public bool IsEaWXmlFile(string fileUri)
        {
            return true;
        }

        public bool IsLeafFile(string fileUri)
        {
            return true;
        }

        public string? TryGetXmlRelativePath(string fileUri)
        {
            return null;
        }

        public void AddDirectory(string absolutePath)
        {
        }

        public void SetDirectories(IEnumerable<string> absolutePaths)
        {
        }

        public void SetLeafDirectories(IEnumerable<string> absolutePaths)
        {
        }
    }
}
