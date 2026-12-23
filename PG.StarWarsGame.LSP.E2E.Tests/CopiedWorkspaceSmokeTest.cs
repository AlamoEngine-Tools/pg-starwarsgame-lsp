// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Document;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     A mod at a place whose address is out of the ordinary, end to end: what the server sends names the
///     file the editor has open, to the character.
/// </summary>
public abstract class CopiedWorkspaceSmokeTest(E2eCopiedWorkspaceServerFixture fixture)
{
    private const string Merged = "aetswg-010-0007";

    private async Task<string> ModFileAsync(string file)
    {
        if (fixture.ModPath is null || LspTestEnvironment.SchemaLocalPath is null)
            throw new Exception(
                "$XunitDynamicSkip$e2e-workspace-load-order/ not found, or this machine has no such place for a copy.");

        // A file opened before the scan finishes is diagnosed against a partial index.
        if (await Task.WhenAny(fixture.ScanCompleted, Task.Delay(TimeSpan.FromSeconds(60))) != fixture.ScanCompleted)
            throw new Exception("$XunitDynamicSkip$The scan of the copied workspace did not complete within 60 s.");

        return Path.Combine(fixture.ModPath, "Data", "XML", file);
    }

    [Fact]
    public async Task AnOpenedFile_GetsItsProblemsOnItsOwnAddress()
    {
        var filePath = await ModFileAsync("E2E_Targeting_B.xml");
        var uri = DocumentUri.FromFileSystemPath(filePath);
        var text = await File.ReadAllTextAsync(filePath, TestContext.Current.CancellationToken);
        var publishedOn = new List<string>();

        void Record(PublishDiagnosticsParams published)
        {
            lock (publishedOn)
            {
                publishedOn.Add(published.Uri.ToString());
            }
        }

        fixture.DiagnosticsReceived += Record;
        try
        {
            var settled = fixture.WaitForSettledDiagnosticsAsync(uri, TimeSpan.FromSeconds(2),
                TimeSpan.FromSeconds(30));
            fixture.Client.DidOpenTextDocument(new DidOpenTextDocumentParams
            {
                TextDocument = new TextDocumentItem { Uri = uri, LanguageId = "xml", Version = 1, Text = text }
            });

            var published = await settled;

            string[] seen;
            lock (publishedOn)
            {
                seen = [.. publishedOn.Distinct()];
            }

            Assert.True(published is not null,
                $"Nothing was published on {uri}. Published on: {string.Join(", ", seen)}");
            Assert.Contains(published.Diagnostics, d => d.Code?.String == Merged);
        }
        finally
        {
            fixture.DiagnosticsReceived -= Record;
        }
    }

    [Fact]
    public async Task ADefinition_LeadsToTheFileBelowThatFolder()
    {
        var filePath = await ModFileAsync("E2E_LoadOrder_Appended.xml");
        var uri = DocumentUri.FromFileSystemPath(filePath);
        var text = await File.ReadAllTextAsync(filePath, TestContext.Current.CancellationToken);
        var lines = text.Split('\n');
        var line = Array.FindIndex(lines, l => l.Contains("<Company_Units>X-Wing, E2E_LoadOrder_Copy_Trooper"));
        var character = lines[line].IndexOf("E2E_LoadOrder_Copy_Trooper", StringComparison.Ordinal) + 4;
        fixture.Client.DidOpenTextDocument(new DidOpenTextDocumentParams
        {
            TextDocument = new TextDocumentItem { Uri = uri, LanguageId = "xml", Version = 1, Text = text }
        });

        var result = await fixture.Client.RequestDefinition(new DefinitionParams
        {
            TextDocument = new TextDocumentIdentifier(uri),
            Position = new Position(line, character)
        }, TestContext.Current.CancellationToken);

        var target = Assert.Single(result ?? []);
        var expected =
            DocumentUri.FromFileSystemPath(Path.Combine(fixture.ModPath!, "Data", "XML", "GroundInfantry.xml"));
        var found = target.IsLocation ? target.Location!.Uri : target.LocationLink!.TargetUri;
        Assert.Equal(expected.ToString(), found.ToString(), true);
    }
}
