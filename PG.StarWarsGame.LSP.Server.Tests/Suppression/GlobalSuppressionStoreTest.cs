// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Diagnostics.Suppression;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Project;
using PG.StarWarsGame.LSP.Server.Suppression;
using PG.StarWarsGame.LSP.Testing;

namespace PG.StarWarsGame.LSP.Server.Tests.Suppression;

public sealed class GlobalSuppressionStoreTest
{
    private static readonly string PgprojPath = Path.Combine(Rooted("ws"), "mod.pgproj");
    private static readonly string SidecarPath = Path.Combine(Rooted("ws"), ".aetswg", "suppressions.json");

    // A comment inside a value is common practice in mods; its diagnostic is off until a project
    // removes this entry. It lives in the file itself so the project can see and change it.
    private static readonly SuppressionMatcher CommentInsideValue =
        SuppressionMatcher.ForId(DiagnosticIds.XmlCommentInsideValue);

    private static string Rooted(string sub)
    {
        return Path.Combine(Path.GetPathRoot(Path.GetFullPath("."))!, sub);
    }

    private static (GlobalSuppressionStore Store, MockFileSystem Fs) Build(
        bool withProject = true, string? existingJson = null)
    {
        return BuildWith(new RecordingUserNotifier(), withProject, existingJson);
    }

    private static (GlobalSuppressionStore Store, MockFileSystem Fs) BuildWith(
        RecordingUserNotifier notifier, bool withProject = true, string? existingJson = null)
    {
        var files = new Dictionary<string, MockFileData> { [PgprojPath] = new("{}") };
        if (existingJson is not null) files[SidecarPath] = new MockFileData(existingJson);

        var layers = withProject
            ? new[] { new ProjectLayer(1, "Mod", [], [], [], [], null, PgprojPath.Replace('\\', '/')) }
            : [];
        var fs = new MockFileSystem(files);
        var store = new GlobalSuppressionStore(
            new StubReloadService(WorkspaceConfiguration.Empty with { Layers = layers }),
            new FileHelper(fs), NullLogger<GlobalSuppressionStore>.Instance, notifier, ResxMessageCatalog.Server("en"));
        return (store, fs);
    }

    [Fact]
    public void NoSidecar_SuppressesOnlyTheDefaultOffDiagnostics()
    {
        var (store, _) = Build();

        Assert.Equal([CommentInsideValue], store.GetAll());
    }

    public static TheoryData<string> Setups => new(ProjectSetup.Names);

    // Every shape (#280): the suppressions are the project's own, kept beside the root project's
    // file - never in a dependency it builds on.
    [Theory]
    [MemberData(nameof(Setups))]
    public void Add_InEveryShape_WritesBesideTheRootProject_NotADependency(string name)
    {
        var setup = ProjectSetup.Named(name);
        var fs = setup.Disk();
        var store = new GlobalSuppressionStore(new StubReloadService(setup.Configuration()), new FileHelper(fs),
            NullLogger<GlobalSuppressionStore>.Instance, new RecordingUserNotifier(), ResxMessageCatalog.Server("en"));

        store.Add(SuppressionMatcher.ForId(DiagnosticIds.DefinitionNotUsed), "intentional in this mod");

        foreach (var layer in setup.Layers)
            Assert.Equal(layer.Rank == setup.LeafRank,
                fs.File.Exists(Path.Combine(setup.FolderOf(layer.Rank), ".aetswg", "suppressions.json")));
    }

    [Fact]
    public void Version1File_GainsTheDefaultEntryOnce_AndIsWrittenBack()
    {
        var (store, fs) = Build(existingJson:
            """{ "_type": "aetswg.Suppressions", "_typeVersion": "aetswg-1.0.0", "entries": [ { "id": "aetswg-010-0006" } ] }""");

        Assert.Equal([SuppressionMatcher.ForId(DiagnosticIds.DefinitionNotUsed), CommentInsideValue], store.GetAll());

        var written = JsonNode.Parse(fs.File.ReadAllText(SidecarPath))!.AsObject();
        Assert.Equal(SuppressionsDocument.Version.ToString(), (string?)written["_typeVersion"]);
        Assert.Equal(2, written["entries"]!.AsArray().Count);
    }

    [Fact]
    public void Version1File_AlreadyListingTheEntry_KeepsOneCopy()
    {
        var (store, _) = Build(existingJson:
            "{ \"_type\": \"aetswg.Suppressions\", \"_typeVersion\": \"aetswg-1.0.0\", \"entries\": [ { \"id\": \""
            + DiagnosticIds.XmlCommentInsideValue + "\" } ] }");

        Assert.Equal([CommentInsideValue], store.GetAll());
    }

    // The bare array is older than version 1, so it gains the default-off entry too: the migration
    // wrapping it jumped straight to version 2 and skipped the one that adds it, turning the
    // finding on for the project.
    [Fact]
    public void BareArrayFile_GainsTheDefaultEntryOnce()
    {
        var (store, fs) = Build(existingJson: """[ { "id": "aetswg-010-0006" } ]""");

        Assert.Equal([SuppressionMatcher.ForId(DiagnosticIds.DefinitionNotUsed), CommentInsideValue], store.GetAll());
        var written = JsonNode.Parse(fs.File.ReadAllText(SidecarPath))!.AsObject();
        Assert.Equal(SuppressionsDocument.Version.ToString(), (string?)written["_typeVersion"]);
    }

    [Fact]
    public void CurrentFileWithoutTheEntry_HasOptedIn_AndIsNotChanged()
    {
        var json = "{ \"_type\": \"aetswg.Suppressions\", \"_typeVersion\": \"" + SuppressionsDocument.Version
            + "\", \"entries\": [] }";
        var (store, fs) = Build(existingJson: json);

        Assert.Empty(store.GetAll());
        Assert.Equal(json, fs.File.ReadAllText(SidecarPath));
    }

    [Fact]
    public void Add_PersistsAndIsReadableByAFreshInstance()
    {
        var (store, fs) = Build();
        store.Add(SuppressionMatcher.ForId(DiagnosticIds.DefinitionNotUsed), "intentional in this mod");

        Assert.True(fs.File.Exists(SidecarPath));
        Assert.Contains("intentional in this mod", fs.File.ReadAllText(SidecarPath));

        var reread = new GlobalSuppressionStore(
            new StubReloadService(WorkspaceConfiguration.Empty with
            {
                Layers = [new ProjectLayer(1, "Mod", [], [], [], [], null, PgprojPath.Replace('\\', '/'))]
            }),
            new FileHelper(fs), NullLogger<GlobalSuppressionStore>.Instance, new RecordingUserNotifier(),
            ResxMessageCatalog.Server("en"));

        Assert.Equal(
            [CommentInsideValue, SuppressionMatcher.ForId(DiagnosticIds.DefinitionNotUsed)], reread.GetAll());
    }

    // The "suppress everywhere" quick fix can be invoked twice on the same diagnostic; the second
    // must not grow the file.
    [Fact]
    public void Add_IsIdempotent()
    {
        var (store, _) = Build();
        store.Add(SuppressionMatcher.ForGroup(DiagnosticGroup.Assets));
        store.Add(SuppressionMatcher.ForGroup(DiagnosticGroup.Assets));

        Assert.Equal([CommentInsideValue, SuppressionMatcher.ForGroup(DiagnosticGroup.Assets)], store.GetAll());
    }

    // Failing open - reporting everything - is the safe direction: a corrupt file must not silence
    // diagnostics wholesale, which would look exactly like "the mod is clean".
    [Fact]
    // The project's own choices cannot be read, so only the defaults apply.
    public void CorruptSidecar_SuppressesOnlyTheDefaults()
    {
        var (store, _) = Build(existingJson: "{ this is not json");

        Assert.Equal([CommentInsideValue], store.GetAll());
    }

    // One unreadable entry must not discard the entries around it.
    [Fact]
    public void UnreadableEntry_IsSkippedButOthersSurvive()
    {
        var (store, _) = Build(existingJson:
            """[{"id":"garbage"},{"id":"aetswg-010-0006"}]""");

        // A bare array migrates like any file older than version 2: it gains the default-off entry.
        Assert.Equal([SuppressionMatcher.ForId(DiagnosticIds.DefinitionNotUsed), CommentInsideValue], store.GetAll());
    }

    // The failure this prevents: suppressions.json is hand-editable and committed, so a typo in it
    // is as likely as one in a comment - and it was reported only to the server log, where the user
    // never sees it. Comments now report themselves; this closes the same hole here.
    [Fact]
    public void UnreadableEntry_IsReportedToTheUser()
    {
        var notifier = new RecordingUserNotifier();
        var (store, _) = BuildWith(notifier, existingJson:
            """[{"id":"garbage"},{"id":"aetswg-010-0006"}]""");

        store.GetAll();

        Assert.Contains("garbage", Assert.Single(notifier.Errors), StringComparison.Ordinal);
    }

    [Fact]
    public void CorruptSidecar_IsReportedToTheUser()
    {
        var notifier = new RecordingUserNotifier();
        var (store, _) = BuildWith(notifier, existingJson: "{ this is not json");

        store.GetAll();

        Assert.Single(notifier.Errors);
    }

    // GetAll runs on every publish. Reporting per call would balloon the user once per keystroke.
    [Fact]
    public void UnreadableEntry_IsReportedOnlyOnce()
    {
        var notifier = new RecordingUserNotifier();
        var (store, _) = BuildWith(notifier, existingJson: """[{"id":"garbage"}]""");

        store.GetAll();
        store.GetAll();
        store.GetAll();

        Assert.Single(notifier.Errors);
    }

    // A well-formed id is still a typo when no rule has it, and a retired one is a suppression that
    // stopped doing anything, as in a comment.
    [Fact]
    public void EntriesNamingNoLiveRule_AreReportedToTheUserWithTheirCause()
    {
        var notifier = new RecordingUserNotifier();
        var (store, _) = BuildWith(notifier, existingJson:
            """[{"id":"aetswg-004-9999"},{"id":"aetswg-099-*"},{"id":"aetswg-003-0074"},{"id":"aetswg-010-0006"}]""");

        store.GetAll();

        var error = Assert.Single(notifier.Errors);
        Assert.Contains("'aetswg-004-9999' (no such rule)", error, StringComparison.Ordinal);
        Assert.Contains("'aetswg-099-*' (no such group)", error, StringComparison.Ordinal);
        Assert.Contains("'aetswg-003-0074' (retired rule)", error, StringComparison.Ordinal);
        Assert.DoesNotContain("aetswg-010-0006", error, StringComparison.Ordinal);
    }

    [Fact]
    public void ValidEntries_ReportNothing()
    {
        var notifier = new RecordingUserNotifier();
        var (store, _) = BuildWith(notifier, existingJson: """[{"id":"aetswg-010-0006"}]""");

        store.GetAll();

        Assert.Empty(notifier.Errors);
    }

    // Without a .pgproj there is nowhere to anchor the file; the store degrades to in-memory
    // rather than guessing at a location or throwing.
    [Fact]
    public void NoProjectFile_DegradesToInMemory()
    {
        var (store, fs) = Build(false);

        store.Add(SuppressionMatcher.ForId(DiagnosticIds.StoryChain));

        Assert.Equal([CommentInsideValue, SuppressionMatcher.ForId(DiagnosticIds.StoryChain)], store.GetAll());
        Assert.False(fs.File.Exists(SidecarPath));
    }

    // ── the envelope ─────────────────────────────────────────────────────────

    // Every test above feeds the bare array this file has always been, so they are the migration's
    // regression suite. This one states the other half: once read, it is written back versioned,
    // and the next release finds a document that says what it is.
    [Fact]
    public void LegacyArrayFile_IsRewrittenWithItsEnvelope()
    {
        var (store, fs) = Build(existingJson: """[{"id":"aetswg-010-0006","reason":"known"}]""");

        store.GetAll();

        var written = JsonNode.Parse(fs.File.ReadAllText(SidecarPath))!.AsObject();
        Assert.Equal("aetswg.Suppressions", (string?)written["_type"]);
        Assert.Equal(SuppressionsDocument.Version.ToString(), (string?)written["_typeVersion"]);
        Assert.Equal("aetswg-010-0006", (string?)written["entries"]![0]!["id"]);
        Assert.Equal("known", (string?)written["entries"]![0]!["reason"]);
    }

    [Fact]
    public void VersionedFile_IsReadWithoutBeingMigrated()
    {
        var (store, _) = Build(existingJson:
            """
            {
              "_type": "aetswg.Suppressions",
              "_typeVersion": "aetswg-2.0.0",
              "entries": [ { "id": "aetswg-010-0006" } ]
            }
            """);

        Assert.Equal([SuppressionMatcher.ForId(DiagnosticIds.DefinitionNotUsed)], store.GetAll());
    }

    // Enforced upgrading, and the half of it that protects the file: an older build suppresses
    // nothing rather than guessing, and must not write its empty view over the newer document.
    [Fact]
    public void NewerFile_SuppressesOnlyTheDefaultsAndIsLeftIntact()
    {
        const string newer =
            """{ "_type": "aetswg.Suppressions", "_typeVersion": "aetswg-99.0.0", "entries": [] }""";
        var (store, fs) = Build(existingJson: newer);

        Assert.Equal([CommentInsideValue], store.GetAll());
        store.Add(SuppressionMatcher.ForId(DiagnosticIds.StoryChain));

        Assert.Equal(newer, fs.File.ReadAllText(SidecarPath));
    }

    [Fact]
    public void NewerFile_IsReportedToTheUser()
    {
        var notifier = new RecordingUserNotifier();
        var (store, _) = BuildWith(notifier, existingJson:
            """{ "_type": "aetswg.Suppressions", "_typeVersion": "aetswg-99.0.0", "entries": [] }""");

        store.GetAll();

        // The one thing that helps is an update. Which version the file is, is the log's.
        var told = Assert.Single(notifier.Errors);
        Assert.Contains("newer version", told, StringComparison.Ordinal);
        Assert.DoesNotContain("99.0.0", told, StringComparison.Ordinal);
    }

    // The case the rule exists for. A merge left a conflict marker in a suppressions file a team
    // shares, the file read as nothing, and the next "suppress in project" wrote the defaults and the
    // one new entry over everybody's. The file is kept, and the reader is told why nothing was saved.
    [Fact]
    public void AFileAMergeLeftAConflictIn_IsKept_WhenAnEntryIsAdded()
    {
        const string conflicted =
            "<<<<<<< HEAD\n{ \"_type\": \"aetswg.Suppressions\", \"entries\": [] }\n=======\n{}\n>>>>>>> main\n";
        var notifier = new RecordingUserNotifier();
        var (store, fs) = BuildWith(notifier, existingJson: conflicted);

        Assert.Equal([CommentInsideValue], store.GetAll());
        store.Add(SuppressionMatcher.ForId(DiagnosticIds.StoryChain));

        Assert.Equal(conflicted, fs.File.ReadAllText(SidecarPath));
        Assert.Equal(2, notifier.Errors.Count);
        Assert.All(notifier.Errors, told => Assert.Contains("kept as it is", told, StringComparison.Ordinal));
    }

    // The conflict is resolved while the server runs. The project's suppressions apply again, an entry
    // that names nothing is reported as at a start, and the next one is added to the file's own.
    [Fact]
    public void AFileThatIsRepaired_IsReadReportedAndAddedToAgain()
    {
        var notifier = new RecordingUserNotifier();
        var (store, fs) = BuildWith(notifier, existingJson: "<<<<<<< HEAD\n{}\n=======\n");
        Assert.Equal([CommentInsideValue], store.GetAll());
        Assert.Single(notifier.Errors);

        fs.File.WriteAllText(SidecarPath,
            """
            {
              "_type": "aetswg.Suppressions",
              "_typeVersion": "aetswg-2.0.0",
              "entries": [ { "id": "aetswg-010-0006" }, { "id": "no id at all" } ]
            }
            """);

        Assert.Equal([SuppressionMatcher.ForId(DiagnosticIds.DefinitionNotUsed)], store.GetAll());
        Assert.Equal(2, notifier.Errors.Count);
        Assert.Contains("no id at all", notifier.Errors[1], StringComparison.Ordinal);

        store.Add(SuppressionMatcher.ForId(DiagnosticIds.StoryChain));
        var written = fs.File.ReadAllText(SidecarPath);
        Assert.Contains("aetswg-010-0006", written, StringComparison.Ordinal);
        Assert.Contains(SuppressionMatcher.ForId(DiagnosticIds.StoryChain).ToString(), written,
            StringComparison.Ordinal);
        Assert.Equal(2, notifier.Errors.Count);
    }

    // ── the shape guard ──────────────────────────────────────────────────────

    // Fails when the document's shape changes and its version does not. Update BOTH the pin and
    // the version when this goes red - that is the point of it going red.
    [Fact]
    public void Document_StillHasThePinnedShape()
    {
        Assert.True(
            SuppressionsDocument.Shape.Matches(typeof(SuppressionsDocument.Payload),
                SuppressionsDocument.Version),
            $"'{SuppressionsDocument.TypeName}' changed shape. Bump its version, add a migration "
            + "from the old one, and re-pin the signature.");
    }

    private sealed class StubReloadService(WorkspaceConfiguration config) : IModProjectReloadService
    {
        public WorkspaceConfiguration LastWorkspaceConfig => config;
        public IReadOnlyList<string>? LastWorkspaceRoots => null;

        public Task LoadAsync(IEnumerable<string> workspaceRoots, CancellationToken ct)
        {
            return Task.CompletedTask;
        }

        public Task ReloadAsync(CancellationToken ct)
        {
            return Task.CompletedTask;
        }

        public Task ReloadLocalisationAsync(CancellationToken ct)
        {
            return Task.CompletedTask;
        }
    }
}