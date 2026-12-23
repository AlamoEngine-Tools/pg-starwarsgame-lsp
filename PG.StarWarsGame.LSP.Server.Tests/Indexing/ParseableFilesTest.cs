// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Indexing;

namespace PG.StarWarsGame.LSP.Server.Tests.Indexing;

public sealed class ParseableFilesTest
{
    // Rooted as the host roots a path, so a file the scan enumerates and a path a test spells are the
    // same file to the XML context.
    private static readonly string Mod = Path.Combine(Path.GetPathRoot(Path.GetFullPath("."))!, "mod");
    private static readonly string[] XmlDirectories = [In("Data", "XML")];
    private static readonly string[] ScriptRoots = [In("Data", "Scripts")];

    /// <summary>One file per case of the scan's question, by a name of its own.</summary>
    public static TheoryData<string, bool> Cases => new()
    {
        { In("Data", "XML", "Units.xml"), true },
        { In("Data", "XML", "Sub", "Nested.xml"), true },
        { In("Data", "Scripts", "Story", "Mission.lua"), true },
        // An editor's own file, anywhere in the folder.
        { In(".idea", "workspace.xml"), false },
        // The AI files are in another format, and the XML context leaves them out.
        { In("Data", "XML", "AI", "Goals.xml"), false },
        { In("Tools", "build.lua"), false },
        // XML is read below the XML directories only, and a script below the script roots only.
        { In("Data", "Scripts", "Notes.xml"), false },
        { In("Data", "XML", "Helper.lua"), false },
        // A folder whose name merely starts like an XML directory's.
        { In("Data", "XMLBackup", "Copy.xml"), false },
        { In("Data", "XML", "Readme.txt"), false }
    };

    private static string In(params string[] parts)
    {
        return Path.Combine([Mod, .. parts]);
    }

    private static ParseableFiles Build(MockFileSystem? files = null)
    {
        var fileHelper = new FileHelper(files ?? new MockFileSystem());
        var context = new EaWXmlContext(fileHelper);
        context.SetDirectories(XmlDirectories);
        return new ParseableFiles(fileHelper, [new ByExtension(".xml"), new ByExtension(".lua")], context);
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public void Takes_AnswersForOneFileAsTheScanWould(string path, bool taken)
    {
        Assert.Equal(taken, Build().Takes(path, XmlDirectories, ScriptRoots));
    }

    // One question asked in two places: what the scan collects below the roots is what Takes says of
    // each file there.
    [Fact]
    public void Collect_TakesTheFilesTakesWould()
    {
        var all = Cases.Select(row => row.Data.Item1).ToList();
        var files = new MockFileSystem(all.ToDictionary(path => path, _ => new MockFileData("")));
        var parseable = Build(files);

        var collected = parseable.Collect(XmlDirectories, ScriptRoots);

        Assert.Equal(
            all.Where(path => parseable.Takes(path, XmlDirectories, ScriptRoots)).Select(GamePaths.FileName).Order(),
            collected.Select(GamePaths.FileName).Order());
    }

    private sealed class ByExtension(string extension) : IGameDocumentParser
    {
        public bool CanParse(string fileExtension)
        {
            return fileExtension.Equals(extension, StringComparison.OrdinalIgnoreCase);
        }

        public ValueTask<DocumentIndex> ParseAsync(string documentUri, string text, int version,
            CancellationToken ct)
        {
            throw new NotSupportedException("Nothing is parsed in this test.");
        }
    }
}