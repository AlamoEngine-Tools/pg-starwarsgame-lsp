// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text;
using System.Text.Json;
using PG.StarWarsGame.LSP.Schema.Cache;
using PG.StarWarsGame.LSP.Schema.Yaml;

namespace PG.StarWarsGame.LSP.Schema.Tests;

/// <summary>
///     A manifest comes from the schema's source, which a setting can point anywhere, and its entries
///     are joined to a folder and to an address. The check is the same on every system: a manifest that
///     is refused on Windows is refused on Linux.
/// </summary>
public sealed class ListedSchemaFileTest
{
    [Theory]
    [InlineData("tags/Unit.yaml")]
    [InlineData("types.yaml")]
    [InlineData("enums/Sub/Deep.YML")]
    [InlineData("meta/metafiles.json")]
    [InlineData("tags/A..B.yaml")]
    public void AFileBelowTheFolder_IsTaken(string entry)
    {
        Assert.Null(ListedSchemaFile.Refusal(entry, ListedSchemaFile.SchemaExtensions));
    }

    [Theory]
    [InlineData("../x.yaml")]
    [InlineData("tags/../../x.yaml")]
    [InlineData("tags\\..\\..\\x.yaml")]
    [InlineData("C:/x.yaml")]
    [InlineData("C:x.yaml")]
    [InlineData("/x.yaml")]
    [InlineData("\\x.yaml")]
    [InlineData("\\\\server\\share\\x.yaml")]
    [InlineData("https://elsewhere.test/x.yaml")]
    [InlineData("tags/Unit.yaml:stream.yaml")]
    [InlineData("a.exe")]
    [InlineData("tags/Unit.yaml.exe")]
    [InlineData("tags/Unit")]
    [InlineData("")]
    [InlineData("  ")]
    [InlineData(null)]
    public void AFileTheFolderCannotHold_IsRefusedWithAReason(string? entry)
    {
        Assert.NotNull(ListedSchemaFile.Refusal(entry, ListedSchemaFile.SchemaExtensions));
    }

    [Theory]
    [InlineData("tags")]
    [InlineData("types")]
    [InlineData("kinds")]
    [InlineData("enums")]
    [InlineData("meta")]
    [InlineData("references")]
    public void AManifestThatListsSuchAFile_IsRefusedInEveryCategory_AndNamesIt(string category)
    {
        var json = JsonSerializer.Serialize(new Dictionary<string, object>
        {
            ["schemaVersion"] = "3.0.0",
            [category] = new[] { "tags/Unit.yaml", "../x.yaml" }
        });

        var refusal = Assert.Throws<SchemaManifestException>(() => SchemaManifest.Parse(json));

        Assert.Contains("'../x.yaml'", refusal.Message);
    }

    // Whoever handles a manifest that cannot be read handles this one too.
    [Fact]
    public void TheRefusal_IsAJsonException()
    {
        Assert.IsType<JsonException>(new SchemaManifestException("refused"), false);
    }

    [Fact]
    public void AManifestWithACategoryThatIsNoList_IsRefused()
    {
        Assert.Throws<SchemaManifestException>(() => SchemaManifest.Parse("""{"tags": null}"""));
    }

    [Fact]
    public void AManifestOfFilesBelowItsFolder_IsRead()
    {
        var manifest = SchemaManifest.Parse("""{"tags": ["tags/Unit.yaml"], "meta": ["meta/metafiles.yaml"]}""");

        Assert.Equal(["tags/Unit.yaml", "meta/metafiles.yaml"], manifest!.ListedFiles());
    }

    [Theory]
    [InlineData("api.d.lua", true)]
    [InlineData("entrypoints.json", true)]
    [InlineData("api.d.lua.exe", false)]
    [InlineData("../api.d.lua", false)]
    [InlineData("types.yaml", false)]
    public void ALuaStubFile_EndsInLuaOrJson(string entry, bool taken)
    {
        Assert.Equal(taken, ListedSchemaFile.Refusal(entry, ListedSchemaFile.LuaExtensions) is null);
    }

    // ── the bytes ────────────────────────────────────────────────────────────

    // The manifest's hash covers the files as committed. Measured on schema 3.0.0: 150 of 188 start
    // with a byte order mark, so a hash over their text is another value.
    [Fact]
    public void TheHash_CoversTheBytes_TheByteOrderMarkIncluded()
    {
        var text = "tags: []\n"u8.ToArray();
        byte[] withMark = [.. Encoding.UTF8.Preamble, .. text];

        Assert.NotEqual(SchemaContent.Hash([text]), SchemaContent.Hash([withMark]));
        Assert.Equal("tags: []\n", SchemaContent.Text(withMark));
        Assert.Equal("tags: []\n", SchemaContent.Text(text));
    }

    [Fact]
    public void TheHash_IsSha256OverTheFilesInOrder_InLowerCaseHex()
    {
        var hash = SchemaContent.Hash(["a"u8.ToArray(), "bc"u8.ToArray()]);

        // SHA-256 of "abc".
        Assert.Equal("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", hash);
        Assert.NotEqual(hash, SchemaContent.Hash(["bc"u8.ToArray(), "a"u8.ToArray()]));
    }
}
