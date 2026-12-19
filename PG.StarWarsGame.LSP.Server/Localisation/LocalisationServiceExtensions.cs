// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol.Server;
using PG.StarWarsGame.Localisation.Baseline;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.LSP.Localisation.Rows;
using PG.StarWarsGame.LSP.Server.Editing;
using PG.StarWarsGame.LSP.Server.Localisation.Rows;

namespace PG.StarWarsGame.LSP.Server.Localisation;

public static class LocalisationServiceExtensions
{
    /// <summary>The text files of a project: reading and writing them, their editors and the shipped texts.</summary>
    public static IServiceCollection AddLocalisationServices(this IServiceCollection services)
    {
        // The two localisation editors' composers behind the visual editors' one way to write.
        services.AddSingleton<LocalisationBatchDocuments>();
        services.AddSingleton<IEditBatchComposer, TranslationEditBatchComposer>();
        services.AddSingleton<IEditBatchComposer, CreditsEditBatchComposer>();

        services.AddSingleton<ILocalisationSeedFileWriter, LocalisationSeedFileWriter>();
        services.AddSingleton<ILocalisationFileImporter, LocalisationFileImporter>();
        services.AddSingleton<ILocalisationFileExporter, LocalisationFileExporter>();
        services.AddSingleton<ILocalisationEntryWriter, LocalisationEntryWriter>();

        services.SupportLocalisationBaseline();
        services.AddSingleton<LocalisationProjectRegistry>();
        services.AddSingleton<ILocalisationProjectRegistry>(sp =>
            sp.GetRequiredService<LocalisationProjectRegistry>());
        services.AddSingleton<LocalisationLayerRegistry>();
        services.AddSingleton<ILocalisationLayerRegistry>(sp =>
            sp.GetRequiredService<LocalisationLayerRegistry>());
        services.AddSingleton<IInheritedLocalisationText, InheritedLocalisationText>();
        services.AddSingleton<ILocalisationLoader, LocalisationLoader>();
        services.AddSingleton<ILocalisationRowReader, LocalisationRowReader>();
        services.AddSingleton<ILocalisationDocumentEditor, LocalisationDocumentEditor>();
        services.AddSingleton<LocalisationIndexChangedNotifier>(sp =>
            new LocalisationIndexChangedNotifier(
                sp.GetRequiredService<IGameIndexService>(),
                sp.GetRequiredService<IStartupGate>(),
                method => sp.GetRequiredService<ILanguageServerFacade>().SendNotification(method),
                sp.GetRequiredService<ILogger<LocalisationIndexChangedNotifier>>()));
        return services;
    }
}