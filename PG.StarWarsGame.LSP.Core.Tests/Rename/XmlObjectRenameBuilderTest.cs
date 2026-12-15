// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging.Abstractions;
using OmniSharp.Extensions.LanguageServer.Protocol;
using PG.StarWarsGame.LSP.Core.Rename;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Core.Tests.Rename;

public sealed class XmlObjectRenameBuilderTest
{
    private const string XmlUri = "file:///units.xml";
    private const string LuaUri = "file:///script.lua";
    private const string OtherXmlUri = "file:///other.xml";

    private static GameIndex BuildIndex(
        ImmutableDictionary<string, ImmutableArray<GameSymbol>>? defs = null,
        ImmutableDictionary<string, ImmutableArray<GameReference>>? refs = null)
    {
        return new GameIndex(BaselineIndex.Empty,
            ImmutableDictionary<string, DocumentIndex>.Empty,
            defs ?? ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty,
            refs ?? ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty);
    }

    private static FakeSchemaProvider SchemaWithUnit()
    {
        return new SchemaProviderBuilder()
            .WithObjectType(new GameObjectTypeDefinition { TypeName = "Unit", NameTag = "Name" })
            .Build();
    }

    [Fact]
    public void Build_DefinitionBlockedByArchive_ReturnsNull()
    {
        var sym = new GameSymbol("UNIT_A", GameSymbolKind.XmlObject, "Unit",
            new MegArchiveOrigin("data.meg", "units.xml", 0, 0), null);
        var index = BuildIndex(
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("UNIT_A", [sym]));

        var result = XmlObjectRenameBuilder.Build("UNIT_A", null, "UNIT_B", index,
            SchemaWithUnit(), Source(new FakeGameWorkspaceHost()), TestCatalogues.English,
            NullLogger.Instance);

        Assert.Null(result);
    }

    [Fact]
    public void Build_NoDefinitionsNoRefs_ReturnsNull()
    {
        var result = XmlObjectRenameBuilder.Build("UNIT_A", null, "UNIT_B", GameIndex.Empty,
            SchemaWithUnit(), Source(new FakeGameWorkspaceHost()), TestCatalogues.English,
            NullLogger.Instance);

        Assert.Null(result);
    }

    /// <summary>A singleton has no name of its own: its type names it, and a rename has nothing to change.</summary>
    [Fact]
    public void Build_ASingleton_ReturnsNull()
    {
        var host = new FakeGameWorkspaceHost();
        host.AddOrUpdate(XmlUri, "<GameConstants>\n</GameConstants>", 1);
        var schema = new SchemaProviderBuilder()
            .WithObjectType(new GameObjectTypeDefinition { TypeName = "GameConstants" })
            .Build();
        var index = BuildIndex(ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("GameConstants",
        [
            new GameSymbol("GameConstants", GameSymbolKind.XmlObject, "GameConstants", new FileOrigin(XmlUri, 0, 0),
                null)
        ]));

        var result = XmlObjectRenameBuilder.Build("GameConstants", "GameConstants", "Constants", index, schema,
            Source(host), TestCatalogues.English, NullLogger.Instance);

        Assert.Null(result);
    }

    [Fact]
    public void Build_DefinitionEdit_NameAttributeFound()
    {
        var sym = new GameSymbol("UNIT_A", GameSymbolKind.XmlObject, "Unit",
            new FileOrigin(XmlUri, 0, null), null);
        var host = new FakeGameWorkspaceHost();
        host.AddOrUpdate(XmlUri, "<Unit Name=\"UNIT_A\"/>", 1);
        var index = BuildIndex(
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("UNIT_A", [sym]));

        var result = XmlObjectRenameBuilder.Build("UNIT_A", null, "UNIT_B", index,
            SchemaWithUnit(), Source(host), TestCatalogues.English,
            NullLogger.Instance);

        Assert.NotNull(result);
        var edits = result.Changes![DocumentUri.From(XmlUri)].ToList();
        var defEdit = Assert.Single(edits);
        Assert.Equal("UNIT_B", defEdit.NewText);
        Assert.Equal(0, defEdit.Range.Start.Line);
        // "<Unit Name=\"UNIT_A\"/>" - Name="UNIT_A" - value starts at col 12
        Assert.Equal(12, defEdit.Range.Start.Character);
        Assert.Equal(18, defEdit.Range.End.Character);
    }

    [Fact]
    public void Build_ReferenceEdit_ProducedFromIndex()
    {
        var r = new GameReference("UNIT_A", GameSymbolKind.XmlObject, "Unit", OtherXmlUri, 2, 5, 6);
        var sym = new GameSymbol("UNIT_A", GameSymbolKind.XmlObject, "Unit",
            new FileOrigin(XmlUri, 0, null), null);
        var host = new FakeGameWorkspaceHost();
        host.AddOrUpdate(XmlUri, "<Unit Name=\"UNIT_A\"/>", 1);
        var index = BuildIndex(
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("UNIT_A", [sym]),
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty.Add("UNIT_A", [r]));

        var result = XmlObjectRenameBuilder.Build("UNIT_A", null, "UNIT_B", index,
            SchemaWithUnit(), Source(host), TestCatalogues.English,
            NullLogger.Instance);

        Assert.NotNull(result);
        Assert.True(result.Changes!.ContainsKey(DocumentUri.From(OtherXmlUri)));
        var refEdit = Assert.Single(result.Changes[DocumentUri.From(OtherXmlUri)]);
        Assert.Equal(2, refEdit.Range.Start.Line);
        Assert.Equal(5, refEdit.Range.Start.Character);
        Assert.Equal(11, refEdit.Range.End.Character);
        Assert.Equal("UNIT_B", refEdit.NewText);
    }

    [Fact]
    public void Build_StoryEventDoubleIndexed_EmitsDefinitionEditOnce()
    {
        // A story event is indexed BOTH as a StoryEvent symbol (matched by the column path) and as
        // a StoryParser object (matched by the Name= nameTag path) at the SAME span. The rename must
        // emit that definition edit once - the client rejects the whole applyEdit if a document has
        // overlapping/duplicate text edits (the real "rename does nothing" bug).
        var storyEvent = new GameSymbol("Story_Ev", GameSymbolKind.XmlObject, "StoryEvent",
            new FileOrigin(XmlUri, 0, 13), null);
        var storyParser = new GameSymbol("Story_Ev", GameSymbolKind.XmlObject, "StoryParser",
            new FileOrigin(XmlUri, 0, 13), null);
        var host = new FakeGameWorkspaceHost();
        host.AddOrUpdate(XmlUri, "<Event Name=\"Story_Ev\"/>", 1);
        var schema = new SchemaProviderBuilder()
            .WithObjectType(new GameObjectTypeDefinition { TypeName = "StoryParser", NameTag = "Name" })
            .Build();
        var index = BuildIndex(ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
            .Add("Story_Ev", [storyEvent, storyParser]));

        var result = XmlObjectRenameBuilder.Build("Story_Ev", null, "Renamed_Ev", index,
            schema, Source(host), TestCatalogues.English, NullLogger.Instance);

        Assert.NotNull(result);
        var edit = Assert.Single(result.Changes![DocumentUri.From(XmlUri)]); // deduped, not two
        Assert.Equal("Renamed_Ev", edit.NewText);
        Assert.Equal(13, edit.Range.Start.Character);
        Assert.Equal(21, edit.Range.End.Character);
    }

    [Fact]
    public void Build_LuaRef_IncludedInEdits()
    {
        var luaRef = new GameReference("UNIT_A", GameSymbolKind.XmlObject, null, LuaUri, 0, 7, 6);
        var sym = new GameSymbol("UNIT_A", GameSymbolKind.XmlObject, "Unit",
            new FileOrigin(XmlUri, 0, null), null);
        var host = new FakeGameWorkspaceHost();
        host.AddOrUpdate(XmlUri, "<Unit Name=\"UNIT_A\"/>", 1);
        var index = BuildIndex(
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("UNIT_A", [sym]),
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty.Add("UNIT_A", [luaRef]));

        var result = XmlObjectRenameBuilder.Build("UNIT_A", null, "UNIT_B", index,
            SchemaWithUnit(), Source(host), TestCatalogues.English,
            NullLogger.Instance);

        Assert.NotNull(result);
        Assert.True(result.Changes!.ContainsKey(DocumentUri.From(LuaUri)));
    }

    // ── fakes ─────────────────────────────────────────────────────────────────

    private static DocumentTextSource Source(IGameWorkspaceHost host)
    {
        return new DocumentTextSource(host, new FileHelper(new MockFileSystem()),
            NullLogger<DocumentTextSource>.Instance);
    }

    /// <summary>
    ///     The definition is renamed however its name is written: an attribute in any case and with either
    ///     quote, spaces around the equals sign and inside the quotes, on a line of its own, beside another
    ///     object on the same line - and whatever case the reference has the rename starts from. 899 objects
    ///     in the shipped files write the attribute <c>name</c>.
    /// </summary>
    [Theory]
    [InlineData("<Unit Name=\"UNIT_A\"/>")]
    [InlineData("<Unit name=\"UNIT_A\"/>")]
    [InlineData("<Unit Name='UNIT_A'/>")]
    [InlineData("<Unit Name = \"UNIT_A\"/>")]
    [InlineData("<Unit Name=\" UNIT_A \"/>")]
    [InlineData("<Unit\n\tName=\"UNIT_A\"/>")]
    [InlineData("<Unit Name=\"UNIT_AB\"/><Unit Name=\"UNIT_A\"/>")]
    [InlineData("<Unit Title=\"UNIT_A\" Name=\"UNIT_A\"/>")]
    public void Build_TheDefinition_IsRenamedHoweverItIsWritten(string definition)
    {
        var text = $"<Units>\n{definition}\n</Units>";
        var host = new FakeGameWorkspaceHost();
        host.AddOrUpdate(XmlUri, text, 1);
        host.AddOrUpdate(OtherXmlUri, "<Type>unit_a</Type>", 1);
        var index = ObjectIndex(new FileOrigin(XmlUri, 1, null),
            new GameReference("unit_a", GameSymbolKind.XmlObject, "Unit", OtherXmlUri, 0, "<Type>".Length, 6));

        var result = XmlObjectRenameBuilder.Build("unit_a", null, "UNIT_B", index, SchemaWithUnit(), Source(host),
            TestCatalogues.English, NullLogger.Instance)!;

        var at = text.LastIndexOf("UNIT_A", StringComparison.Ordinal);
        Assert.Equal(text[..at] + "UNIT_B" + text[(at + 6)..], RenamedTexts.Apply(text, result, XmlUri));
        Assert.Equal("<Type>UNIT_B</Type>", RenamedTexts.Apply("<Type>unit_a</Type>", result, OtherXmlUri));
    }

    /// <summary>References that name an object which is gone are worse than no rename at all.</summary>
    [Fact]
    public void Build_ADefinitionThatMoved_RefusesTheWholeRename()
    {
        var host = new FakeGameWorkspaceHost();
        host.AddOrUpdate(XmlUri, "<Units>\n\n<Unit Name=\"UNIT_A\"/>\n</Units>", 1);

        var refused = Assert.Throws<RenameRefusedException>(() => XmlObjectRenameBuilder.Build("UNIT_A", null, "UNIT_B",
            ObjectIndex(new FileOrigin(XmlUri, 1, null)), SchemaWithUnit(), Source(host), TestCatalogues.English,
            NullLogger.Instance));

        Assert.Equal("'UNIT_A' was not renamed: Line 2 of units.xml does not hold this name.", refused.Message);
    }

    /// <summary>A position the file no longer bears out would write the new name over something else.</summary>
    [Fact]
    public void Build_AReferenceThatMoved_RefusesTheWholeRename()
    {
        var host = new FakeGameWorkspaceHost();
        host.AddOrUpdate(XmlUri, "<Unit Name=\"UNIT_A\"/>", 1);
        host.AddOrUpdate(OtherXmlUri, "<Type><!--UNIT_X-->UNIT_A</Type>", 1);
        var index = ObjectIndex(new FileOrigin(XmlUri, 0, null),
            new GameReference("UNIT_A", GameSymbolKind.XmlObject, "Unit", OtherXmlUri, 0, "<Type>".Length, 6));

        var refused = Assert.Throws<RenameRefusedException>(() => XmlObjectRenameBuilder.Build("UNIT_A", null, "UNIT_B",
            index, SchemaWithUnit(), Source(host), TestCatalogues.English, NullLogger.Instance));

        Assert.Equal("'UNIT_A' was not renamed: Line 1 of other.xml does not hold this name.", refused.Message);
    }

    /// <summary>An ability's id carries its owner; the file names the ability alone, in both places.</summary>
    [Fact]
    public void Build_AnAbilityOfAnObject_IsRenamedByItsOwnName()
    {
        const string text = "<Unit Name=\"U\"><Boost Name=\"UNIT_A\"/><Use>UNIT_A</Use></Unit>";
        var host = new FakeGameWorkspaceHost();
        host.AddOrUpdate(XmlUri, text, 1);
        var symbol = new GameSymbol("U$UNIT_A", GameSymbolKind.XmlObject, "Unit", new FileOrigin(XmlUri, 0, null),
            null);
        var reference = new GameReference("U$UNIT_A", GameSymbolKind.XmlObject, "Unit", XmlUri, 0,
            text.LastIndexOf("UNIT_A", StringComparison.Ordinal), 6);
        var index = BuildIndex(
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("U$UNIT_A", [symbol]),
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty.Add("U$UNIT_A", [reference]));

        var result = XmlObjectRenameBuilder.Build("U$UNIT_A", null, "UNIT_B", index, SchemaWithUnit(), Source(host),
            TestCatalogues.English, NullLogger.Instance)!;

        Assert.Equal(text.Replace("UNIT_A", "UNIT_B"), RenamedTexts.Apply(text, result, XmlUri));
    }

    /// <summary>One object <c>UNIT_A</c> and the references to it; ids compare without case, as the index's do.</summary>
    private static GameIndex ObjectIndex(FileOrigin definition, params GameReference[] references)
    {
        return BuildIndex(
            ImmutableDictionary.Create<string, ImmutableArray<GameSymbol>>(StringComparer.OrdinalIgnoreCase)
                .Add("UNIT_A", [new GameSymbol("UNIT_A", GameSymbolKind.XmlObject, "Unit", definition, null)]),
            ImmutableDictionary.Create<string, ImmutableArray<GameReference>>(StringComparer.OrdinalIgnoreCase)
                .Add("UNIT_A", [.. references]));
    }

    /// <summary>
    ///     Every type is an id space of its own: renaming the Sarlacc faction leaves the Sarlacc unit,
    ///     and the references that mean the unit, as they are.
    /// </summary>
    [Fact]
    public void Build_InOneType_LeavesTheSameNamedObjectOfAnotherType_AndItsReferences()
    {
        const string factions = "file:///factions.xml";
        var faction = new GameSymbol("Sarlacc", GameSymbolKind.XmlObject, "Faction", new FileOrigin(factions, 0, null),
            null);
        var unit = new GameSymbol("Sarlacc", GameSymbolKind.XmlObject, "Unit", new FileOrigin(XmlUri, 0, null), null);
        var host = new FakeGameWorkspaceHost();
        host.AddOrUpdate(factions, "<Faction Name=\"Sarlacc\"/>", 1);
        host.AddOrUpdate(XmlUri, "<Unit Name=\"Sarlacc\"/>", 1);
        var index = BuildIndex(
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("Sarlacc", [unit, faction]),
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty.Add("Sarlacc",
            [
                new GameReference("Sarlacc", GameSymbolKind.XmlObject, "Faction", OtherXmlUri, 3, 10, 7),
                new GameReference("Sarlacc", GameSymbolKind.XmlObject, "Unit", OtherXmlUri, 4, 10, 7)
            ]));
        var schema = new SchemaProviderBuilder()
            .WithObjectType(new GameObjectTypeDefinition { TypeName = "Unit", NameTag = "Name" })
            .WithObjectType(new GameObjectTypeDefinition { TypeName = "Faction", NameTag = "Name" })
            .Build();

        var result = XmlObjectRenameBuilder.Build("Sarlacc", "Faction", "Sarlacc_Pit", index, schema, Source(host),
            TestCatalogues.English,
            NullLogger.Instance);

        Assert.NotNull(result);
        Assert.DoesNotContain(DocumentUri.From(XmlUri), result.Changes!.Keys);
        Assert.Single(result.Changes[DocumentUri.From(factions)]);
        Assert.Equal(3, Assert.Single(result.Changes[DocumentUri.From(OtherXmlUri)]).Range.Start.Line);
    }
}
