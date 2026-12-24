// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Buffers;
using System.Buffers.Binary;
using System.Collections.Immutable;
using System.IO.Compression;
using MessagePack;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Core.Tests.Caching;

public sealed class ProjectIndexSerializerTest
{
    // ── a snapshot this server did not write ─────────────────────────────────
    // .aetswg/ lies in the project's folder, and a mod that is downloaded can bring one along. Its
    // snapshots are inflated up to a cap and read with the library's settings for untrusted data.

    private static byte[] Gzip(ReadOnlySpan<byte> data)
    {
        using var packed = new MemoryStream();
        using (var gz = new GZipStream(packed, CompressionLevel.Fastest))
        {
            gz.Write(data);
        }

        return packed.ToArray();
    }

    /// <summary>A snapshot of the current version with one more element than the type has: a value nested this deep.</summary>
    private static byte[] SnapshotWithANestedExtra(int depth)
    {
        var buffer = new ArrayBufferWriter<byte>();
        var writer = new MessagePackWriter(buffer);
        writer.WriteArrayHeader(7);
        writer.Write(ProjectIndexSnapshot.CurrentSchemaVersion);
        writer.Write("hash");
        writer.WriteArrayHeader(0);
        writer.WriteArrayHeader(0);
        writer.Write("schema");
        writer.Write("layers");
        for (var i = 0; i < depth; i++)
            writer.WriteArrayHeader(1);
        writer.WriteNil();
        writer.Flush();
        return Gzip(buffer.WrittenSpan);
    }

    /// <summary>The same file, declaring in its last four bytes that it inflates to <paramref name="size" />.</summary>
    private static byte[] Declaring(byte[] gzip, uint size)
    {
        var declaring = (byte[])gzip.Clone();
        BinaryPrimitives.WriteUInt32LittleEndian(declaring.AsSpan(^4), size);
        return declaring;
    }

    /// <summary>A snapshot that inflates to a little more than <paramref name="size" /> bytes.</summary>
    private static byte[] ASnapshot(int size = 4096)
    {
        return ProjectIndexSerializer.Serialize(new ProjectIndexSnapshot
        {
            SchemaVersion = ProjectIndexSnapshot.CurrentSchemaVersion,
            OverallHash = new string('h', size)
        });
    }

    [Fact]
    public void Deserialize_AnExtraElementNestedAFewLevels_IsPassedOver()
    {
        var snapshot = ProjectIndexSerializer.Deserialize(SnapshotWithANestedExtra(8));

        Assert.Equal("hash", snapshot?.OverallHash);
    }

    // Measured on MessagePack 3.1.12, with the settings for trusted and for untrusted data alike: an
    // element the type does not know is passed over without recursion, however deep it nests. No
    // snapshot type holds itself, so no payload makes the reader recurse past the depth of the types.
    [Fact]
    public void Deserialize_AnExtraElementNestedAMillionLevels_IsPassedOverToo()
    {
        var snapshot = ProjectIndexSerializer.Deserialize(SnapshotWithANestedExtra(1_000_000));

        Assert.Equal("hash", snapshot?.OverallHash);
    }

    [Fact]
    public void Deserialize_ASnapshotWithinTheCap_IsRead()
    {
        Assert.NotNull(ProjectIndexSerializer.Deserialize(ASnapshot(), 8192));
    }

    // A few megabytes of zeros inflate to gigabytes. Nothing past the cap is inflated.
    [Fact]
    public void Deserialize_ASnapshotThatInflatesPastTheCap_IsRefused()
    {
        Assert.Throws<SnapshotTooLargeException>(() => ProjectIndexSerializer.Deserialize(ASnapshot(), 1024));
    }

    // The size a gzip file declares is the file's own claim: one that declares less than it holds is
    // still stopped at the cap, before its end is reached and the claim is found false.
    [Fact]
    public void Deserialize_ASnapshotThatDeclaresLessThanItHolds_IsRefusedAtTheCap()
    {
        Assert.Throws<SnapshotTooLargeException>(() =>
            ProjectIndexSerializer.Deserialize(Declaring(ASnapshot(400_000), 16), 100_000));
    }

    // The cap a real snapshot is read against, without inflating to it: the file declares more.
    [Fact]
    public void Deserialize_ASnapshotThatDeclaresMoreThanTheCap_IsRefusedBeforeItIsInflated()
    {
        var declaring = Declaring(ASnapshot(), ProjectIndexSerializer.InflatedCap + 1u);

        Assert.Throws<SnapshotTooLargeException>(() => ProjectIndexSerializer.Deserialize(declaring));
    }

    [Fact]
    public void TheCaps_AreFourTimesTheLargestSnapshotMeasured_RoundedUp()
    {
        // Measured on 2026-12-22 on a large mod: 117,083,962 bytes for an index, 4,368,999 for bones.
        Assert.InRange(ProjectIndexSerializer.InflatedCap, 4 * 117_083_962, 8 * 117_083_962);
        Assert.InRange(ModelBoneCatalogSerializer.InflatedCap, 4 * 4_368_999, 8 * 4_368_999);
    }

    [Fact]
    public void ABoneSnapshotThatInflatesPastTheCap_IsRefused_AndOneWithinItIsRead()
    {
        var bytes = ModelBoneCatalogSerializer.Serialize(new ModelBoneCatalogSnapshot
        {
            SchemaVersion = ModelBoneCatalogSnapshot.CurrentSchemaVersion,
            Fingerprint = new string('f', 4096)
        });

        Assert.NotNull(ModelBoneCatalogSerializer.Deserialize(bytes, 8192));
        Assert.Throws<SnapshotTooLargeException>(() => ModelBoneCatalogSerializer.Deserialize(bytes, 1024));
        Assert.Throws<SnapshotTooLargeException>(() => ModelBoneCatalogSerializer.Deserialize(
            Declaring(bytes, ModelBoneCatalogSerializer.InflatedCap + 1u)));
    }

    [Fact]
    public void TheReader_UsesTheLibrarysSettingsForUntrustedData()
    {
        Assert.Same(MessagePackSecurity.UntrustedData, UntrustedSnapshot.Options.Security);
    }

    [Fact]
    public void RoundTrip_EmptySnapshot_PreservesValues()
    {
        var snapshot = new ProjectIndexSnapshot
        {
            SchemaVersion = ProjectIndexSnapshot.CurrentSchemaVersion,
            OverallHash = "abc123",
            DependencyHashes = [],
            Files = []
        };

        var bytes = ProjectIndexSerializer.Serialize(snapshot);
        var result = ProjectIndexSerializer.Deserialize(bytes);

        Assert.NotNull(result);
        Assert.Equal(ProjectIndexSnapshot.CurrentSchemaVersion, result.SchemaVersion);
        Assert.Equal("abc123", result.OverallHash);
        Assert.Empty(result.Files);
        Assert.Empty(result.DependencyHashes);
    }

    [Fact]
    public void RoundTrip_WithSymbolsReferencesAndGroupMemberships_PreservesAll()
    {
        var symbol = new GameSymbol("UNIT_A", GameSymbolKind.XmlObject, "GameObjectType",
            new FileOrigin("units.xml", 0, null), null);
        var reference = new GameReference("UNIT_A", GameSymbolKind.XmlObject, "GameObjectType",
            "file:///data/xml/faction.xml", 5, 10, 6);
        var groupMembership = new DocumentGroupMembership(
            new GroupMembership("GROUP_KEY", "GameObjectType", new FileOrigin("units.xml", 0, null)),
            3, 7, 9);

        var document = new SerializedDocument
        {
            Symbols = [symbol],
            References = [SerializedReference.FromRuntime(reference)],
            GroupMemberships = [SerializedDocumentGroupMembership.FromRuntime(groupMembership)],
            RequireArgs = ["lib/helper.lua"],
            LayerRank = 1,
            LayerName = "MyMod"
        };
        var snapshot = new ProjectIndexSnapshot
        {
            SchemaVersion = ProjectIndexSnapshot.CurrentSchemaVersion,
            OverallHash = "deadbeef",
            DependencyHashes =
            [
                new SerializedDependencyHash { ProjectPath = "/dep/dep.pgproj", OverallHash = "dep123" }
            ],
            Files =
            [
                new ProjectFileEntry
                {
                    RelativePath = "data/xml/units.xml", ContentHash = "sha256abc", Document = document
                }
            ]
        };

        var bytes = ProjectIndexSerializer.Serialize(snapshot);
        var result = ProjectIndexSerializer.Deserialize(bytes);

        Assert.NotNull(result);
        Assert.Equal("deadbeef", result.OverallHash);

        var file = Assert.Single(result.Files);
        Assert.Equal("data/xml/units.xml", file.RelativePath);
        Assert.Equal("sha256abc", file.ContentHash);

        var sym = Assert.Single(file.Document.Symbols);
        Assert.Equal("UNIT_A", sym.Id);
        Assert.Equal(GameSymbolKind.XmlObject, sym.Kind);
        Assert.Equal("GameObjectType", sym.TypeName);

        var refDto = Assert.Single(file.Document.References);
        Assert.Equal("UNIT_A", refDto.TargetId);
        Assert.Equal(GameSymbolKind.XmlObject, refDto.ExpectedKind);
        Assert.Equal(5, refDto.Line);
        Assert.Equal(10, refDto.Column);
        Assert.Equal(6, refDto.Length);

        Assert.Equal("lib/helper.lua", Assert.Single(file.Document.RequireArgs));
        Assert.Equal(1, file.Document.LayerRank);
        Assert.Equal("MyMod", file.Document.LayerName);

        var gm = Assert.Single(file.Document.GroupMemberships);
        Assert.Equal("GROUP_KEY", gm.Membership.GroupKey);
        Assert.Equal("GameObjectType", gm.Membership.MemberTypeName);
        Assert.Equal(3, gm.TagLine);
        Assert.Equal(7, gm.TagColumn);
        Assert.Equal(9, gm.TagLength);

        var dep = Assert.Single(result.DependencyHashes);
        Assert.Equal("/dep/dep.pgproj", dep.ProjectPath);
        Assert.Equal("dep123", dep.OverallHash);
    }

    [Fact]
    public void RoundTrip_DocumentIndex_ConvertionPreservesFields()
    {
        var symbol = new GameSymbol("LUA_GLOBAL", GameSymbolKind.LuaGlobal, null,
            new FileOrigin("script.lua", 2, null), "desc");
        var reference = new GameReference("OTHER", null, null, "file:///script.lua", 1, 0, 5);
        var doc = new DocumentIndex(
            "file:///data/xml/units.xml",
            7,
            ImmutableArray.Create(symbol),
            ImmutableArray.Create(reference),
            ImmutableArray.Create("lib.lua"),
            ImmutableArray<DocumentGroupMembership>.Empty,
            2,
            "RootMod") { ComputedRequires = ["plugins/*"] };

        var entry = ProjectIndexSerializer.ToEntry("data/xml/units.xml", "hash999", doc);
        var snapshot = ProjectIndexSerializer.Deserialize(ProjectIndexSerializer.Serialize(new ProjectIndexSnapshot
            { SchemaVersion = ProjectIndexSnapshot.CurrentSchemaVersion, Files = [entry] }));
        var restored = ProjectIndexSerializer.FromEntry(Assert.Single(snapshot!.Files),
            "file:///data/xml/units.xml");

        Assert.Equal("file:///data/xml/units.xml", restored.DocumentUri);
        Assert.Equal(0, restored.Version); // version resets to 0
        Assert.Equal(2, restored.LayerRank);
        Assert.Equal("RootMod", restored.LayerName);
        Assert.Equal("LUA_GLOBAL", Assert.Single(restored.Symbols).Id);
        Assert.Equal("OTHER", Assert.Single(restored.References).TargetId);
        Assert.Equal("lib.lua", Assert.Single(restored.RequireArgs));
        Assert.Equal("plugins/*", Assert.Single(restored.ComputedRequires));
    }

    [Fact]
    public void FromEntry_PutsTheDocumentsOwnSymbolsAndReferences_UnderTheUriItIsFoundAtNow()
    {
        // A snapshot outlives the spelling it was written under - a project folder moved, or a
        // directory first indexed as "data/xml" and now as the disk's "Data/Xml" (#291). Its file
        // matches by relative path and hash, so it is reused; what it says about where its symbols
        // are has to come along, or a definition is handed out under a path that is not the file's.
        const string written = "file:///d:/mods/foc/data/xml/Units.xml";
        const string now = "file:///D:/Mods/FoC/Data/Xml/Units.xml";
        var own = new GameSymbol("Star_Destroyer", GameSymbolKind.XmlObject, "SpaceUnit",
            new FileOrigin(written, 4, 2), null);
        var elsewhere = new GameSymbol("Other", GameSymbolKind.XmlObject, "SpaceUnit",
            new FileOrigin("file:///d:/mods/foc/data/xml/Other.xml", 1, 2), null);
        var reference = new GameReference("Tie_Fighter", null, null, written, 6, 4, 11);
        var doc = new DocumentIndex(written, 3, [own, elsewhere], [reference], [], [], 0, "FoC");

        var restored = ProjectIndexSerializer.FromEntry(
            ProjectIndexSerializer.ToEntry("data/xml/units.xml", "h", doc), now);

        Assert.Equal(new FileOrigin(now, 4, 2), restored.Symbols[0].Origin);
        Assert.Equal(elsewhere.Origin, restored.Symbols[1].Origin);
        Assert.Equal(now, restored.References.Single().DocumentUri);
    }

    [Fact]
    public void FromEntry_PutsTheDocumentsOwnGroupMemberships_UnderTheUriItIsFoundAtNow()
    {
        // A membership names its member by where the member is defined, and a campaign's set is looked
        // up by that place. Left under the spelling the snapshot was written under, it matches no
        // definition: every campaign of a project opened under another spelling of its path lost its set.
        const string written = "file:///D:/mods/foc/Data/XML/Campaigns.xml";
        const string now = "file:///d:/mods/foc/Data/Xml/Campaigns.xml";
        var own = new DocumentGroupMembership(
            new GroupMembership("Sandbox_Set", "Campaign", new FileOrigin(written, 12, 16)), 14, 14, 11);
        var elsewhere = new DocumentGroupMembership(
            new GroupMembership("Sandbox_Set", "Campaign",
                new FileOrigin("file:///D:/mods/foc/Data/XML/Other.xml", 3, 16)), 20, 14, 11);
        var doc = new DocumentIndex(written, 3, [], [], [], [own, elsewhere], 0, "FoC");

        var restored = ProjectIndexSerializer.FromEntry(
            ProjectIndexSerializer.ToEntry("data/xml/campaigns.xml", "h", doc), now);

        Assert.Equal(2, restored.GroupMemberships.Length);
        Assert.Equal(new FileOrigin(now, 12, 16), restored.GroupMemberships[0].Membership.MemberOrigin);
        Assert.Equal("Sandbox_Set", restored.GroupMemberships[0].Membership.GroupKey);
        Assert.Equal(14, restored.GroupMemberships[0].TagLine);
        Assert.Equal(elsewhere, restored.GroupMemberships[1]);
    }

    [Fact]
    public void Deserialize_WrongSchemaVersion_ReturnsNull()
    {
        var snapshot = new ProjectIndexSnapshot
        {
            SchemaVersion = ProjectIndexSnapshot.CurrentSchemaVersion + 99,
            OverallHash = "abc",
            DependencyHashes = [],
            Files = []
        };
        var bytes = ProjectIndexSerializer.Serialize(snapshot);

        var result = ProjectIndexSerializer.Deserialize(bytes);

        Assert.Null(result);
    }

    [Fact]
    public void Deserialize_CorruptData_ReturnsNull()
    {
        var result = ProjectIndexSerializer.Deserialize([0x00, 0x01, 0x02, 0x03]);

        Assert.Null(result);
    }

    [Fact]
    public void Deserialize_EmptyArray_ReturnsNull()
    {
        var result = ProjectIndexSerializer.Deserialize([]);

        Assert.Null(result);
    }
}
