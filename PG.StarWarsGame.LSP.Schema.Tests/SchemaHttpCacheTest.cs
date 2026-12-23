// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using System.Text;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Schema.Cache;
using PG.StarWarsGame.LSP.Schema.Yaml;

namespace PG.StarWarsGame.LSP.Schema.Tests;

public sealed class SchemaHttpCacheTest
{
    private const string TagYaml = "tags:\n  - tag: Mass\n    type: Float\n";
    private const string EnumYaml = "name: TestModule\nvalues:\n  - name: TEST_VALUE\n";

    private const string MetaYaml =
        "metafiles:\n  - path: data/xml/test.xml\n    metaFileType: fileRegistry\n    duplicateNames: firstWins\n    types:\n      - GameObjectType\n";

    private const string Release = "v1.0.0";

    private static readonly string Root = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
        ".aetswg", "schema");

    private static string AddressOf(string tag)
    {
        return $"https://schema.test/refs/tags/{tag}/eaw/";
    }

    private static SchemaCacheStore BuildStore(MockFileSystem fs, ICrossProcessLock? processLock = null)
    {
        return new SchemaCacheStore(new FileHelper(fs), processLock ?? new NullCrossProcessLock(),
            NullLogger<SchemaCacheStore>.Instance);
    }

    /// <summary>The cache of the release <see cref="Release" />.</summary>
    private static SchemaHttpCache BuildCache(MockFileSystem fs, ICrossProcessLock? processLock = null)
    {
        return BuildStore(fs, processLock).For(Release, AddressOf(Release));
    }

    private static (string relativePath, byte[] content)[] Files(params (string relativePath, string text)[] files)
    {
        return [.. files.Select(file => (file.relativePath, Encoding.UTF8.GetBytes(file.text)))];
    }

    /// <summary>What a manifest's hash is for files of these texts, in this order.</summary>
    private static string HashOf(params string[] texts)
    {
        return SchemaContent.Hash(texts.Select(Encoding.UTF8.GetBytes));
    }

    // ── cross-process safety ─────────────────────────────────────────────────
    //
    // A source's folder is shared by every server process on the machine that reads it, and with one
    // server per open project several of them start at the same moment. A plain WriteAllText let a
    // second process read a half-written mirror. Every write goes through the atomic helper, and the
    // whole Update runs under the cross-process lock.

    [Fact]
    public void Update_HoldsTheCrossProcessLockForTheWholeWrite()
    {
        var fs = new MockFileSystem();
        var recording = new RecordingLock(fs, BuildCache(fs).PathOf("_release"));
        var cache = BuildCache(fs, recording);

        cache.Update("{}", Files(("tags/Unit.yaml", TagYaml)));

        Assert.Single(recording.Acquired);
        Assert.True(recording.FileWrittenWhileHeld, "the tag was written outside the lock");
    }

    [Fact]
    public void Update_LeavesNoTemporaryFiles()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);

        cache.Update("{}", Files(("tags/Unit.yaml", TagYaml), ("meta/m.yaml", MetaYaml)));

        var leftovers = fs.AllFiles.Where(f => f.EndsWith(".tmp", StringComparison.Ordinal)).ToArray();
        Assert.Empty(leftovers);
    }

    [Fact]
    public void RecordRelease_HoldsTheCrossProcessLock()
    {
        var fs = new MockFileSystem();
        var recording = new RecordingLock(fs, BuildCache(fs).PathOf("_index.json"));
        var cache = BuildCache(fs, recording);

        cache.RecordRelease("{}");

        Assert.Single(recording.Acquired);
        Assert.True(recording.FileWrittenWhileHeld, "the manifest was written outside the lock");
    }

    [Fact]
    public void UpdateText_HoldsTheCrossProcessLock()
    {
        var fs = new MockFileSystem();
        var recording = new RecordingLock(fs, BuildCache(fs).PathOf("lua/api.d.lua"));
        var cache = BuildCache(fs, recording);

        cache.UpdateText("lua/api.d.lua", "---@meta\n");

        Assert.Single(recording.Acquired);
        Assert.True(recording.FileWrittenWhileHeld, "the file was written outside the lock");
    }

    // ── TryLoad ──────────────────────────────────────────────────────────────

    [Fact]
    public void TryLoad_ReturnsFalse_WithNoHashToCheckTheFilesAgainst()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);
        fs.AddFile(cache.PathOf("tags/Unit.yaml"), new MockFileData(TagYaml));

        var result = cache.TryLoad(new SchemaManifest { Tags = ["tags/Unit.yaml"] }, NullLogger.Instance, out _);

        Assert.False(result);
    }

    [Fact]
    public void TryLoad_ReturnsFalse_WhenTheFilesDoNotHashToTheManifests()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);
        var manifest = new SchemaManifest { Tags = ["tags/Unit.yaml"], BaselineHash = HashOf(EnumYaml) };
        cache.Update("{}", Files(("tags/Unit.yaml", TagYaml)));

        var result = cache.TryLoad(manifest, NullLogger.Instance, out _);

        Assert.False(result);
    }

    [Fact]
    public void TryLoad_ReturnsFalse_WhenAnyFileMissing()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);
        var manifest = new SchemaManifest
        {
            Tags = ["tags/Unit.yaml"],
            Enums = ["enums/TestModule.yaml"],
            BaselineHash = HashOf(TagYaml, EnumYaml)
        };
        fs.AddFile(cache.PathOf("_index.sha256"), new MockFileData(manifest.BaselineHash));
        fs.AddFile(cache.PathOf("tags/Unit.yaml"), new MockFileData(TagYaml));
        // enums/TestModule.yaml intentionally absent

        var result = cache.TryLoad(manifest, NullLogger.Instance, out _);

        Assert.False(result);
    }

    // The manifest's hash alone decides: the files are hashed as they lie on disk, in manifest order,
    // and no stored copy of the hash is asked.
    [Fact]
    public void TryLoad_ReturnsTrue_WhenTheFilesHashToTheManifests_IncludingEnumsAndMeta()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);
        var manifest = new SchemaManifest
        {
            Tags = ["tags/Unit.yaml"],
            Enums = ["enums/TestModule.yaml"],
            Meta = ["meta/test.yaml"],
            BaselineHash = HashOf(TagYaml, EnumYaml, MetaYaml)
        };
        fs.AddFile(cache.PathOf("tags/Unit.yaml"), new MockFileData(TagYaml));
        fs.AddFile(cache.PathOf("enums/TestModule.yaml"), new MockFileData(EnumYaml));
        fs.AddFile(cache.PathOf("meta/test.yaml"), new MockFileData(MetaYaml));

        var result = cache.TryLoad(manifest, NullLogger.Instance, out var index);

        Assert.True(result);
        Assert.NotEmpty(index.AllEnums);
        Assert.NotEmpty(index.AllMetafiles);
    }

    // ── Update ───────────────────────────────────────────────────────────────

    [Fact]
    public void Update_KeepsTheHashOfWhatItWrote()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);

        cache.Update("{}", Files(("tags/Unit.yaml", TagYaml), ("meta/m.yaml", MetaYaml)));

        var stored = fs.File.ReadAllText(cache.PathOf("_index.sha256")).Trim();
        Assert.Equal(HashOf(TagYaml, MetaYaml), stored);
    }

    // ── Round-trip ───────────────────────────────────────────────────────────

    [Fact]
    public void RoundTrip_WithBaselineHash_LoadsEnumsAndMetaFromDisk()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);
        var manifest = new SchemaManifest
        {
            Tags = ["tags/Unit.yaml"],
            Enums = ["enums/TestModule.yaml"],
            Meta = ["meta/test.yaml"],
            BaselineHash = HashOf(TagYaml, EnumYaml, MetaYaml)
        };

        cache.Update("{}", Files(
            ("tags/Unit.yaml", TagYaml),
            ("enums/TestModule.yaml", EnumYaml),
            ("meta/test.yaml", MetaYaml)));

        var result = cache.TryLoad(manifest, NullLogger.Instance, out var index);

        Assert.True(result);
        Assert.NotEmpty(index.AllEnums);
        Assert.NotEmpty(index.AllMetafiles);
    }

    [Fact]
    public void RoundTrip_WithoutBaselineHash_IncludesEnumsAndMetaInChecksum()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);
        var manifest = new SchemaManifest
        {
            Tags = ["tags/Unit.yaml"],
            Enums = ["enums/TestModule.yaml"],
            Meta = ["meta/test.yaml"]
            // No BaselineHash
        };

        cache.Update("{}", Files(
            ("tags/Unit.yaml", TagYaml),
            ("enums/TestModule.yaml", EnumYaml),
            ("meta/test.yaml", MetaYaml)));

        var result = cache.TryLoad(manifest, NullLogger.Instance, out var index);

        Assert.True(result);
        Assert.NotEmpty(index.AllEnums);
        Assert.NotEmpty(index.AllMetafiles);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void RoundTrip_LoadsReferenceTypesFromDisk(bool withBaselineHash)
    {
        const string referencesYaml = """
                                      referenceTypes:
                                        - name: StoryFlag
                                          description:
                                            en: "A story flag."
                                      """;
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);
        var manifest = new SchemaManifest
        {
            Tags = ["tags/Unit.yaml"],
            References = ["references.yaml"],
            BaselineHash = withBaselineHash ? HashOf(TagYaml, referencesYaml) : null
        };

        cache.Update("{}", Files(("tags/Unit.yaml", TagYaml), ("references.yaml", referencesYaml)));

        Assert.True(cache.TryLoad(manifest, NullLogger.Instance, out var index));
        Assert.Equal("StoryFlag", Assert.Single(index.AllReferenceTypes).Name);
    }

    // ── TryLoadText / UpdateText ─────────────────────────────────────────────

    [Fact]
    public void TryLoadText_ReturnsFalse_WhenFileNotInCache()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);

        var result = cache.TryLoadText("lua/api.d.lua", out var content);

        Assert.False(result);
        Assert.Empty(content);
    }

    [Fact]
    public void UpdateText_ThenTryLoadText_ReturnsStoredContent()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);
        const string expected = "function Foo() end\n";

        cache.UpdateText("lua/api.d.lua", expected);
        var result = cache.TryLoadText("lua/api.d.lua", out var content);

        Assert.True(result);
        Assert.Equal(expected, content);
    }

    [Fact]
    public void UpdateText_CreatesSubdirectory_WhenRelativePathHasDirectory()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);

        cache.UpdateText("nested/subdir/file.txt", "content");

        Assert.True(fs.File.Exists(cache.PathOf("nested/subdir/file.txt")));
    }

    // ── release tag ──────────────────────────────────────────────────────────

    [Fact]
    public void CachedTag_IsNull_WhenNothingWasCached()
    {
        Assert.Null(BuildCache(new MockFileSystem()).CachedTag);
    }

    [Fact]
    public void Update_OfARelease_RecordsItsTag()
    {
        var cache = BuildCache(new MockFileSystem());

        cache.Update("{}", Files(("tags/Unit.yaml", TagYaml)));

        Assert.Equal(Release, cache.CachedTag);
    }

    // A schema loaded from an explicit URL is not a release. It has a folder of its own, so it never
    // holds a tag and never touches a release's.
    [Fact]
    public void ASourceThatIsNoRelease_HoldsNoTagAndLeavesTheReleasesAlone()
    {
        var fs = new MockFileSystem();
        var store = BuildStore(fs);
        var release = store.For(Release, AddressOf(Release));
        release.Update("{}", Files(("tags/Unit.yaml", TagYaml)));

        var explicitUrl = store.For(null, "https://example.test/schema/eaw/");
        explicitUrl.Update("{}", Files(("tags/Unit.yaml", TagYaml)));

        Assert.Null(explicitUrl.CachedTag);
        Assert.Equal(Release, release.CachedTag);
        Assert.Equal([Release], store.CachedTags(AddressOf));
    }

    [Fact]
    public void TryLoadIndexJson_ReturnsWhatUpdateWrote()
    {
        var cache = BuildCache(new MockFileSystem());
        cache.Update("{\"tags\":[]}", []);

        Assert.True(cache.TryLoadIndexJson(out var json));
        Assert.Equal("{\"tags\":[]}", json);
    }

    [Fact]
    public void TryLoadIndexJson_ReturnsFalse_WhenNothingWasCached()
    {
        Assert.False(BuildCache(new MockFileSystem()).TryLoadIndexJson(out _));
    }

    // ── what comes from outside ──────────────────────────────────────────────
    //
    // The manifest and the files come from the schema's source, which a setting can point anywhere.
    // A name that leads out of the folder is refused at every read and write, the files are hashed on
    // every load, and each source has a folder of its own.

    [Theory]
    [InlineData("../x.yaml")]
    [InlineData("tags/../../x.yaml")]
    [InlineData("/x.yaml")]
    public void Update_AFileOutsideTheFolder_IsRefusedAndNothingIsWrittenThere(string entry)
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);

        Assert.Throws<SchemaCachePathException>(() =>
            cache.Update("{}", Files(("tags/Unit.yaml", TagYaml), (entry, TagYaml))));

        Assert.Empty(fs.AllFiles);
    }

    // A drive and a backslash are a path only on Windows; elsewhere they are part of a file's name,
    // which stays in the folder. The manifest's own check refuses both on every system.
    [Theory]
    [InlineData("C:/x.yaml")]
    [InlineData("C:x.yaml")]
    [InlineData("..\\x.yaml")]
    [InlineData("\\\\server\\share\\x.yaml")]
    public void Update_AWindowsPathOutsideTheFolder_IsRefusedAndNothingIsWrittenThere(string entry)
    {
        Assert.SkipUnless(OperatingSystem.IsWindows(), "These are paths on Windows alone.");
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);

        Assert.Throws<SchemaCachePathException>(() =>
            cache.Update("{}", Files(("tags/Unit.yaml", TagYaml), (entry, TagYaml))));

        Assert.Empty(fs.AllFiles);
    }

    [Theory]
    [InlineData("../x.lua")]
    [InlineData("lua/../../x.lua")]
    [InlineData("/x.lua")]
    public void UpdateText_AFileOutsideTheFolder_IsRefusedAndNothingIsWrittenThere(string entry)
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);

        Assert.Throws<SchemaCachePathException>(() => cache.UpdateText(entry, "---@meta\n"));

        Assert.Empty(fs.AllFiles);
    }

    [Fact]
    public void TryLoadText_AFileOutsideTheFolder_IsNotRead()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);
        fs.AddFile(Path.Combine(Root, "secret.lua"), new MockFileData("secret"));

        Assert.False(cache.TryLoadText("../secret.lua", out var content));
        Assert.Empty(content);
    }

    // The manifest's own check refuses such an entry before it gets here; the cache does not rely on it.
    [Fact]
    public void TryLoad_AListedFileOutsideTheFolder_IsNotRead()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);
        fs.AddFile(Path.Combine(Root, "x.yaml"), new MockFileData(TagYaml));
        var manifest = new SchemaManifest { Tags = ["../x.yaml"], BaselineHash = HashOf(TagYaml) };

        Assert.False(cache.TryLoad(manifest, NullLogger.Instance, out var index));
        Assert.Empty(index.AllTags);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void TryLoad_AFileChangedAfterTheDownload_IsNotTrusted(bool withBaselineHash)
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);
        var manifest = new SchemaManifest
        {
            Tags = ["tags/Unit.yaml"],
            BaselineHash = withBaselineHash ? HashOf(TagYaml) : null
        };
        cache.Update("{}", Files(("tags/Unit.yaml", TagYaml)));
        Assert.True(cache.TryLoad(manifest, NullLogger.Instance, out _));

        fs.File.WriteAllText(cache.PathOf("tags/Unit.yaml"), "tags:\n  - tag: Speed\n    type: Float\n");

        Assert.False(cache.TryLoad(manifest, NullLogger.Instance, out _));
    }

    // Measured on schema 3.0.0: 150 of 188 files start with a byte order mark, and the manifest's hash
    // covers it. The files are kept with it and read without it.
    [Fact]
    public void TheFilesAreKeptAsDownloaded_AndReadWithoutTheirByteOrderMark()
    {
        var fs = new MockFileSystem();
        var cache = BuildCache(fs);
        byte[] downloaded = [.. Encoding.UTF8.Preamble, .. Encoding.UTF8.GetBytes(TagYaml)];
        var manifest = new SchemaManifest
        {
            Tags = ["tags/Unit.yaml"],
            BaselineHash = SchemaContent.Hash([downloaded])
        };

        cache.Update("{}", [("tags/Unit.yaml", downloaded)]);

        Assert.Equal(downloaded, fs.File.ReadAllBytes(cache.PathOf("tags/Unit.yaml")));
        Assert.True(cache.TryLoad(manifest, NullLogger.Instance, out var index));
        Assert.NotNull(index.GetTag("Mass"));
    }

    [Fact]
    public void TwoReleases_KeepTwoFolders()
    {
        const string speedYaml = "tags:\n  - tag: Speed\n    type: Float\n";
        var fs = new MockFileSystem();
        var store = BuildStore(fs);
        var older = store.For("v3.0.0", AddressOf("v3.0.0"));
        var newer = store.For("v3.1.0", AddressOf("v3.1.0"));

        older.Update("{}", Files(("tags/Unit.yaml", TagYaml)));
        newer.Update("{}", Files(("tags/Unit.yaml", speedYaml)));

        Assert.NotEqual(older.PathOf("tags/Unit.yaml"), newer.PathOf("tags/Unit.yaml"));
        Assert.Equal(TagYaml, fs.File.ReadAllText(older.PathOf("tags/Unit.yaml")));
        Assert.Equal(speedYaml, fs.File.ReadAllText(newer.PathOf("tags/Unit.yaml")));
        Assert.Equal(["v3.0.0", "v3.1.0"], store.CachedTags(AddressOf).Order());
    }

    // A fork can carry the tag of the repository it was forked from. Its files are another schema.
    [Fact]
    public void AForkWithTheSameTag_IsNotTheRepositorysRelease()
    {
        var fs = new MockFileSystem();
        var store = BuildStore(fs);
        var fork = store.For(Release, "https://fork.test/refs/tags/v1.0.0/eaw/");
        fork.Update("{}", Files(("tags/Unit.yaml", TagYaml)));

        Assert.Null(store.For(Release, AddressOf(Release)).CachedTag);
        Assert.Empty(store.CachedTags(AddressOf));
    }

    // A tag is from a listing of releases. Whatever it holds, its folder is one folder below the root.
    [Theory]
    [InlineData("../../x")]
    [InlineData("..")]
    [InlineData("C:/x")]
    [InlineData("v1.0.0/../../../x")]
    public void ATagThatIsAPath_StaysBelowTheRoot(string tag)
    {
        var fs = new MockFileSystem();
        var cache = BuildStore(fs).For(tag, AddressOf("v1.0.0"));

        cache.Update("{}", Files(("tags/Unit.yaml", TagYaml)));

        Assert.All(fs.AllFiles, file => Assert.StartsWith(Root + Path.DirectorySeparatorChar, file));
        Assert.Equal(Root, Path.GetDirectoryName(Path.GetDirectoryName(cache.PathOf("_index.json"))));
    }

    // An older server kept one schema directly in the root. It may still be installed.
    [Fact]
    public void AnOlderServersFiles_AreLeftAlone()
    {
        var fs = new MockFileSystem();
        fs.AddFile(Path.Combine(Root, "tags", "Unit.yaml"), new MockFileData("old"));
        fs.AddFile(Path.Combine(Root, "_release"), new MockFileData("v0.9.0"));
        var store = BuildStore(fs);

        store.For(Release, AddressOf(Release)).Update("{}", Files(("tags/Unit.yaml", TagYaml)));

        Assert.Equal("old", fs.File.ReadAllText(Path.Combine(Root, "tags", "Unit.yaml")));
        Assert.Equal("v0.9.0", fs.File.ReadAllText(Path.Combine(Root, "_release")));
        Assert.Equal([Release], store.CachedTags(AddressOf));
    }

    /// <summary>
    ///     Notes whether the watched file appeared or changed between Acquire and Dispose - the
    ///     only observable "was the write inside the lock" a unit test has.
    /// </summary>
    private sealed class RecordingLock(MockFileSystem fs, string watchedFile) : ICrossProcessLock
    {
        public readonly List<string> Acquired = [];
        public bool FileWrittenWhileHeld { get; private set; }

        public IDisposable Acquire(string name)
        {
            Acquired.Add(name);
            var existedBefore = fs.File.Exists(watchedFile);
            var contentBefore = existedBefore ? fs.File.ReadAllBytes(watchedFile) : [];
            return new Held(() =>
            {
                if (fs.File.Exists(watchedFile)
                    && (!existedBefore || !contentBefore.SequenceEqual(fs.File.ReadAllBytes(watchedFile))))
                    FileWrittenWhileHeld = true;
            });
        }

        private sealed class Held(Action onDispose) : IDisposable
        {
            public void Dispose()
            {
                onDispose();
            }
        }
    }
}
