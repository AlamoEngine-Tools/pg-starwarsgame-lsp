// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.Story;
using static PG.StarWarsGame.LSP.Server.Tests.Story.StoryCommandTestFixtures;

namespace PG.StarWarsGame.LSP.Server.Tests.Story;

public sealed class PreviewStoryGraphHandlerTest
{
    private static PreviewStoryGraphHandler Handler()
    {
        var fs = NewFileSystem();
        var fileHelper = FileHelperFor(fs);
        var modelService = new StubModelService();
        return new PreviewStoryGraphHandler(
            modelService,
            TextSource(fileHelper),
            new SchemaProviderBuilder().Build(),
            fileHelper,
            Reload(),
            Executor(modelService, new FakeGameIndexService(DefaultIndex()), fileHelper, Reload()),
            TestCatalogues.English);
    }

    private static PreviewStoryGraphParams Preview(params StoryCommandDto[] commands)
    {
        return new PreviewStoryGraphParams("GC", "Rebel", commands);
    }

    [Fact]
    public async Task NoCommands_ReturnsCommittedGraph()
    {
        var result = await Handler().Handle(Preview(), CancellationToken.None);

        Assert.Null(result.Error);
        Assert.Contains(result.Nodes, n => n.Label == "Start");
        Assert.Contains(result.Nodes, n => n.Label == "Next");
        Assert.DoesNotContain(result.Nodes, n => n.Label == "Fresh");
    }

    [Fact]
    public async Task Scope_IsHonoured_SoABattlePanelPreviewsItsOwnGraph()
    {
        // The fixture links no battle, so a battle scope is empty - and the galactic scope, which
        // is what a null scope means, is the whole graph. What matters is that the field reaches the
        // projection at all: without it a staged edit previewed in a battle panel painted the galaxy.
        var scoped =
            await Handler().Handle(Preview() with { Scope = "story_plots_nowhere.xml" }, CancellationToken.None);

        Assert.Null(scoped.Error);
        Assert.Empty(scoped.Nodes);
    }

    [Fact]
    public async Task StagedCreateEvent_AppearsInPreview()
    {
        // The new event exists only in the composed working copy (nothing was written) - its node
        // in the preview proves the model was re-assembled from the staged text.
        var result = await Handler().Handle(
            Preview(Cmd("createEvent", newName: "Fresh", eventType: "STORY_TRIGGER")), CancellationToken.None);

        Assert.Null(result.Error);
        Assert.Contains(result.Nodes, n => n.Label == "Fresh");
    }

    [Fact]
    public async Task StagedDeleteEvent_RemovesNodeFromPreview()
    {
        var result = await Handler().Handle(
            Preview(Cmd("deleteEvent", eventName: "Next")), CancellationToken.None);

        Assert.Null(result.Error);
        Assert.Contains(result.Nodes, n => n.Label == "Start");
        Assert.DoesNotContain(result.Nodes, n => n.Label == "Next");
    }

    [Fact]
    public async Task StagedCommandThatFails_ReturnsError()
    {
        var result = await Handler().Handle(
            Preview(Cmd("deleteEvent", eventName: "Ghost")), CancellationToken.None);

        Assert.NotNull(result.Error);
        Assert.Contains("Ghost", result.Error);
    }
}