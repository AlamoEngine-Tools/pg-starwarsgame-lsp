// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Drawing;
using System.IO.Abstractions.TestingHelpers;
using System.Net;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Assets.Tests.Icons;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Project;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Schema.Versioning;
using PG.StarWarsGame.LSP.Server.Icons;
using PG.StarWarsGame.LSP.Server.Startup;
using PG.StarWarsGame.LSP.Server.Status;

namespace PG.StarWarsGame.LSP.Server.Tests.Icons;

/// <summary>
///     The catalogues' gate is held while a catalogue is built, and building one starts with the icon
///     pack of the project's game: a download. What only reads, or only resets, must not wait for it.
/// </summary>
public sealed class IconCatalogProviderTest
{
    private static readonly string Root = Path.Combine(Path.GetPathRoot(Path.GetFullPath("."))!, "mod");

    private static readonly IconProjectSettings Settings = new("data/art/textures/mt_mymod", ["data/art/icons"]);

    private static (IconCatalogProvider Provider, HeldHttp Http) Build(MockFileSystem files)
    {
        var http = new HeldHttp();
        var client = new HttpClient(http);
        var fileHelper = new FileHelper(files);
        var locations = new BaselineLocationResolver(
            new SchemaReleaseResolver(client, NullLogger<SchemaReleaseResolver>.Instance), fileHelper,
            NullLogger<BaselineLocationResolver>.Instance);
        var packs = new IconPackLoader(client, locations, fileHelper, NullLogger<IconPackLoader>.Instance,
            new ServerStatusRecorder(), new NullCrossProcessLock());
        var config = new FakeLspConfigurationProvider
        {
            Current = new LspConfiguration
            {
                BaselineSource = new BaselineSourceConfig
                    { Type = BaselineSourceType.Http, Url = "http://baseline.test/baseline.aet" }
            }
        };
        var provider = new IconCatalogProvider(packs, MegaTextureFixture.CreateMtdService(files), fileHelper, config,
            NullLogger<IconCatalogProvider>.Instance, new NoBaselineLoaded());
        return (provider, http);
    }

    /// <summary>A project whose mega texture packs one icon and whose sources hold a second one.</summary>
    private static MockFileSystem OneIconAwaitingARepack()
    {
        var textures = Path.Combine(Root, "data", "art", "textures");
        var files = new MockFileSystem();
        files.AddFile(Path.Combine(textures, "mt_mymod.mtd"),
            new MockFileData(MegaTextureFixture.BuildMtd(("I_BUTTON_PACKED.TGA", new Rectangle(0, 0, 4, 4), true))));
        files.AddFile(Path.Combine(textures, "mt_mymod.tga"),
            new MockFileData(MegaTextureFixture.BuildTga(4, 4, (_, _) => new MegaTextureFixture.Rgba(1, 2, 3))));
        files.AddFile(Path.Combine(Root, "data", "art", "icons", "I_BUTTON_DRAWN_ONLY.tga"),
            new MockFileData(MegaTextureFixture.BuildTga(4, 4, (_, _) => new MegaTextureFixture.Rgba(4, 5, 6))));
        return files;
    }

    private static readonly IReadOnlyList<IconLayer> Layers = [new(Root, Settings)];

    // The diagnostics read the list for every document they check, under the publisher's lock. While
    // a catalogue waited for its pack, each of them waited with it.
    [Fact]
    public async Task IconsAwaitingRepack_WhileACatalogueWaitsForItsPack_AnswersAtOnce()
    {
        var (provider, http) = Build(new MockFileSystem());
        var building = provider.GetAsync(Layers, CancellationToken.None);
        await http.Asked.WaitAsync(TimeSpan.FromSeconds(30), TestContext.Current.CancellationToken);

        var list = await Task.Run(() => provider.IconsAwaitingRepack, TestContext.Current.CancellationToken)
            .WaitAsync(TimeSpan.FromSeconds(5), TestContext.Current.CancellationToken);

        Assert.Empty(list);
        http.AnswerNotFound();
        await building;
    }

    // A load of the project drops the catalogues, and waited for the pack as well. A catalogue that was
    // being built when they were dropped answers its request and is not kept.
    [Fact]
    public async Task Invalidate_WhileACatalogueWaitsForItsPack_ReturnsAtOnce_AndThatCatalogueIsNotKept()
    {
        var (provider, http) = Build(OneIconAwaitingARepack());
        var building = provider.GetAsync(Layers, CancellationToken.None);
        await http.Asked.WaitAsync(TimeSpan.FromSeconds(30), TestContext.Current.CancellationToken);

        await Task.Run(provider.Invalidate, TestContext.Current.CancellationToken)
            .WaitAsync(TimeSpan.FromSeconds(5), TestContext.Current.CancellationToken);
        http.AnswerNotFound();
        await building;

        Assert.Equal(0, provider.Snapshot().Entries);
        Assert.Empty(provider.IconsAwaitingRepack);
    }

    [Fact]
    public async Task IconsAwaitingRepack_AfterACatalogueWasBuilt_ListsWhatItFound()
    {
        var (provider, http) = Build(OneIconAwaitingARepack());
        http.AnswerNotFound();

        await provider.GetAsync(Layers, CancellationToken.None);

        Assert.Equal(["I_BUTTON_DRAWN_ONLY"], provider.IconsAwaitingRepack);
        Assert.Equal(1, provider.Snapshot().Entries);
    }

    [Fact]
    public async Task Invalidate_EmptiesTheListAndTheCatalogues()
    {
        var (provider, http) = Build(OneIconAwaitingARepack());
        http.AnswerNotFound();
        await provider.GetAsync(Layers, CancellationToken.None);

        provider.Invalidate();

        Assert.Empty(provider.IconsAwaitingRepack);
        Assert.Equal(0, provider.Snapshot().Entries);
    }

    private sealed class NoBaselineLoaded : IBaselineBootstrapper
    {
        public Task LoadAsync(TargetGame game, CancellationToken ct)
        {
            return Task.CompletedTask;
        }
    }

    /// <summary>A server that takes the request for the icon pack and answers when the test says so.</summary>
    private sealed class HeldHttp : HttpMessageHandler
    {
        private readonly TaskCompletionSource<HttpStatusCode> _answer =
            new(TaskCreationOptions.RunContinuationsAsynchronously);

        private readonly TaskCompletionSource _asked = new(TaskCreationOptions.RunContinuationsAsynchronously);

        /// <summary>Completes when the first request has arrived.</summary>
        public Task Asked => _asked.Task;

        /// <summary>Answers every request, held or still to come, with "not found": a game without a pack.</summary>
        public void AnswerNotFound()
        {
            _answer.TrySetResult(HttpStatusCode.NotFound);
        }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,
            CancellationToken ct)
        {
            _asked.TrySetResult();
            return new HttpResponseMessage(await _answer.Task);
        }
    }
}
