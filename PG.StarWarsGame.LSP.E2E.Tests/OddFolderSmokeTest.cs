// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Document;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     A mod below a folder named with <c>#</c>, a space, <c>+</c> and <c>%41</c>, end to end: what the
///     server sends names the file the editor has open, to the character.
/// </summary>
/// <remarks>
///     The server keeps an address unencoded and hands it to the protocol. Read as an address again,
///     <c>#</c> starts a fragment: the problems of a file would be published on its folder, and a
///     definition would lead nowhere.
/// </remarks>
[Trait("Category", "E2E")]
public sealed class OddFolderSmokeTest(E2eOddFolderServerFixture fixture) : IClassFixture<E2eOddFolderServerFixture>
{
    private const string Merged = "aetswg-010-0007";

    private async Task<string> ModFileAsync(string file)
    {
        if (fixture.ModPath is null || LspTestEnvironment.SchemaLocalPath is null)
            throw new Exception(
                "$XunitDynamicSkip$e2e-workspace-load-order/ not found; cannot run the odd-folder test.");

        // A file opened before the scan finishes is diagnosed against a partial index.
        if (await Task.WhenAny(fixture.ScanCompleted, Task.Delay(TimeSpan.FromSeconds(60))) != fixture.ScanCompleted)
            throw new Exception("$XunitDynamicSkip$The odd-folder workspace scan did not complete within 60 s.");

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
