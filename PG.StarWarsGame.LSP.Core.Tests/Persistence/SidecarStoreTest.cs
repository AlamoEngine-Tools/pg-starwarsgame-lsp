// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Persistence;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Core.Tests.Persistence;

public sealed class SidecarStoreTest
{
    private const string TypeName = "aetswg.TestDocument";
    private const string ItemType = "aetswg.TestItem";
    private const string SidecarPath = "C:/mod/.aetswg/test-document.json";

    private static SidecarStore<TestDocument> Store(
        MockFileSystem fs, string currentVersion, string? path = SidecarPath,
        params ITypeMigration[] migrations)
    {
        Assert.True(TypeVersion.TryParse(currentVersion, out var current));
        return StoreWith(fs, new MigrationInventory([new TypeRegistration(TypeName, current)], migrations), path);
    }

    private static SidecarStore<TestDocument> StoreWith(
        MockFileSystem fs, MigrationInventory inventory, string? path = SidecarPath,
        ICrossProcessLock? crossProcessLock = null)
    {
        return new SidecarStore<TestDocument>(
            "test-document.json", TypeName, inventory, new FixedLocator(path),
            new FileHelper(fs), NullLogger.Instance, () => new TestDocument(), ResxMessageCatalog.Server("en"),
            crossProcessLock);
    }

    private static MigrationInventory Plain()
    {
        return new MigrationInventory([new TypeRegistration(TypeName, TypeVersion.Of("aetswg", 1))], []);
    }

    /// <summary>The document at 1.0.0 holding a list of typed items at <paramref name="itemCurrent" />.</summary>
    private static MigrationInventory WithItems(string itemCurrent, params ITypeMigration[] migrations)
    {
        Assert.True(TypeVersion.TryParse(itemCurrent, out var current));
        return new MigrationInventory(
            [
                new TypeRegistration(TypeName, TypeVersion.Of("aetswg", 1), typeof(TestDocument)),
                new TypeRegistration(ItemType, current, typeof(TestItem))
            ],
            migrations);
    }

    private static MockFileSystem WithFile(string contents)
    {
        var fs = new MockFileSystem();
        fs.AddFile(SidecarPath, new MockFileData(contents));
        return fs;
    }

    // ── the envelope ─────────────────────────────────────────────────────────

    [Fact]
    public void Save_StampsTypeAndVersionOnTheDocumentItself()
    {
        var fs = new MockFileSystem();
        var store = Store(fs, "aetswg-1.0.0");

        Assert.True(store.TrySave(new TestDocument { Title = "one", Entries = ["a"] }, out _));

        var written = JsonNode.Parse(fs.File.ReadAllText(SidecarPath))!.AsObject();
        Assert.Equal(TypeName, (string?)written["_type"]);
        Assert.Equal("aetswg-1.0.0", (string?)written["_typeVersion"]);
        Assert.Equal("one", (string?)written["title"]);
    }

    [Fact]
    public void Load_RoundTripsWhatSaveWrote()
    {
        var fs = new MockFileSystem();
        var store = Store(fs, "aetswg-1.0.0");
        store.TrySave(new TestDocument { Title = "one", Entries = ["a", "b"] }, out _);

        var loaded = Store(fs, "aetswg-1.0.0").Load();

        Assert.Equal(SidecarStatus.Loaded, loaded.Status);
        Assert.Equal("one", loaded.Value.Title);
        Assert.Equal(["a", "b"], loaded.Value.Entries);
    }

    // ── migration ────────────────────────────────────────────────────────────

    // A file written before any of this existed has no envelope at all. It is version zero, which
    // is what the adopting step reads - the whole reason that step exists.
    [Fact]
    public void Load_DocumentWithNoEnvelope_IsMigratedFromZero()
    {
        var fs = WithFile("""{ "title": "legacy", "entries": ["a"] }""");
        var store = Store(fs, "aetswg-1.0.0", SidecarPath,
            new InlineMigration("aetswg-1.0.0", document =>
            {
                document["title"] = "migrated:" + (string?)document["title"];
                return document;
            }, adopts: true));

        var loaded = store.Load();

        Assert.Equal(SidecarStatus.Migrated, loaded.Status);
        Assert.Equal("migrated:legacy", loaded.Value.Title);
    }

    // The shape that forced this: a document whose root is an ARRAY cannot carry an envelope at
    // all, so the only way it ever gets one is a migration that sees it as it is. Both real
    // sidecars are bare collections today, which is the whole reason their v0 migration exists.
    [Fact]
    public void Load_DocumentWhoseRootIsAnArray_IsMigratedIntoAnObject()
    {
        var fs = WithFile("""["a", "b"]""");
        var store = Store(fs, "aetswg-1.0.0", SidecarPath,
            new InlineMigration("aetswg-1.0.0", document =>
                new JsonObject { ["title"] = "wrapped", ["entries"] = document.DeepClone() }, adopts: true));

        var loaded = store.Load();

        Assert.Equal(SidecarStatus.Migrated, loaded.Status);
        Assert.Equal("wrapped", loaded.Value.Title);
        Assert.Equal(["a", "b"], loaded.Value.Entries);
    }

    // ...and having been wrapped once, it is an ordinary versioned document from then on.
    [Fact]
    public void Load_ArrayRootedDocument_IsRewrittenWithItsEnvelope()
    {
        var fs = WithFile("""["a"]""");
        Store(fs, "aetswg-1.0.0", SidecarPath,
            new InlineMigration("aetswg-1.0.0", document =>
                new JsonObject { ["entries"] = document.DeepClone() }, adopts: true)).Load();

        var written = JsonNode.Parse(fs.File.ReadAllText(SidecarPath))!.AsObject();
        Assert.Equal(TypeName, (string?)written["_type"]);
        Assert.Equal("aetswg-1.0.0", (string?)written["_typeVersion"]);
        Assert.Equal(["a"], written["entries"]!.AsArray().Select(n => (string?)n));
    }

    // A document carrying no identity is NOT a document at version zero waiting to be migrated.
    // It is only read as one during the initial typing of that document - the window in which a
    // migration from zero exists, because that migration is what the unversioned file is for. Once
    // that handler is retired, a file with no identity is a file we cannot place, and adopting it
    // would mean guessing which shape it holds.
    [Fact]
    public void Load_NoEnvelopeAndNoMigrationFromZero_IsNotMigratedAtAll()
    {
        var fs = WithFile("""{ "title": "unidentified", "entries": [] }""");
        var store = Store(fs, "aetswg-2.0.0", SidecarPath,
            new InlineMigration("aetswg-2.0.0", document => document));

        var loaded = store.Load();

        Assert.Equal(SidecarStatus.Defaulted, loaded.Status);
        Assert.Equal(string.Empty, loaded.Value.Title);
        // And it says what is actually wrong: the file carries no identity. Calling it "version
        // 0.0.0 with no migration from there" would describe it as a document at a version, which
        // is the reading this rule rejects.
        Assert.NotNull(loaded.Message);
        Assert.DoesNotContain("0.0.0", loaded.Message, StringComparison.Ordinal);
        Assert.Contains("_typeVersion", loaded.Message, StringComparison.Ordinal);
    }

    // ...and the file it declined to read is left exactly as it was.
    [Fact]
    public void Load_NoEnvelopeAndNoMigrationFromZero_LeavesTheFileAlone()
    {
        const string original = """{ "title": "unidentified", "entries": [] }""";
        var fs = WithFile(original);
        Store(fs, "aetswg-2.0.0", SidecarPath,
            new InlineMigration("aetswg-2.0.0", document => document)).Load();

        Assert.Equal(original, fs.File.ReadAllText(SidecarPath));
    }

    [Fact]
    public void Load_ChainOfTwo_RunsThemInOrder()
    {
        var fs = WithFile("""{ "_type": "aetswg.TestDocument", "_typeVersion": "aetswg-1.0.0", "title": "start" }""");
        var store = Store(fs, "aetswg-3.0.0", SidecarPath,
            // Deliberately registered out of order: the chain follows the versions, not the list.
            new InlineMigration("aetswg-3.0.0", document =>
            {
                document["title"] = (string?)document["title"] + "-second";
                return document;
            }),
            new InlineMigration("aetswg-2.0.0", document =>
            {
                document["title"] = (string?)document["title"] + "-first";
                return document;
            }));

        var loaded = store.Load();

        Assert.Equal(SidecarStatus.Migrated, loaded.Status);
        Assert.Equal("start-first-second", loaded.Value.Title);
    }

    [Fact]
    public void Load_MigratedDocument_IsWrittenBackAtTheCurrentVersion()
    {
        var fs = WithFile("""{ "title": "legacy" }""");
        Store(fs, "aetswg-1.0.0", SidecarPath,
            new InlineMigration("aetswg-1.0.0", document => document, adopts: true)).Load();

        var written = JsonNode.Parse(fs.File.ReadAllText(SidecarPath))!.AsObject();
        Assert.Equal("aetswg-1.0.0", (string?)written["_typeVersion"]);
    }

    [Fact]
    public void Load_MigrationWithANotice_SurfacesItToTheCaller()
    {
        var fs = WithFile("""{ "title": "legacy" }""");
        var store = Store(fs, "aetswg-1.0.0", SidecarPath,
            new InlineMigration("aetswg-1.0.0", document => document,
                new CatalogueText("StoryLayout_DroppedPositions", 3), true));

        var loaded = store.Load();

        Assert.Equal(ResxMessageCatalog.Server("en").Format("StoryLayout_DroppedPositions", 3),
            Assert.Single(loaded.UserNotices));
    }

    // A version with no step of its own is not a gap: the shape did not move there, so the document
    // waits for its type's next step, as every nested object does.
    [Fact]
    public void Load_VersionWithNoStepOfItsOwn_WaitsForItsTypesNextStep()
    {
        var fs = WithFile("""{ "_type": "aetswg.TestDocument", "_typeVersion": "aetswg-1.1.0", "title": "start" }""");
        var store = Store(fs, "aetswg-3.0.0", SidecarPath,
            new InlineMigration("aetswg-1.0.0", document =>
            {
                document["title"] = "wrong";
                return document;
            }),
            new InlineMigration("aetswg-3.0.0", document =>
            {
                document["title"] = (string?)document["title"] + "-moved";
                return document;
            }));

        var loaded = store.Load();

        Assert.Equal(SidecarStatus.Migrated, loaded.Status);
        Assert.Equal("start-moved", loaded.Value.Title);
    }

    // ── nested typed objects ─────────────────────────────────────────────────

    // An inner migration needs no outer one: the document is current, its items are not.
    [Fact]
    public void Load_CurrentDocumentWithOlderItems_MigratesTheItemsAndWritesBack()
    {
        var fs = WithFile("""
                          { "_type": "aetswg.TestDocument", "_typeVersion": "aetswg-1.0.0", "title": "t",
                            "items": [ { "_type": "aetswg.TestItem", "_typeVersion": "aetswg-1.0.0", "text": "a" } ] }
                          """);
        var store = StoreWith(fs, WithItems("aetswg-2.0.0",
            new InlineMigration("aetswg-2.0.0", item =>
            {
                item["text"] = (string?)item["text"] + "-moved";
                return item;
            }, typeName: ItemType)));

        var loaded = store.Load();

        Assert.Equal(SidecarStatus.Migrated, loaded.Status);
        Assert.Equal("a-moved", Assert.Single(loaded.Value.Items).Text);
        var written = JsonNode.Parse(fs.File.ReadAllText(SidecarPath))!.AsObject();
        var item = written["items"]![0]!.AsObject();
        Assert.Equal("a-moved", (string?)item["text"]);
        // Written back with its identity, so the next read places it again.
        Assert.Equal(ItemType, (string?)item["_type"]);
        Assert.Equal("aetswg-2.0.0", (string?)item["_typeVersion"]);
    }

    // FR-6: every typed object is written with its type and the version this build writes, first,
    // so a person opening the file reads what an object is before what it holds.
    [Fact]
    public void Save_StampsEveryTypedNestedObjectFirst()
    {
        var fs = new MockFileSystem();
        var store = StoreWith(fs, WithItems("aetswg-2.0.0"));

        Assert.True(store.TrySave(new TestDocument { Title = "t", Items = [new TestItem { Text = "a" }] }, out _));

        var written = JsonNode.Parse(fs.File.ReadAllText(SidecarPath))!.AsObject();
        Assert.Equal(["_type", "_typeVersion", "title", "entries", "items"], written.Select(p => p.Key));
        var item = written["items"]![0]!.AsObject();
        Assert.Equal(["_type", "_typeVersion", "text"], item.Select(p => p.Key));
        Assert.Equal(ItemType, (string?)item["_type"]);
        Assert.Equal("aetswg-2.0.0", (string?)item["_typeVersion"]);
    }

    // ...and what it wrote reads back as current: the stamp is no newer and no older than the build.
    [Fact]
    public void Load_WhatSaveStamped_IsALoadNotAMigration()
    {
        var fs = new MockFileSystem();
        StoreWith(fs, WithItems("aetswg-2.0.0"))
            .TrySave(new TestDocument { Title = "t", Items = [new TestItem { Text = "a" }] }, out _);

        var loaded = StoreWith(fs, WithItems("aetswg-2.0.0")).Load();

        Assert.Equal(SidecarStatus.Loaded, loaded.Status);
        Assert.Equal("a", Assert.Single(loaded.Value.Items).Text);
    }

    // C-2: one item from a newer build refuses the whole document, and nothing writes over it.
    [Fact]
    public void Load_ItemNewerThanThisBuild_RefusesTheDocumentAndBlocksWrites()
    {
        const string original = """
                                { "_type": "aetswg.TestDocument", "_typeVersion": "aetswg-1.0.0", "title": "t",
                                  "items": [ { "_type": "aetswg.TestItem", "_typeVersion": "aetswg-9.0.0", "text": "a" } ] }
                                """;
        var fs = WithFile(original);
        var store = StoreWith(fs, WithItems("aetswg-2.0.0"));

        var loaded = store.Load();
        var saved = store.TrySave(new TestDocument { Title = "defaults" }, out _);

        Assert.Equal(SidecarStatus.RefusedNewer, loaded.Status);
        Assert.Contains("9.0.0", loaded.Message);
        Assert.False(saved);
        Assert.Equal(original, fs.File.ReadAllText(SidecarPath));
    }

    // ── refuse newer ─────────────────────────────────────────────────────────

    // Upgrading is enforced: an older extension meeting a newer document declines it rather than
    // reading it as best it can.
    [Fact]
    public void Load_VersionAboveOurs_IsRefusedWithAMessage()
    {
        var fs = WithFile("""{ "_type": "aetswg.TestDocument", "_typeVersion": "aetswg-2.0.0", "title": "future" }""");

        var loaded = Store(fs, "aetswg-1.0.0").Load();

        Assert.Equal(SidecarStatus.RefusedNewer, loaded.Status);
        Assert.NotNull(loaded.Message);
        Assert.Contains("2.0.0", loaded.Message);
    }

    // Refuse-newer is only half a rule. Without the other half: read fails, caller falls back to
    // defaults, caller saves - and the newer document is gone.
    [Fact]
    public void Save_AfterRefusingANewerDocument_IsBlockedAndLeavesTheFileIntact()
    {
        const string original =
            """{ "_type": "aetswg.TestDocument", "_typeVersion": "aetswg-2.0.0", "title": "future" }""";
        var fs = WithFile(original);
        var store = Store(fs, "aetswg-1.0.0");
        store.Load();

        var saved = store.TrySave(new TestDocument { Title = "defaults" }, out var error);

        Assert.False(saved);
        Assert.NotNull(error);
        Assert.Equal(original, fs.File.ReadAllText(SidecarPath));
    }

    // A patch bump refuses exactly like a major one - enforced upgrading is not tiered.
    [Fact]
    public void Load_PatchAboveOurs_IsRefusedToo()
    {
        var fs = WithFile("""{ "_type": "aetswg.TestDocument", "_typeVersion": "aetswg-1.0.1", "title": "future" }""");

        Assert.Equal(SidecarStatus.RefusedNewer, Store(fs, "aetswg-1.0.0").Load().Status);
    }

    // ── damage and absence ───────────────────────────────────────────────────

    [Fact]
    public void Load_CorruptFile_GivesDefaultsAndSaysSo()
    {
        var fs = WithFile("{ not json at all");

        var loaded = Store(fs, "aetswg-1.0.0").Load();

        Assert.Equal(SidecarStatus.Defaulted, loaded.Status);
        Assert.Equal(string.Empty, loaded.Value.Title);
        Assert.NotNull(loaded.Message);
    }

    // A file holding some OTHER document is not this document at an odd version; reading it as one
    // would silently adopt whatever fields happen to match.
    [Fact]
    public void Load_DifferentTypeName_IsTreatedAsDamage()
    {
        var fs = WithFile("""{ "_type": "aetswg.SomethingElse", "_typeVersion": "aetswg-1.0.0", "title": "x" }""");

        var loaded = Store(fs, "aetswg-1.0.0").Load();

        Assert.Equal(SidecarStatus.Defaulted, loaded.Status);
        Assert.Equal(string.Empty, loaded.Value.Title);
    }

    // The version's namespace names who owns the document's shape. A file carrying someone else's
    // namespace cannot be ordered against ours, so it is damage rather than an older or newer us.
    [Fact]
    public void Load_ForeignNamespace_IsTreatedAsDamage()
    {
        var fs = WithFile("""{ "_type": "aetswg.TestDocument", "_typeVersion": "scout-1.0.0", "title": "x" }""");

        var loaded = Store(fs, "aetswg-1.0.0").Load();

        Assert.Equal(SidecarStatus.Defaulted, loaded.Status);
        Assert.NotNull(loaded.Message);
    }

    [Fact]
    public void Load_UnreadableVersion_IsTreatedAsDamage()
    {
        var fs = WithFile("""{ "_type": "aetswg.TestDocument", "_typeVersion": "banana", "title": "x" }""");

        Assert.Equal(SidecarStatus.Defaulted, Store(fs, "aetswg-1.0.0").Load().Status);
    }

    [Fact]
    public void Load_NoFileYet_GivesDefaultsWithoutComplaining()
    {
        var loaded = Store(new MockFileSystem(), "aetswg-1.0.0").Load();

        Assert.Equal(SidecarStatus.Defaulted, loaded.Status);
        Assert.Null(loaded.Message);
    }

    // ── several writers ──────────────────────────────────────────────────────

    // Several servers write one user document. An update applied to what this process read at
    // startup would drop whatever another one wrote since; it is applied to the file as it is now.
    [Fact]
    public void Update_AppliesToTheFileAsItIsNowNotToWhatWasRead()
    {
        var fs = new MockFileSystem();
        var mine = StoreWith(fs, Plain());
        var theirs = StoreWith(fs, Plain());
        mine.Load();
        theirs.Update(d => d with { Entries = [.. d.Entries, "theirs"] }, out _);

        Assert.True(mine.Update(d => d with { Entries = [.. d.Entries, "mine"] }, out _));

        var written = JsonNode.Parse(fs.File.ReadAllText(SidecarPath))!.AsObject();
        Assert.Equal(["theirs", "mine"], written["entries"]!.AsArray().Select(n => (string?)n));
    }

    // The re-read and the write happen under one cross-process lock, named for the file.
    [Fact]
    public void Update_HoldsTheCrossProcessLockForTheFileAcrossReadAndWrite()
    {
        var fs = new MockFileSystem();
        var held = new RecordingLock(fs);
        var store = StoreWith(fs, Plain(), crossProcessLock: held);

        store.Update(d => d with { Title = "t" }, out _);

        var (name, existedWhenTaken, existedWhenReleased) = Assert.Single(held.Holds);
        Assert.Equal(SidecarPath, name);
        Assert.False(existedWhenTaken);
        Assert.True(existedWhenReleased);
    }

    // Refuse-newer holds for an update as for a save: nothing writes over a file this build cannot read.
    [Fact]
    public void Update_OnANewerFile_IsRefusedAndLeavesTheFileAlone()
    {
        const string original = """{ "_type": "aetswg.TestDocument", "_typeVersion": "aetswg-9.0.0" }""";
        var fs = WithFile(original);
        var store = StoreWith(fs, Plain());

        Assert.False(store.Update(d => d with { Title = "t" }, out var error));

        Assert.NotNull(error);
        Assert.Equal(original, fs.File.ReadAllText(SidecarPath));
    }

    [Fact]
    public void Reload_SeesWhatAnotherWriterSaved()
    {
        var fs = new MockFileSystem();
        var mine = StoreWith(fs, Plain());
        mine.Load();
        StoreWith(fs, Plain()).TrySave(new TestDocument { Title = "theirs" }, out _);

        Assert.Equal("theirs", mine.Reload().Value.Title);
    }

    // Another process replaces the file under the lock; a read outside it can meet the file held
    // open by a reader, or missing for an instant. So a reload reads under the same lock.
    [Fact]
    public void Reload_ReadsUnderTheCrossProcessLock()
    {
        var fs = WithFile("""{ "_type": "aetswg.TestDocument", "_typeVersion": "aetswg-1.0.0", "title": "t" }""");
        var held = new RecordingLock(fs);

        StoreWith(fs, Plain(), crossProcessLock: held).Reload();

        Assert.Equal(SidecarPath, Assert.Single(held.Holds).Name);
    }

    // ── no project ───────────────────────────────────────────────────────────

    // Without a .pgproj there is nowhere to put the file, so the store keeps the value for the
    // session rather than failing - the behaviour all three existing sidecars already have.
    [Fact]
    public void NoProject_KeepsTheValueInMemoryAndWritesNothing()
    {
        var fs = new MockFileSystem();
        var store = Store(fs, "aetswg-1.0.0", null);

        Assert.True(store.TrySave(new TestDocument { Title = "session only" }, out _));

        Assert.Empty(fs.AllFiles);
        Assert.Equal("session only", store.Load().Value.Title);
    }

    /// <summary>The document under test - a payload property plus a list, like the real sidecars.</summary>
    private sealed record TestDocument
    {
        public string Title { get; init; } = string.Empty;
        public List<string> Entries { get; init; } = [];
        public List<TestItem> Items { get; init; } = [];
    }

    /// <summary>A nested object, typed in the file.</summary>
    private sealed record TestItem
    {
        public string Text { get; init; } = string.Empty;
    }

    /// <summary>Locates the sidecar, or reports that there is no project to hold one.</summary>
    private sealed class FixedLocator(string? path) : ISidecarLocator
    {
        public string? TryLocate(string fileName)
        {
            return path;
        }
    }

    /// <summary>Records each hold: the name, and whether the file existed when taken and when released.</summary>
    private sealed class RecordingLock(MockFileSystem fs) : ICrossProcessLock
    {
        public List<(string Name, bool ExistedWhenTaken, bool ExistedWhenReleased)> Holds { get; } = [];

        public IDisposable Acquire(string name)
        {
            var existed = fs.File.Exists(name);
            return new Release(() => Holds.Add((name, existed, fs.File.Exists(name))));
        }

        private sealed class Release(Action onRelease) : IDisposable
        {
            public void Dispose()
            {
                onRelease();
            }
        }
    }

    /// <summary>A step declared inline, so each test states the history it is exercising.</summary>
    private sealed class InlineMigration(
        string to,
        Func<JsonNode, JsonNode> migrate,
        CatalogueText? userNotice = null,
        bool adopts = false,
        string typeName = TypeName)
        : ITypeMigration
    {
        // ReSharper disable once MemberHidesStaticFromOuterClass - the interface member defaults to the outer constant it is named after
        public string TypeName { get; } = typeName;
        public TypeVersion To { get; } = Parse(to);
        public bool AdoptsUnversioned { get; } = adopts;
        public CatalogueText? UserNotice { get; } = userNotice;

        public JsonNode Migrate(JsonNode document)
        {
            return migrate(document);
        }

        private static TypeVersion Parse(string raw)
        {
            Assert.True(TypeVersion.TryParse(raw, out var version));
            return version;
        }
    }
}