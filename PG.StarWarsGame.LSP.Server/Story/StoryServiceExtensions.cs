// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol.Server;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Editing;
using PG.StarWarsGame.LSP.Story.Dialog;
using PG.StarWarsGame.LSP.Story.Dialog.Handlers;
using PG.StarWarsGame.LSP.Story.Sim;

namespace PG.StarWarsGame.LSP.Server.Story;

public static class StoryServiceExtensions
{
    /// <summary>The campaign models, the story commands, the simulator and the story dialog language.</summary>
    public static IServiceCollection AddStoryServices(this IServiceCollection services)
    {
        // Live chain problems (open-buffer-first, invalidated per document version); the
        // startup snapshot it also accepts only answers until the first real scan.
        services.AddSingleton<IStoryChainProblemStore>(sp =>
            new LiveStoryChainProblemStore(
                sp.GetRequiredService<IStoryModelService>));

        // Story campaign models (per-campaign threads + graph) and their diagnostics.
        services.AddSingleton<IStoryModelService, StoryModelService>();
        // The sides the project's GameConstants names, which the dedicated story tags attach
        // their plots to: read by the chain scan, the attachment check and the manifest writer (#192).
        services.AddSingleton<IStorySideNamesSource, GameConstantsStorySideNames>();
        // Turns story commands into edits: one instance for a single command, the preview and both
        // halves of a batch, so a batch is validated as it is saved.
        services.AddSingleton<StoryCommandExecutor>();
        // The story graph's composer behind the visual editors' one way to write.
        services.AddSingleton<IEditBatchComposer, StoryEditBatchComposer>();
        services.AddSingleton<ICacheStatisticsSource>(sp =>
            (ICacheStatisticsSource)sp.GetRequiredService<IStoryModelService>());
        services.AddSingleton<IStoryGraphDiagnosticsSource, StoryGraphDiagnosticsService>();
        services.AddSingleton<StoryGraphChangeNotifier>(sp =>
            new StoryGraphChangeNotifier(
                sp.GetRequiredService<IGameIndexService>(),
                sp.GetRequiredService<IStartupGate>(),
                sp.GetRequiredService<IStoryModelService>(),
                p => sp.GetRequiredService<ILanguageServerFacade>()
                    .SendNotification("aet/storyGraphChanged", p),
                sp.GetRequiredService<ILogger<StoryGraphChangeNotifier>>()));
        services.AddSingleton<IStoryLayoutStore, StoryLayoutStore>();

        // What the simulator's world may name: the index's symbols. A factory only for the
        // delegate that tells the client a session moved on.
        services.AddSingleton<IStoryWorldSymbols, IndexWorldSymbols>();
        services.AddSingleton<IStorySimulationService>(sp => new StorySimulationService(
            sp.GetRequiredService<IStoryModelService>(),
            sp.GetRequiredService<IGameIndexService>(),
            sp.GetRequiredService<ISchemaProvider>(),
            key => sp.GetRequiredService<ILanguageServerFacade>()
                .SendNotification("aet/storySimChanged",
                    new StorySimChangedParams(key.Campaign, key.Faction, key.Scope)),
            sp.GetRequiredService<IStoryWorldSymbols>(),
            sp.GetRequiredService<IMessageCatalog>()));

        // Story-dialog (.txt) language service, scoped by the pgproj storyDialog node.
        services.AddSingleton<IStoryDialogScope, StoryDialogScopeService>();
        services.AddSingleton<DialogFactProducer>();
        services.AddSingleton<IDialogDiagnosticsHandler, DialogArgValueHandler>();
        services.AddSingleton<IDialogDiagnosticsHandler, UntestedDialogCommandHandler>();
        services.AddSingleton<IDialogDiagnosticsHandler, DialogArgReferenceHandler>();
        services.AddSingleton<DialogDiagnosticsHandlerRegistry>();
        services.AddSingleton<DialogDiagnosticsPublisher>();
        services.AddSingleton<IDialogDiagnosticsRevalidator>(sp =>
            sp.GetRequiredService<DialogDiagnosticsPublisher>());
        services.AddSingleton<IDiagnosticsRepublisher>(sp =>
            sp.GetRequiredService<DialogDiagnosticsPublisher>());
        return services;
    }
}