// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging.Abstractions;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Xml.Tests.Fakes;

namespace PG.StarWarsGame.LSP.Xml.Tests;

public sealed class XmlDefinitionHandlerTest
{
    private const string TestUri = "file:///test.xml";
    private const string TargetUri = "file:///units.xml";
    private const string ModelsUri = "file:///test/units.xml";

    //  line 0: <Units>
    //  line 1: <Unit Name="A">
    //  line 2: <Land_Model_Name>EI_TROOPER.ALO</Land_Model_Name>
    //  line 3: <Land_Terrain_Model_Mapping>Temperate, EI_SNOW.ALO, Desert, EI_SAND.ALO</Land_Terrain_Model_Mapping>
    //  line 4: <Space_Model_Name>EV_PACKED.ALO</Space_Model_Name>
    //  line 5: <Land_Model_Name>EI_GONE.ALO</Land_Model_Name>
    //  line 6: <Land_Model_Name>NI_EWOK</Land_Model_Name>
    //  line 7: <Space_Model_Name>EV_SHIPPED.ALO</Space_Model_Name>
    //  line 8: <Max_Speed>1.0</Max_Speed>
    //  line 9: <Icon_Texture>i_hull.png</Icon_Texture>
    //  line 10: <Icon_Texture>i_packed.tga</Icon_Texture>
    //  line 11: <Icon_Texture>i_gone.dds</Icon_Texture>
    //  line 12: <Icon_Texture>i_two.dots.tga</Icon_Texture>
    //  line 13: <Weather_Textures>Rain, t_rain.dds</Weather_Textures>
    //  line 14: </Unit>
    //  line 15: </Units>
    private const string ModelsXml = """
                                     <Units>
                                     <Unit Name="A">
                                     <Land_Model_Name>EI_TROOPER.ALO</Land_Model_Name>
                                     <Land_Terrain_Model_Mapping>Temperate, EI_SNOW.ALO, Desert, EI_SAND.ALO</Land_Terrain_Model_Mapping>
                                     <Space_Model_Name>EV_PACKED.ALO</Space_Model_Name>
                                     <Land_Model_Name>EI_GONE.ALO</Land_Model_Name>
                                     <Land_Model_Name>NI_EWOK</Land_Model_Name>
                                     <Space_Model_Name>EV_SHIPPED.ALO</Space_Model_Name>
                                     <Max_Speed>1.0</Max_Speed>
                                     <Icon_Texture>i_hull.png</Icon_Texture>
                                     <Icon_Texture>i_packed.tga</Icon_Texture>
                                     <Icon_Texture>i_gone.dds</Icon_Texture>
                                     <Icon_Texture>i_two.dots.tga</Icon_Texture>
                                     <Weather_Textures>Rain, t_rain.dds</Weather_Textures>
                                     </Unit>
                                     </Units>
                                     """;

    private static readonly string[] ModelsLines = [.. ModelsXml.Split('\n').Select(l => l.TrimEnd('\r'))];

    private static DefinitionParams At(int line, int character, string uri = TestUri)
    {
        return new DefinitionParams
        {
            TextDocument = new TextDocumentIdentifier { Uri = DocumentUri.From(uri) },
            Position = new Position(line, character)
        };
    }

    private static GameIndex IndexWith(
        DocumentIndex? callerDoc = null,
        GameSymbol? targetSymbol = null,
        DocumentIndex? targetDoc = null)
    {
        var docs = ImmutableDictionary<string, DocumentIndex>.Empty;
        if (callerDoc is not null)
            docs = docs.Add(callerDoc.DocumentUri, callerDoc);
        if (targetDoc is not null)
            docs = docs.Add(targetDoc.DocumentUri, targetDoc);

        var defs = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty;
        if (targetSymbol is not null)
            defs = defs.Add(targetSymbol.Id, ImmutableArray.Create(targetSymbol));

        return new GameIndex(BaselineIndex.Empty, docs, defs,
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty);
    }

    private static DocumentIndex DocWithRef(string uri, string refId, int line, int col, int len)
    {
        return new DocumentIndex(uri, 1, ImmutableArray<GameSymbol>.Empty,
            ImmutableArray.Create(new GameReference(refId, GameSymbolKind.XmlObject, "Unit", uri, line, col, len)));
    }

    private static GameSymbol SymbolAt(string id, string uri, int line)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, "Unit", new FileOrigin(uri, line, null), null);
    }

    private static GameSymbol SymbolInArchive(string id)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, "Unit", new MegArchiveOrigin("data.meg", "units.xml", 0, 0),
            null);
    }

    private static XmlDefinitionHandler BuildHandler(GameIndex index, IEaWXmlContext? ctx = null)
    {
        var indexService = new FakeGameIndexService { Current = index };
        var fileHelper = new FileHelper(new MockFileSystem());
        return new XmlDefinitionHandler(indexService, fileHelper, NullLogger<XmlDefinitionHandler>.Instance,
            ctx ?? new AllowAllEaWContext(), TestParseCache.For(new FakeGameWorkspaceHost(), fileHelper),
            new SchemaProviderBuilder().Build(), new FakeAssets());
    }

    // The model document open in the editor, and a resolver that finds each of its models in one place:
    // the project, a game folder, an archive, the game's listing alone, or nowhere.
    private static XmlDefinitionHandler ModelHandler(GameIndex? index = null)
    {
        var fileHelper = new FileHelper(new MockFileSystem());
        var assets = new FakeAssets()
            .LocatedAt("EI_TROOPER.ALO", @"C:\mod\Data\Art\Models\EI_TROOPER.ALO", GameAssetTier.Workspace)
            .LocatedAt("EI_SNOW.ALO", @"C:\game\Data\Art\Models\EI_SNOW.ALO", GameAssetTier.BaseGameLoose)
            .LocatedAt("NI_EWOK.alo", @"C:\mod\Data\Art\Models\NI_EWOK.ALO", GameAssetTier.Workspace)
            .LocatedAt("EV_PACKED.ALO", "data/art/models/ev_packed.alo", GameAssetTier.Archive)
            .LocatedAt("EV_SHIPPED.ALO", "data/art/models/ev_shipped.alo", GameAssetTier.Shipped)
            .TextureLocatedAt("i_hull.png", @"C:\mod\Data\Art\Textures\I_HULL.PNG", GameAssetTier.Workspace)
            .TextureLocatedAt("i_packed.tga", "data/art/textures/i_packed.tga", GameAssetTier.Archive)
            .TextureLocatedAt("i_gone.tga", @"C:\mod\Data\Art\Textures\I_GONE.TGA", GameAssetTier.Workspace)
            .TextureLocatedAt("i_two.dds", @"C:\mod\Data\Art\Textures\I_TWO.DDS", GameAssetTier.Workspace)
            .TextureLocatedAt("t_rain.dds", @"C:\game\Data\Art\Textures\T_RAIN.DDS", GameAssetTier.BaseGameLoose);
        return new XmlDefinitionHandler(new FakeGameIndexService { Current = index ?? GameIndex.Empty }, fileHelper,
            NullLogger<XmlDefinitionHandler>.Instance, new AllowAllEaWContext(),
            TestParseCache.For(new FakeGameWorkspaceHost(ModelsUri, ModelsXml), fileHelper),
            DefinitionModelSchema.Build(), assets);
    }

    // The link a definition request answers with two characters into `under` on a line of the model document; null for none.
    private static async Task<LocationLink?> ModelLinkAt(int line, string under, GameIndex? index = null)
    {
        var character = ModelsLines[line].IndexOf(under, StringComparison.Ordinal) + 2;
        var result = await ModelHandler(index).Handle(At(line, character, ModelsUri), CancellationToken.None);
        return result is null ? null : Assert.Single(result).LocationLink;
    }

    // ── null / miss cases ─────────────────────────────────────────────────────

    [Fact]
    public async Task Handle_NoDocumentInIndex_ReturnsNull()
    {
        var handler = BuildHandler(GameIndex.Empty);
        var result = await handler.Handle(At(0, 5), CancellationToken.None);
        Assert.Null(result);
    }

    [Fact]
    public async Task Handle_NoCursorHit_ReturnsNull()
    {
        var doc = new DocumentIndex(TestUri, 1,
            ImmutableArray<GameSymbol>.Empty, ImmutableArray<GameReference>.Empty);
        var index = IndexWith(doc);
        var handler = BuildHandler(index);

        var result = await handler.Handle(At(0, 0), CancellationToken.None);
        Assert.Null(result);
    }

    [Fact]
    public async Task Handle_UnresolvedReference_ReturnsNull()
    {
        var doc = DocWithRef(TestUri, "UNIT_MISSING", 0, 4, 12);
        var index = IndexWith(doc); // no definition for UNIT_MISSING
        var handler = BuildHandler(index);

        var result = await handler.Handle(At(0, 5), CancellationToken.None);
        Assert.Null(result);
    }

    [Fact]
    public async Task Handle_SymbolInMegArchive_ReturnsNull()
    {
        var doc = DocWithRef(TestUri, "UNIT_VANILLA", 0, 4, 12);
        var symbol = SymbolInArchive("UNIT_VANILLA");
        var index = IndexWith(doc, symbol);
        var handler = BuildHandler(index);

        var result = await handler.Handle(At(0, 5), CancellationToken.None);
        Assert.Null(result);
    }

    [Fact]
    public async Task Handle_SymbolWithUnknownOrigin_ReturnsNull()
    {
        var doc = DocWithRef(TestUri, "UNIT_X", 0, 4, 6);
        var symbol = new GameSymbol("UNIT_X", GameSymbolKind.XmlObject, "Unit",
            new UnknownOrigin("test"), null);
        var index = IndexWith(doc, symbol);
        var handler = BuildHandler(index);

        var result = await handler.Handle(At(0, 5), CancellationToken.None);
        Assert.Null(result);
    }

    [Fact]
    public async Task Handle_SymbolWithGameRelativeFileOrigin_ReturnsNull()
    {
        // Baseline symbols carry a game-relative path (e.g. DATA\XML\...), not a file:// URI; the editor
        // cannot open it, so go-to must return null rather than navigate to a nonexistent file.
        var doc = DocWithRef(TestUri, "SFX_X", 0, 4, 5);
        var symbol = new GameSymbol("SFX_X", GameSymbolKind.Asset, "SFXEvent",
            new FileOrigin("DATA\\XML\\SFXEVENTSUNITSGROUND.XML", 0, 0), null);
        var index = IndexWith(doc, symbol);
        var handler = BuildHandler(index);

        var result = await handler.Handle(At(0, 5), CancellationToken.None);
        Assert.Null(result);
    }

    // ── successful navigation ─────────────────────────────────────────────────

    [Fact]
    public async Task Handle_CursorOnReference_ReturnsDefinitionLocation()
    {
        var doc = DocWithRef(TestUri, "UNIT_REBEL", 0, 4, 10);
        var symbol = SymbolAt("UNIT_REBEL", TargetUri, 5);
        var index = IndexWith(doc, symbol);
        var handler = BuildHandler(index);

        var result = await handler.Handle(At(0, 7), CancellationToken.None);

        Assert.NotNull(result);
        var link = Assert.Single(result);
        Assert.True(link.IsLocationLink);
        Assert.Equal(TargetUri, link.LocationLink!.TargetUri.ToString());
        Assert.Equal(5, link.LocationLink.TargetRange.Start.Line);
    }

    [Fact]
    public async Task Handle_CursorOnReference_CarriesReferenceSpanAsOriginSelectionRange()
    {
        // Without an originSelectionRange the client falls back to word-at-position guessing to
        // decide the clickable span, so the Ctrl-hover underline/pointer only appears when the
        // reference happens to match the editor's word pattern. Emitting the exact reference span
        // makes the link decoration deterministic.
        var doc = DocWithRef(TestUri, "UNIT_REBEL", 0, 4, 10);
        var symbol = SymbolAt("UNIT_REBEL", TargetUri, 5);
        var index = IndexWith(doc, symbol);
        var handler = BuildHandler(index);

        var result = await handler.Handle(At(0, 7), CancellationToken.None);

        var link = Assert.Single(result!);
        Assert.True(link.IsLocationLink);
        var origin = link.LocationLink!.OriginSelectionRange;
        Assert.NotNull(origin);
        Assert.Equal(0, origin.Start.Line);
        Assert.Equal(4, origin.Start.Character);
        Assert.Equal(0, origin.End.Line);
        Assert.Equal(14, origin.End.Character);
    }

    [Fact]
    public async Task Handle_CursorOnDefinitionItself_ReturnsSelfLocation()
    {
        var defDoc = new DocumentIndex(TestUri, 1,
            ImmutableArray.Create(SymbolAt("UNIT_A", TestUri, 3)),
            ImmutableArray<GameReference>.Empty);
        var index = IndexWith(defDoc, SymbolAt("UNIT_A", TestUri, 3));
        var handler = BuildHandler(index);

        var result = await handler.Handle(At(3, 0), CancellationToken.None);

        Assert.NotNull(result);
        var link = Assert.Single(result);
        Assert.True(link.IsLocationLink);
        Assert.Equal(TestUri, link.LocationLink!.TargetUri.ToString());
        Assert.Equal(3, link.LocationLink.TargetRange.Start.Line);
    }

    // ── URI normalization ─────────────────────────────────────────────────────

    [Fact]
    public async Task Handle_MixedCaseUri_NormalizesBeforeIndexLookup()
    {
        // Index keys are lowercase (canonical). LSP client on Windows may send uppercase drive letter.
        const string lowercaseUri = "file:///d:/units.xml";
        const string mixedCaseUri = "file:///D:/units.xml";

        var doc = DocWithRef(lowercaseUri, "UNIT_A", 0, 4, 6);
        var sym = SymbolAt("UNIT_A", lowercaseUri, 3);
        var index = IndexWith(doc, sym);
        var handler = BuildHandler(index);

        var result = await handler.Handle(At(0, 5, mixedCaseUri), CancellationToken.None);

        Assert.NotNull(result);
        var link = Assert.Single(result);
        Assert.Equal(lowercaseUri, link.LocationLink!.TargetUri.ToString());
    }

    // ── group key - go-to surfaces the co-members ─────────────────────────────

    [Fact]
    public async Task Handle_CursorOnGroupKey_ReturnsCoMembers_NotACollidingSymbol()
    {
        // The cursor is on a group-membership tag value. A symbol with the same id also exists, but
        // the group path wins: go-to surfaces the co-members (the set), not the colliding symbol.
        var memberA = new GroupMembership("Unit_AT_AT", "SFXEvent", new FileOrigin(TestUri, 2, 4));
        var memberB = new GroupMembership("Unit_AT_AT", "SFXEvent", new FileOrigin(TargetUri, 7, 4));
        var groupMembership = new DocumentGroupMembership(memberA, 1, 5, 10);

        var callerDoc = new DocumentIndex(TestUri, 1,
            ImmutableArray<GameSymbol>.Empty,
            ImmutableArray<GameReference>.Empty,
            GroupMemberships: ImmutableArray.Create(groupMembership));

        // A real symbol with the same id in a different file - must NOT be the go-to target.
        const string otherUri = "file:///other.xml";
        var collidingSymbol = SymbolAt("Unit_AT_AT", otherUri, 10);
        var defs = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
            .Add("Unit_AT_AT", ImmutableArray.Create(collidingSymbol));

        var index = new GameIndex(BaselineIndex.Empty,
            ImmutableDictionary<string, DocumentIndex>.Empty.Add(TestUri, callerDoc),
            defs,
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty)
        {
            WorkspaceGroupMemberships =
                ImmutableDictionary.Create<string, ImmutableArray<GroupMembership>>(StringComparer.OrdinalIgnoreCase)
                    .Add("Unit_AT_AT", ImmutableArray.Create(memberA, memberB))
        };

        var handler = BuildHandler(index);
        // Cursor lands on the tag value span (line 1, col 7 - within [5..15))
        var result = await handler.Handle(At(1, 7), CancellationToken.None);

        Assert.NotNull(result);
        var targetUris = result
            .Select(l => l.IsLocationLink ? l.LocationLink!.TargetUri.ToString() : l.Location!.Uri.ToString())
            .ToList();
        Assert.Equal(2, targetUris.Count);
        Assert.Contains(TestUri, targetUris);
        Assert.Contains(TargetUri, targetUris);
        Assert.DoesNotContain(otherUri, targetUris); // the colliding symbol is not the target
    }

    // ── enum reference go-to-definition ──────────────────────────────────────

    [Fact]
    public async Task Handle_EnumReference_NavigatesToEnumValueDefinition()
    {
        const string enumFilePath = "file:///enum/surfacefxtriggertype.xml";
        var enumRef = new GameReference("enum:SurfaceFXTriggerType/GENERIC_TRACK",
            null, null, TestUri, 0, 4, 13);
        var callerDoc = new DocumentIndex(TestUri, 1,
            ImmutableArray<GameSymbol>.Empty, ImmutableArray.Create(enumRef));

        var origin = new FileOrigin(enumFilePath, 2, null);
        var enumDefs = ImmutableDictionary.Create<string, ImmutableDictionary<string, FileOrigin>>(
                StringComparer.OrdinalIgnoreCase)
            .Add("SurfaceFXTriggerType",
                ImmutableDictionary.Create<string, FileOrigin>(StringComparer.OrdinalIgnoreCase)
                    .Add("GENERIC_TRACK", origin));

        var index = new GameIndex(BaselineIndex.Empty,
            ImmutableDictionary<string, DocumentIndex>.Empty.Add(TestUri, callerDoc),
            ImmutableDictionary.Create<string, ImmutableArray<GameSymbol>>(StringComparer.OrdinalIgnoreCase),
            ImmutableDictionary.Create<string, ImmutableArray<GameReference>>(StringComparer.OrdinalIgnoreCase))
        {
            WorkspaceEnumValueDefinitions = enumDefs
        };

        var handler = BuildHandler(index);
        var result = await handler.Handle(At(0, 6), CancellationToken.None);

        Assert.NotNull(result);
        var link = Assert.Single(result);
        Assert.True(link.IsLocationLink);
        Assert.Equal(enumFilePath, link.LocationLink!.TargetUri.ToString());
        Assert.Equal(2, link.LocationLink.TargetRange.Start.Line);
        // Reference span at line 0, chars [4..17) drives the Ctrl-hover link decoration.
        Assert.Equal(4, link.LocationLink.OriginSelectionRange!.Start.Character);
        Assert.Equal(17, link.LocationLink.OriginSelectionRange.End.Character);
    }

    [Fact]
    public async Task Handle_EnumReference_UnknownValue_ReturnsNull()
    {
        var enumRef = new GameReference("enum:SurfaceFXTriggerType/MISSING_VALUE",
            null, null, TestUri, 0, 4, 13);
        var callerDoc = new DocumentIndex(TestUri, 1,
            ImmutableArray<GameSymbol>.Empty, ImmutableArray.Create(enumRef));

        // No WorkspaceEnumValueDefinitions for this enum.
        var index = IndexWith(callerDoc);
        var handler = BuildHandler(index);

        var result = await handler.Handle(At(0, 5), CancellationToken.None);
        Assert.Null(result);
    }

    // ── model references (#185) ──────────────────────────────────────────────

    [Fact]
    public async Task Handle_CursorOnAModelTag_OpensTheLooseModel()
    {
        var link = await ModelLinkAt(2, "EI_TROOPER");

        Assert.NotNull(link);
        Assert.Equal("file:///c:/mod/Data/Art/Models/EI_TROOPER.ALO", link.TargetUri.ToString(), true);
        Assert.Equal(0, link.TargetRange.Start.Line);
        Assert.Equal(0, link.TargetRange.Start.Character);
    }

    [Fact]
    public async Task Handle_CursorOnAModelTag_CarriesTheNameAsOriginSelectionRange()
    {
        var link = await ModelLinkAt(2, "EI_TROOPER");

        var column = ModelsLines[2].IndexOf("EI_TROOPER", StringComparison.Ordinal);
        var origin = link?.OriginSelectionRange;
        Assert.NotNull(origin);
        Assert.Equal(2, origin.Start.Line);
        Assert.Equal(column, origin.Start.Character);
        Assert.Equal(2, origin.End.Line);
        Assert.Equal(column + "EI_TROOPER.ALO".Length, origin.End.Character);
    }

    [Fact]
    public async Task Handle_CursorOnAModelItemOfATuple_OpensThatModel()
    {
        // A loose file of a game folder is a file as much as the project's own.
        var link = await ModelLinkAt(3, "EI_SNOW");

        Assert.NotNull(link);
        Assert.Equal("file:///c:/game/Data/Art/Models/EI_SNOW.ALO", link.TargetUri.ToString(), true);
        var column = ModelsLines[3].IndexOf("EI_SNOW", StringComparison.Ordinal);
        Assert.Equal(column, link.OriginSelectionRange?.Start.Character);
        Assert.Equal(column + "EI_SNOW.ALO".Length, link.OriginSelectionRange?.End.Character);
    }

    [Fact]
    public async Task Handle_CursorOnAnItemOfATupleThatIsNoModel_ReturnsNull()
    {
        Assert.Null(await ModelLinkAt(3, "Temperate"));
    }

    [Fact]
    public async Task Handle_AModelNamedWithoutAnExtension_OpensTheAloTheGameOpens()
    {
        // The game opens the name as written, then its stem with .alo: NI_EWOK loads NI_EWOK.alo.
        var link = await ModelLinkAt(6, "NI_EWOK");

        Assert.NotNull(link);
        Assert.Equal("file:///c:/mod/Data/Art/Models/NI_EWOK.ALO", link.TargetUri.ToString(), true);
    }

    [Theory]
    [InlineData(4, "EV_PACKED")] // an entry of an archive
    [InlineData(7, "EV_SHIPPED")] // a name the game lists, with no install to read it from
    [InlineData(5, "EI_GONE")] // nowhere
    public async Task Handle_AModelWithNoFileOnDisk_ReturnsNull(int line, string under)
    {
        Assert.Null(await ModelLinkAt(line, under));
    }

    [Fact]
    public async Task Handle_AModelWithNoFileOnDisk_DoesNotOpenADefinitionOfTheSameLine()
    {
        // A definition is found by its line alone. A model name that opens nothing must not fall through to
        // one that happens to start on the line the name is written on.
        var onTheLine = SymbolAt("UNIT_A", ModelsUri, 5);
        var doc = new DocumentIndex(ModelsUri, 1, [onTheLine], ImmutableArray<GameReference>.Empty);

        Assert.Null(await ModelLinkAt(5, "EI_GONE", IndexWith(doc, onTheLine)));
    }

    [Fact]
    public async Task Handle_CursorOnTheTagNameOfAModelTag_ReturnsNull()
    {
        var result = await ModelHandler().Handle(At(2, 3, ModelsUri), CancellationToken.None);

        Assert.Null(result);
    }

    // ── texture references (#420) ────────────────────────────────────────────

    [Fact]
    public async Task Handle_CursorOnATextureTag_OpensTheLooseTexture()
    {
        var link = await ModelLinkAt(9, "i_hull");

        Assert.NotNull(link);
        Assert.Equal("file:///c:/mod/Data/Art/Textures/I_HULL.PNG", link.TargetUri.ToString(), true);
        var column = ModelsLines[9].IndexOf("i_hull", StringComparison.Ordinal);
        Assert.Equal(column, link.OriginSelectionRange?.Start.Character);
        Assert.Equal(column + "i_hull.png".Length, link.OriginSelectionRange?.End.Character);
    }

    [Fact]
    public async Task Handle_CursorOnATextureItemOfATuple_OpensThatTexture()
    {
        var link = await ModelLinkAt(13, "t_rain");

        Assert.NotNull(link);
        Assert.Equal("file:///c:/game/Data/Art/Textures/T_RAIN.DDS", link.TargetUri.ToString(), true);
        Assert.Null(await ModelLinkAt(13, "Rain"));
    }

    [Fact]
    public async Task Handle_ATextureNamedWithTwoDots_OpensTheDdsTheGameOpens()
    {
        // The name as written, then its stem up to the FIRST dot as a .dds.
        var link = await ModelLinkAt(12, "i_two");

        Assert.NotNull(link);
        Assert.Equal("file:///c:/mod/Data/Art/Textures/I_TWO.DDS", link.TargetUri.ToString(), true);
    }

    [Theory]
    [InlineData(10, "i_packed")] // an entry of an archive
    [InlineData(11, "i_gone")] // only a .tga of the name exists, which the game never opens for a .dds
    public async Task Handle_ATextureWithNoFileTheGameOpens_ReturnsNull(int line, string under)
    {
        Assert.Null(await ModelLinkAt(line, under));
    }

    // ── EaW directory gating ─────────────────────────────────────────────────

    [Fact]
    public async Task Handle_NonEaWFile_ReturnsNull()
    {
        var handler = BuildHandler(GameIndex.Empty, new DenyAllEaWContext());
        var result = await handler.Handle(At(0, 5), CancellationToken.None);
        Assert.Null(result);
    }

    // ── fakes ─────────────────────────────────────────────────────────────────
}

file static class DefinitionModelSchema
{
    private static readonly XmlTagDefinition[] Tags =
    [
        new()
        {
            Tag = "Land_Model_Name", ValueType = XmlValueType.NameReference, ReferenceKind = ReferenceKind.ModelFile
        },
        new()
        {
            Tag = "Space_Model_Name", ValueType = XmlValueType.NameReference, ReferenceKind = ReferenceKind.ModelFile
        },
        new() { Tag = "Max_Speed", ValueType = XmlValueType.Float },
        new()
        {
            Tag = "Land_Terrain_Model_Mapping", ValueType = XmlValueType.TupleList,
            Slots =
            [
                new TupleSlotDefinition { Label = "Terrain", ReferenceKind = ReferenceKind.Enum },
                new TupleSlotDefinition { Label = "Model", ReferenceKind = ReferenceKind.ModelFile }
            ]
        },
        new()
        {
            Tag = "Icon_Texture", ValueType = XmlValueType.NameReference, ReferenceKind = ReferenceKind.TextureFile
        },
        new()
        {
            Tag = "Weather_Textures", ValueType = XmlValueType.TupleList,
            Slots =
            [
                new TupleSlotDefinition { Label = "Weather", ReferenceKind = ReferenceKind.Enum },
                new TupleSlotDefinition { Label = "Texture", ReferenceKind = ReferenceKind.TextureFile }
            ]
        }
    ];

    public static FakeSchemaProvider Build()
    {
        var builder = new SchemaProviderBuilder();
        foreach (var tag in Tags)
            builder.WithTag(tag);
        return builder.Build();
    }
}