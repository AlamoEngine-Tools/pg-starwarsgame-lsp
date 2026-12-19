// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol.Server;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

public static class ModBrowserServiceExtensions
{
    /// <summary>The Mod Browser: its outlines of the project and the notification that they moved on.</summary>
    public static IServiceCollection AddModBrowserServices(this IServiceCollection services)
    {
        // The Mod Browser lists the index; one debounced notification per burst of writes
        // (edits, reloads, a re-globbed asset catalog) tells its panels to ask again.
        services.AddSingleton<ModBrowserChangeNotifier>(sp =>
            new ModBrowserChangeNotifier(
                sp.GetRequiredService<IGameIndexService>(),
                sp.GetRequiredService<IStartupGate>(),
                method => sp.GetRequiredService<ILanguageServerFacade>().SendNotification(method),
                sp.GetRequiredService<ILogger<ModBrowserChangeNotifier>>()));
        // The Mod Browser's outlines, one source each (#383). The order here is the order a
        // sidebar lists them in: the index's four, then Localisation, then Story.
        services.AddSingleton<ISymbolOutlineSource, IndexOutlineSource>();
        services.AddSingleton<ISymbolOutlineSource, LocalisationOutlineSource>();
        // A campaign's map comes before its factions in the campaign's dossier, so its source
        // is listed before the stories'. It also tells the Trade Routes list each route's ends.
        services.AddSingleton<CampaignMapSource>();
        services.AddSingleton<ISymbolOutlineSource>(sp => sp.GetRequiredService<CampaignMapSource>());
        services.AddSingleton<IRowFacts>(sp => sp.GetRequiredService<CampaignMapSource>());
        // The stories are one object in two roles (#497): an outline source, and what tells
        // the index's script entries which story or battle attaches them.
        services.AddSingleton<StoryOutlineSource>();
        services.AddSingleton<ISymbolOutlineSource>(sp => sp.GetRequiredService<StoryOutlineSource>());
        services.AddSingleton<IScriptLoaders>(sp => sp.GetRequiredService<StoryOutlineSource>());
        services.AddSingleton<IRowFacts>(sp => sp.GetRequiredService<StoryOutlineSource>());
        // The pages dossiers leave out (#497): none. A dossier shows every page its path can
        // answer; an exclusion goes here once one is decided.
        services.AddSingleton(DossierFilter.None);
        services.AddSingleton<ModBrowserOutlines>();
        return services;
    }
}