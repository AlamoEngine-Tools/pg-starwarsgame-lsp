// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.Json.Nodes;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Persistence;
using PG.StarWarsGame.LSP.Server.ModBrowser.Pages;
using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser.Pages;

/// <summary>
///     A page's default layout is a document embedded in the server (#347): the same typed object a
///     person's saved layout is, read through the same steps, so a layout arranged in the panel
///     becomes a default by copying its entry out of the user state. A document the build cannot
///     place is a bug in the build and is refused when it is read, never drawn half.
/// </summary>
public sealed class DefaultTileLayoutsTest
{
    private const string TypeName = "aetswg.TileLayout";

    private static readonly string[] s_documents =
    [
        "gameObject", "planet", "upgrade", "team", "unit", "xmlType", "models", "particleSystems", "animations",
        "textures", "audio", "luaScripts", "schemaTypes", "schemaTags", "enums", "behaviours", "story", "battle"
    ];

    private static readonly MigrationInventory s_inventory = new(
        [new TypeRegistration(TypeName, TypeVersion.Of("aetswg", 1), typeof(TileLayout))], []);

    // A layout as the user state holds one: its envelope, its columns, its tiles.
    private static string Layout(string type = TypeName, string? version = "aetswg-1.0.0", string size = "height")
    {
        var declared = version is null ? "" : $"\"_typeVersion\": \"{version}\",";
        return $$"""
                 {
                   "_type": "{{type}}", {{declared}}
                   "columns": 4,
                   "tiles": [
                     { "id": "identity", "x": 0, "y": 0, "width": 1, "{{size}}": 3, "shown": true },
                     { "id": "models", "x": 0, "y": 0, "width": 1, "height": 2, "shown": false }
                   ]
                 }
                 """;
    }

    [Fact]
    public void ADocument_IsReadAsTheLayoutItHolds()
    {
        var layout = DefaultTileLayouts.Read("unit", Layout(), s_inventory);

        Assert.Equal(4, layout.Columns);
        Assert.Equal(
            [("identity", 0, 0, 1, 3, true), ("models", 0, 0, 1, 2, false)],
            layout.Tiles.Select(t => (t.Id, t.X, t.Y, t.Width, t.Height, t.Shown)));
    }

    // The steps a saved layout is brought forward by bring a default forward too: one an older build
    // wrote needs no hand edit when the object's shape moves on.
    [Fact]
    public void ADocumentWrittenAtAnOlderVersion_IsBroughtForwardByTheLayoutsSteps()
    {
        var inventory = new MigrationInventory(
            [new TypeRegistration(TypeName, TypeVersion.Of("aetswg", 2), typeof(TileLayout))], [new ColumnsRenamed()]);

        var layout = DefaultTileLayouts.Read("unit", Layout().Replace("\"columns\"", "\"cols\""), inventory);

        Assert.Equal(4, layout.Columns);
        Assert.Equal(2, layout.Tiles.Count);
    }

    [Fact]
    public void ADocumentOfAnotherType_IsRefused_NamingBoth()
    {
        var refused = Assert.Throws<InvalidOperationException>(() =>
            DefaultTileLayouts.Read("unit", Layout("aetswg.DockSize"), s_inventory));

        Assert.Contains("unit", refused.Message);
        Assert.Contains("aetswg.DockSize", refused.Message);
    }

    // An object with no version is one no step can place.
    [Fact]
    public void ADocumentThatDeclaresNoVersion_IsRefused()
    {
        Assert.Throws<InvalidOperationException>(() =>
            DefaultTileLayouts.Read("unit", Layout(version: null), s_inventory));
    }

    [Fact]
    public void ADocumentNewerThanThisBuild_IsRefused()
    {
        Assert.Throws<InvalidOperationException>(() =>
            DefaultTileLayouts.Read("unit", Layout(version: "aetswg-2.0.0"), s_inventory));
    }

    // A misspelt member would otherwise be dropped, and its tile drawn at the size a tile has by default.
    [Fact]
    public void AMemberNoLayoutHas_IsRefused()
    {
        Assert.Throws<InvalidOperationException>(() =>
            DefaultTileLayouts.Read("unit", Layout(size: "heigth"), s_inventory));
    }

    [Fact]
    public void TextThatIsNoJsonObject_IsRefused()
    {
        Assert.Throws<InvalidOperationException>(() => DefaultTileLayouts.Read("unit", "{ \"columns\": ", s_inventory));
        Assert.Throws<InvalidOperationException>(() => DefaultTileLayouts.Read("unit", "[]", s_inventory));
    }

    // Every page's default is shipped as a document of the version this build writes, so none is
    // migrated on every start.
    [Fact]
    public void EveryPage_HasAnEmbeddedDocument_AtTheVersionThisBuildWrites()
    {
        var current = ViewDataObjects.All.Where(r => r.TypeName == TypeName).Select(r => r.Current.ToString())
            .SingleOrDefault();

        Assert.All(s_documents, name =>
        {
            var document = JsonNode.Parse(Assert.IsType<string>(DefaultTileLayouts.Document(name)));
            Assert.Equal((TypeName, current), ((string?)document?["_type"], (string?)document?["_typeVersion"]));
        });
        Assert.Null(DefaultTileLayouts.Document("noSuchPage"));
    }

    /// <summary>A fixture step: before version 2 a layout called its columns something else.</summary>
    private sealed class ColumnsRenamed : ITypeMigration
    {
        public string TypeName => DefaultTileLayoutsTest.TypeName;
        public TypeVersion To => TypeVersion.Of("aetswg", 2);
        public CatalogueText? UserNotice => null;

        public JsonNode Migrate(JsonNode node)
        {
            var root = node.AsObject();
            if (root["cols"] is { } renamed)
            {
                root.Remove("cols");
                root["columns"] = renamed.DeepClone();
            }

            return root;
        }
    }
}