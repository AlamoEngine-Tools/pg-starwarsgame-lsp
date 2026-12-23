// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Core.Xml;
using PG.StarWarsGame.LSP.Xml.Tests.Fakes;
using PG.StarWarsGame.LSP.Xml.Validation;

namespace PG.StarWarsGame.LSP.Xml.Tests;

/// <summary>
///     The validation of every indexed document, as Re-validate Workspace and the startup setting run
///     it. Measured at 11 s on the base game and 83 s on a large mod, so it is long enough for the
///     index to change under it, and for one document's failure to matter to all the others.
/// </summary>
public sealed class XmlWorkspaceSweepTest
{
    private const string A = "file:///a.xml";
    private const string B = "file:///b.xml";
    private const string C = "file:///c.xml";

    private static GameIndex Holding(params string[] uris)
    {
        return GameIndex.Empty with
        {
            Documents = uris.ToImmutableDictionary(uri => uri, uri => new DocumentIndex(uri, 1, [], []))
        };
    }

    private sealed record Rig(
        XmlDiagnosticsPublisher Publisher,
        List<PublishDiagnosticsParams> Published,
        SweepProducer Producer,
        RecordingLogger<XmlDiagnosticsPublisher> Log,
        RecordingValidationProgress Progress)
    {
        public IEnumerable<string> PublishedUris => Published.Select(p => p.Uri.ToString()).Distinct().Order();
    }

    /// <summary>A publisher over three closed files and one producer the test steers.</summary>
    private static Rig Build(FakeGameIndexService? index = null, IGameWorkspaceHost? host = null)
    {
        var files = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            ["/a.xml"] = new("<Root/>"),
            ["/b.xml"] = new("<Root/>"),
            ["/c.xml"] = new("<Root/>")
        });
        var published = new List<PublishDiagnosticsParams>();
        var producer = new SweepProducer();
        var log = new RecordingLogger<XmlDiagnosticsPublisher>();
        var progress = new RecordingValidationProgress();
        var schema = new SchemaProviderBuilder().Build();
        var publisher = XmlPublisherFixture.Create(
            new RecordingDiagnosticsSink(published),
            index ?? new FakeGameIndexService(Holding(A, B, C)),
            host ?? new FakeGameWorkspaceHost(),
            schema,
            new XmlDiagnosticsHandlerRegistry([new FixForANote()]),
            log,
            new FakeFileTypeRegistry(),
            new FileHelper(files),
            [producer],
            progress: progress);
        return new Rig(publisher, published, producer, log, progress);
    }

    // One document's failure ended the validation for every document after it.
    [Fact]
    public async Task ADocumentThatFails_IsLoggedAndTheOthersArePublished()
    {
        var rig = Build();
        rig.Producer.ThrowOn = B;

        await rig.Publisher.RevalidateWorkspaceAsync(CancellationToken.None);

        Assert.Equal([A, B, C], rig.PublishedUris);
        Assert.Contains(rig.Log.Lines, line => line.Level == LogLevel.Error && line.Message.Contains("b.xml"));
    }

    // The validation took one snapshot of the index for its whole run. A document edited meanwhile and
    // published against the newer index was then overwritten with the result for the older one.
    [Fact]
    public async Task EachDocument_IsValidatedAgainstTheIndexAsItIsWhenItsTurnComes()
    {
        var later = Holding(A, B, C);
        var index = new FakeGameIndexService(Holding(A, B, C), later);
        var rig = Build(index);
        Assert.Equal(0, index.CurrentReads);

        await rig.Publisher.RevalidateWorkspaceAsync(CancellationToken.None);

        Assert.Equal(3, rig.Producer.Seen.Count);
        Assert.All(rig.Producer.Seen, seen => Assert.Same(later, seen.Index));
    }

    // The text was read before the publish lock was taken. An edit of the same document could be
    // published in between, and its problems were then replaced by those of the text before it.
    [Fact]
    public async Task ADocumentEditedWhileItsTextIsRead_KeepsTheProblemsOfTheEdit()
    {
        var index = new FakeGameIndexService(Holding(A, B, C));
        var host = new EditedWhileRead(B, "<Before/>", "<After/>", () => index.Raise(Holding(A, B, C)));
        var rig = Build(index, host);

        await rig.Publisher.RevalidateWorkspaceAsync(CancellationToken.None);
        await host.Editing;

        Assert.Equal("<After/>", rig.Producer.Seen.Last(seen => seen.Uri == B).Text);
    }

    [Fact]
    public async Task ADocumentEditedWhileItIsValidatedAlone_KeepsTheProblemsOfTheEdit()
    {
        var index = new FakeGameIndexService(Holding(A, B, C));
        var host = new EditedWhileRead(B, "<Before/>", "<After/>", () => index.Raise(Holding(A, B, C)));
        var rig = Build(index, host);

        await rig.Publisher.RevalidateDocumentAsync(B, CancellationToken.None);
        await host.Editing;

        Assert.Equal("<After/>", rig.Producer.Seen.Last(seen => seen.Uri == B).Text);
    }

    // The fixes of every file stayed for the session, an entry per file, most of them empty.
    [Fact]
    public async Task FixesAreKept_OnlyForADocumentThatHasOne()
    {
        var rig = Build();
        rig.Producer.NoteOn = B;

        await rig.Publisher.RevalidateWorkspaceAsync(CancellationToken.None);

        Assert.Equal(1, rig.Publisher.Snapshot().Entries);
        Assert.Equal("42", rig.Publisher.GetSuggestedFix(B, 0, 0));
    }

    [Fact]
    public async Task AFixThatIsGone_LeavesNoEntry()
    {
        var rig = Build();
        rig.Producer.NoteOn = B;
        await rig.Publisher.RevalidateWorkspaceAsync(CancellationToken.None);

        rig.Producer.NoteOn = null;
        await rig.Publisher.RevalidateWorkspaceAsync(CancellationToken.None);

        Assert.Equal(0, rig.Publisher.Snapshot().Entries);
    }

    // The command that starts a validation answers at once, so this is all that says it runs.
    [Fact]
    public async Task AValidation_ShowsItsProgressAndEndsIt()
    {
        var rig = Build();

        await rig.Publisher.RevalidateWorkspaceAsync(CancellationToken.None);

        Assert.Equal(["begin 3", "done 1", "done 2", "done 3", "end"], rig.Progress.Events);
    }

    [Fact]
    public async Task AValidationThatIsCancelled_EndsItsProgress()
    {
        var rig = Build();
        using var cancelled = new CancellationTokenSource();
        await cancelled.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            rig.Publisher.RevalidateWorkspaceAsync(cancelled.Token));

        Assert.Equal(rig.Progress.Events.Count(e => e.StartsWith("begin", StringComparison.Ordinal)),
            rig.Progress.Events.Count(e => e == "end"));
    }

    // The command and the startup setting can both start one. Two at once would clear each other's
    // results half way.
    [Fact]
    public async Task ASecondValidation_WaitsUntilTheFirstHasEnded()
    {
        var rig = Build();
        rig.Producer.HoldFirst = true;
        var first = Task.Run(() => rig.Publisher.RevalidateWorkspaceAsync(CancellationToken.None),
            TestContext.Current.CancellationToken);
        Assert.True(rig.Producer.Held.Wait(TimeSpan.FromSeconds(30), TestContext.Current.CancellationToken));

        var second = Task.Run(() => rig.Publisher.RevalidateWorkspaceAsync(CancellationToken.None),
            TestContext.Current.CancellationToken);
        // Long enough for a second validation that does not wait to have begun.
        await Task.Delay(300, TestContext.Current.CancellationToken);
        rig.Producer.Release.Set();
        await Task.WhenAll(first, second);

        var runs = rig.Progress.Events.Where(e => !e.StartsWith("done", StringComparison.Ordinal));
        Assert.Equal(["begin 3", "end", "begin 3", "end"], runs);
    }

    private sealed record Note(string DocumentUri) : XmlFact(DocumentUri, 0, 0, 1);

    /// <summary>A problem with a fix for every <see cref="Note" />.</summary>
    private sealed class FixForANote : XmlDiagnosticsHandler<Note>
    {
        public override DiagnosticId? DefaultId => FakeDiagnosticIds.Unlisted;

        protected override IEnumerable<XmlDiagnosticResult> Handle(Note fact, DiagnosticsContext ctx)
        {
            return [new XmlDiagnosticResult("a note", SuggestedFix: "42", Level: DiagnosticLevel.Warning)];
        }
    }

    /// <summary>Says what it was asked, and fails, notes or waits where the test tells it to.</summary>
    private sealed class SweepProducer : IXmlFactProducer
    {
        private readonly List<(string Uri, GameIndex Index, string Text)> _seen = [];
        private int _calls;

        /// <summary>The document a fact with a fix is produced for.</summary>
        public string? NoteOn { get; set; }

        /// <summary>The document the producer throws on.</summary>
        public string? ThrowOn { get; set; }

        /// <summary>Whether the first call waits for <see cref="Release" />.</summary>
        public bool HoldFirst { get; set; }

        public ManualResetEventSlim Held { get; } = new(false);
        public ManualResetEventSlim Release { get; } = new(false);

        public IReadOnlyList<(string Uri, GameIndex Index, string Text)> Seen
        {
            get
            {
                lock (_seen)
                {
                    return [.. _seen];
                }
            }
        }

        public string Name => "sweep";

        public bool AppliesTo(string documentUri)
        {
            return true;
        }

        public IReadOnlyList<XmlFact> Produce(string documentUri, ParsedXmlDocument document, GameIndex index)
        {
            lock (_seen)
            {
                _seen.Add((documentUri, index, document.Text));
            }

            if (HoldFirst && Interlocked.Increment(ref _calls) == 1)
            {
                Held.Set();
                Release.Wait(TimeSpan.FromSeconds(30));
            }

            if (documentUri == ThrowOn) throw new InvalidOperationException("The producer failed on this document.");
            return documentUri == NoteOn ? [new Note(documentUri)] : [];
        }
    }

    /// <summary>
    ///     One open document, edited on another thread while its text is read for the first time. The read
    ///     gives the edit half a second to be published and then returns the text from before it.
    /// </summary>
    private sealed class EditedWhileRead(string uri, string before, string after, Action raise) : IGameWorkspaceHost
    {
        private volatile TrackedDocument _document = new(uri, before, 1);
        private int _reads;

        /// <summary>Done when the edit has been published.</summary>
        public Task Editing { get; private set; } = Task.CompletedTask;

        public IEnumerable<TrackedDocument> All => [_document];

        public void AddOrUpdate(string changed, string text, int version, bool publishDiagnostics = true)
        {
            _document = new TrackedDocument(changed, text, version, publishDiagnostics);
        }

        public void Remove(string removed)
        {
        }

        public bool TryGet(string asked, out TrackedDocument doc)
        {
            doc = _document;
            if (!DocumentUris.Same(asked, uri)) return false;
            if (Interlocked.Increment(ref _reads) > 1) return true;

            Editing = Task.Run(() =>
            {
                AddOrUpdate(uri, after, 2);
                raise();
            });
            Editing.Wait(TimeSpan.FromMilliseconds(500));
            return true;
        }
    }
}
