// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Testing;
using PG.StarWarsGame.LSP.Xml.Parsing;
using PG.StarWarsGame.LSP.Xml.Tests.Fakes;

namespace PG.StarWarsGame.LSP.Xml.Tests.Parsing;

/// <summary>
///     What the XML parse reads besides the text. The index skips the parse of a text it holds, and a
///     reload changes these without touching the file.
/// </summary>
public sealed class XmlParseInputsTest
{
    private const string Uri = "file:///c:/mod/data/xml/units.xml";

    private static IGameDocumentParser Over(IFileTypeRegistry registry, IEaWXmlContext? context = null)
    {
        return new XmlGameDocumentParser(new FileHelper(new MockFileSystem()), new SchemaProviderBuilder().Build(),
            registry, NullLogger<XmlGameDocumentParser>.Instance, TestParseCache.For(new FakeGameWorkspaceHost()),
            context ?? new AllowAllEaWContext());
    }

    // A file a registry lists after it was indexed, or lists no longer, is the same text with other types.
    [Fact]
    public void ParseInputs_DifferWithTheTypesARegistryGivesTheFile()
    {
        var listedNowhere = Over(new FakeFileTypeRegistry()).ParseInputs(Uri);
        var listed = Over(new FakeFileTypeRegistry().With(Uri, "GameObjectType")).ParseInputs(Uri);
        var listedAsAnother = Over(new FakeFileTypeRegistry().With(Uri, "HardPoint")).ParseInputs(Uri);

        Assert.NotEqual(listedNowhere, listed);
        Assert.NotEqual(listed, listedAsAnother);
    }

    // A story file is indexed under its path below the XML root, and a project file that names another
    // root moves that path.
    [Fact]
    public void ParseInputs_DifferWithThePathBelowTheXmlRoots()
    {
        var registry = new FakeFileTypeRegistry().With(Uri, "GameObjectType");
        var fileHelper = new FileHelper(new MockFileSystem());
        var belowXml = new EaWXmlContext(fileHelper);
        belowXml.SetDirectories(["file:///c:/mod/data/xml"]);
        var belowData = new EaWXmlContext(fileHelper);
        belowData.SetDirectories(["file:///c:/mod/data"]);

        Assert.NotEqual(Over(registry, belowXml).ParseInputs(Uri), Over(registry, belowData).ParseInputs(Uri));
    }

    [Fact]
    public void ParseInputs_AreTheSameWhileNothingTheParseReadsChanges()
    {
        Assert.Equal(
            Over(new FakeFileTypeRegistry().With(Uri, "GameObjectType")).ParseInputs(Uri),
            Over(new FakeFileTypeRegistry().With(Uri, "GameObjectType")).ParseInputs(Uri));
    }
}
