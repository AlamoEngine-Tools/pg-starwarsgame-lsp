// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.E2E.Tests.Protocol;
using PG.StarWarsGame.LSP.Server.Localisation;

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     A command that writes the project file reloads the project itself, and the client's watcher
///     reports that same write afterwards. The project was loaded twice for it; the second load read
///     the text the first had read.
/// </summary>
/// <remarks>
///     Its own class and so its own throwaway workspace: the command rewrites the <c>.pgproj</c>.
/// </remarks>
[Trait("Category", "E2E")]
public sealed class ProjectFileEchoSmokeTest(LocalisationServerFixture fixture)
    : IClassFixture<LocalisationServerFixture>
{
    private const string NoReload = "hold the text the last load read";

    [Fact]
    public async Task WatchedProjectFile_ReloadsOnlyWhenItNoLongerHoldsWhatWasLoaded()
    {
        var ct = TestContext.Current.CancellationToken;
        await fixture.ScanCompleted.WaitAsync(TimeSpan.FromSeconds(90), ct);
        var pgproj = Directory.GetFiles(fixture.WorkspaceRoot, "*.pgproj").Single();

        // The command writes the project file and reloads before it answers.
        var written = await fixture.Client.SendRequest(new SetLocalisationProjectFormatParams("Dat"), ct);
        Assert.Null(written.Error);
        Assert.True(written.Changed);
        var reloads = fixture.ScansCompleted;
        var saidBefore = ProjectProtocol.LastLogged(NoReload);

        // The watcher's event for that write: the file holds what the reload read.
        ProjectProtocol.Watched(fixture, pgproj, FileChangeType.Changed);
        await UntilAsync(() => ProjectProtocol.LastLogged(NoReload) != saidBefore,
            "The server did not recognise the project file as the one it had loaded.");
        Assert.Equal(reloads, fixture.ScansCompleted);

        // A change on disk is still one: the same event reloads now.
        var text = await File.ReadAllTextAsync(pgproj, ct);
        await File.WriteAllTextAsync(pgproj, text.Replace("Localisation E2E", "Localisation E2E, renamed"), ct);
        ProjectProtocol.Watched(fixture, pgproj, FileChangeType.Changed);
        await UntilAsync(() => fixture.ScansCompleted > reloads, "A changed project file was not loaded again.");
        Assert.Equal(reloads + 1, fixture.ScansCompleted);
    }

    private static async Task UntilAsync(Func<bool> met, string otherwise)
    {
        var ct = TestContext.Current.CancellationToken;
        var deadline = DateTime.UtcNow + TimeSpan.FromSeconds(60);
        while (!met())
        {
            Assert.True(DateTime.UtcNow < deadline, otherwise);
            await Task.Delay(100, ct);
        }
    }
}