// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol.Server;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Preview;
using PG.StarWarsGame.LSP.Server.Assets;
using PG.StarWarsGame.LSP.Server.Project;

namespace PG.StarWarsGame.LSP.Server.Preview;

public static class PreviewServiceExtensions
{
    /// <summary>The previews: the scenes, the converted models and their cache, and the particle files' problems.</summary>
    public static void AddPreviewServices(this IServiceCollection services)
    {
        // Particle files into the Problems view, on "Re-validate Workspace" only.
        services.AddSingleton<ParticleFileDiagnosticsPublisher>();
        services.AddSingleton<IDiagnosticsRepublisher>(sp =>
            sp.GetRequiredService<ParticleFileDiagnosticsPublisher>());

        // The model the inspector asks about, parsed once for its detail and every page of its tables.
        services.AddSingleton<IInspectedModels>(sp => new InspectedModels(
            sp.GetRequiredService<IGameAssetResolver>(),
            sp.GetRequiredService<IPreviewAssetFingerprints>()));

        // What the preview knows of the files it has served (#436). A watched-file event
        // forgets a file here, and every open preview is then told to ask for its assets
        // again: the ones that did not change come back as "still yours", without bytes.
        services.AddSingleton<IPreviewAssetFingerprints>(sp =>
        {
            var fingerprints = new PreviewAssetFingerprints(
                sp.GetRequiredService<IGameAssetResolver>(),
                sp.GetRequiredService<IFileHelper>());
            fingerprints.Changed += () =>
            {
                try
                {
                    sp.GetRequiredService<ILanguageServerFacade>()
                        .SendNotification(PreviewAssetFingerprints.ChangedNotification);
                }
                catch (Exception e)
                {
                    // A client that has gone away must not fail the watcher event.
                    sp.GetRequiredService<ILogger<PreviewAssetFingerprints>>().LogWarning(e,
                        "Failed to send {Method} (non-fatal)",
                        PreviewAssetFingerprints.ChangedNotification);
                }
            };
            return fingerprints;
        });

        // Converted models, under the root project's .aetswg/preview/ (#436). A factory
        // rather than a type: the converter version is a constructor default the container
        // has no business choosing.
        services.AddSingleton<IPreviewModelCache>(sp => new PreviewModelCache(
            sp.GetRequiredService<IPreviewAssetFingerprints>(),
            sp.GetRequiredService<IFileHelper>(),
            sp.GetRequiredService<IPreviewCacheLocation>(),
            sp.GetRequiredService<ILogger<PreviewModelCache>>()));

        // The one conversion from a model and its clips to a GLB, for a request and for the
        // background build alike (#436).
        services.AddSingleton<IModelGlbConverter, ModelGlbConverter>();

        // The pipe the preview's large payloads leave by (#436). Opened on the first offer.
        services.AddSingleton<IPreviewTransferChannel, PreviewTransferPipe>();

        // Fills the preview cache once a project's first index is live (#436).
        services.AddSingleton<IPreviewBuildProgress>(sp => new NotifiedPreviewBuildProgress(
            progress => sp.GetRequiredService<ILanguageServerFacade>()
                .SendNotification(NotifiedPreviewBuildProgress.Notification, progress),
            sp.GetRequiredService<ILogger<NotifiedPreviewBuildProgress>>()));
        services.AddSingleton<IPreviewCacheLocation>(sp => new ProjectPreviewCacheLocation(
            sp.GetRequiredService<IModProjectReloadService>(),
            sp.GetRequiredService<IProjectIndexCache>()));
        services.AddSingleton<IPreviewCacheBuilder, PreviewCacheBuilder>();

        // Assembles a unit from its XML. Holds no index: every build captures one snapshot
        // and passes it down, so a re-index mid-build cannot mix two into one scene, and a
        // single instance never answers from a stale one.
        services.AddSingleton<PreviewSceneBuilder>();
        services.AddSingleton<ShaderSourceResolver>();

        // Tells an open model preview the tree it was built from has moved on. Same shape as
        // the localisation's index notifier; see PreviewSceneChangeNotifier for why it is driven
        // by the index rather than off a watcher in the client.
        services.AddSingleton<PreviewSceneChangeNotifier>(sp =>
            new PreviewSceneChangeNotifier(
                sp.GetRequiredService<IGameIndexService>(),
                sp.GetRequiredService<IStartupGate>(),
                method => sp.GetRequiredService<ILanguageServerFacade>().SendNotification(method),
                sp.GetRequiredService<ILogger<PreviewSceneChangeNotifier>>()));
    }
}