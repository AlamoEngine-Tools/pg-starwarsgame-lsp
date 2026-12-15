// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Globalization;
using System.IO.Abstractions;
using System.Reflection;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Newtonsoft.Json;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using OmniSharp.Extensions.LanguageServer.Protocol.Server;
using OmniSharp.Extensions.LanguageServer.Protocol.Server.Capabilities;
using OmniSharp.Extensions.LanguageServer.Server;
using PG.Commons.Hashing;
using PG.StarWarsGame.Files.MEG;
using PG.StarWarsGame.Files.MTD;
using PG.StarWarsGame.LSP.Localisation.Rows;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.LSP.Preview;
using PG.StarWarsGame.Localisation.Baseline;
using PG.StarWarsGame.LSP.Assets.Hashing;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Features;
using PG.StarWarsGame.LSP.Core.Diagnostics.Suppression;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Lua;
using PG.StarWarsGame.LSP.Lua.Analysis;
using PG.StarWarsGame.LSP.Lua.Analysis.Generated;
using PG.StarWarsGame.LSP.Lua.Analysis.Instances;
using PG.StarWarsGame.LSP.Lua.Analyzer;
using PG.StarWarsGame.LSP.Lua.Diagnostics;
using PG.StarWarsGame.LSP.Schema;
using PG.StarWarsGame.LSP.Schema.Cache;
using PG.StarWarsGame.LSP.Schema.Providers;
using PG.StarWarsGame.LSP.Schema.Versioning;
using PG.StarWarsGame.LSP.Server.Assets;
using PG.StarWarsGame.LSP.Server.Caching;
using PG.StarWarsGame.LSP.Server.Commands;
using PG.StarWarsGame.LSP.Server.Debug;
using PG.StarWarsGame.LSP.Server.Editing;
using PG.StarWarsGame.LSP.Server.Encyclopedia;
using PG.StarWarsGame.LSP.Server.Icons;
using PG.StarWarsGame.LSP.Server.Indexing;
using PG.StarWarsGame.LSP.Server.ModBrowser;
using PG.StarWarsGame.LSP.Server.Localisation;
using PG.StarWarsGame.LSP.Server.Localisation.Rows;
using PG.StarWarsGame.LSP.Server.Preview;
using PG.StarWarsGame.LSP.Server.Project;
using PG.StarWarsGame.LSP.Core.Project;
using PG.StarWarsGame.LSP.Server.ShipNames;
using PG.StarWarsGame.LSP.Server.Startup;
using PG.StarWarsGame.LSP.Server.Status;
using PG.StarWarsGame.LSP.Server.Story;
using PG.StarWarsGame.LSP.Server.Suppression;
using PG.StarWarsGame.LSP.Server.Symbols;
using PG.StarWarsGame.LSP.Server.Variants;
using PG.StarWarsGame.LSP.Server.Workspace;
using PG.StarWarsGame.LSP.Story.Dialog;
using PG.StarWarsGame.LSP.Story.Dialog.Handlers;
using PG.StarWarsGame.LSP.Story.Sim;
using PG.StarWarsGame.LSP.Xml;
using PG.StarWarsGame.LSP.Xml.Commands;
using PG.StarWarsGame.LSP.Xml.Parsing;
using CoreServerOptions = PG.StarWarsGame.LSP.Core.Configuration.ServerOptions;

namespace PG.StarWarsGame.LSP.Server;

public static class ServerConfigurator
{
    /// <param name="options">The OmniSharp options the server is built on.</param>
    /// <param name="serverOptions">The server's own options; the defaults when null.</param>
    /// <param name="logLevel">
    ///     How loud to be. Comes from <c>--log-level=</c> via <see cref="ServerLogLevel" />; the
    ///     default is Information. Raise it to Debug to see whether a document actually reached the
    ///     XML sync handler - those lines are <c>LogDebug</c>, and reading their absence at
    ///     Information once produced a wrong diagnosis of an intermittent no-diagnostics session.
    /// </param>
    /// <param name="fileLogLevel">
    ///     The level the file log is written at, from <see cref="ServerFileLog.Resolve" />; null
    ///     writes no file. The file's logger is the process-wide one the host set up.
    /// </param>
    public static LanguageServerOptions Apply(LanguageServerOptions options,
        CoreServerOptions? serverOptions = null, LogLevel? logLevel = null, LogLevel? fileLogLevel = null)
    {
        // Installed before anything else: it decides how the preview protocol's enums reach the
        // client, and getting it wrong is silent - ordinals where names were expected.
        options.WithSerializer(PreviewSerialization.Create());

        options.ServerInfo = new ServerInfo
        {
            Name = "PG.StarWarsGame.LSP",
            // InformationalVersion carries SemVer build metadata ("+<gitHash>") appended by the
            // SDK. Strip it so the client version check gets a clean "major.minor.patch" string.
            Version = (typeof(ServerConfigurator).Assembly
                           .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion
                       ?? "unknown").Split('+')[0]
        };

        // Which formatting handlers still register once the server has started: those the client
        // asked to receive by dynamic registration. Set in OnInitialize, read in OnStarted.
        (bool Document, bool Range) formattingAfterStart = (false, false);

        return options
            .ConfigureLogging(x => ServerFileLog.Apply(
                ServerLogLevel.Apply(x, logLevel ?? ServerLogLevel.Default).AddLanguageProtocolLogging(),
                fileLogLevel))
            // ── Two wiring conventions coexist below, deliberately ──────────────────
            // Most capabilities (Sync, Completion, Definition, CodeAction, CodeLens,
            // InlayHint) are "dual-registered": the Xml* and Lua* handler for a capability
            // are both passed to .WithHandler<>(), and OmniSharp picks the right one per
            // request using each handler's own DocumentSelector (ForLanguage("xml"/"lua")).
            //
            // Hover and Rename instead go through a single Game*Handler "router" (below)
            // that holds both language providers and dispatches by file extension; the
            // providers are registered as interfaces only (see WithServices) so DryIoc never
            // sees two competing IHoverHandler/IRenameHandler registrations.
            //
            // These are not meant to converge. The router shape exists only because hover
            // registration specifically produced a DryIoc conflict historically. An E2E test
            // (DualRegistrationRoutingSmokeTest, added 2026-07-02) opens an XML and a Lua
            // document in the same live server and proves Completion/Definition route to the
            // correct language handler with no crosstalk under dual-registration - so that
            // convention is equally safe for the capabilities that use it. If either
            // convention needs to change, extend that test first as the regression gate.
            .WithHandler<LuaTextDocumentSyncHandler>()
            .WithHandler<DialogTextDocumentSyncHandler>()
            .WithHandler<DialogInlayHintHandler>()
            .WithHandler<DialogDefinitionHandler>()
            .WithHandler<DialogCodeActionHandler>()
            .WithHandler<LuaCompletionHandler>()
            .WithHandler<LuaCodeActionHandler>()
            .WithHandler<LuaDefinitionHandler>()
            .WithHandler<XmlTextDocumentSyncHandler>()
            .WithHandler<GameHoverHandler>()
            .WithHandler<XmlCompletionHandler>()
            .WithHandler<XmlDefinitionHandler>()
            .WithHandler<XmlReferencesHandler>()
            .WithHandler<GameRenameHandler>()
            .WithHandler<GamePrepareRenameHandler>()
            .WithHandler<GameDidChangeWatchedFilesHandler>()
            .WithHandler<XmlCodeActionHandler>()
            .WithHandler<XmlCodeLensHandler>()
            .WithHandler<XmlLinkedEditingRangeHandler>()
            .WithHandler<XmlFoldingRangeHandler>()
            .WithHandler<XmlSelectionRangeHandler>()
            .WithHandler<XmlDocumentHighlightHandler>()
            .WithHandler<XmlOnTypeFormattingHandler>()
            .WithHandler<XmlInlayHintHandler>()
            // The Lua analyzer's, passed through (#154, #155); each answers with nothing while it is not running.
            .WithHandler<LuaInlayHintHandler>()
            .WithHandler<LuaCodeLensHandler>()
            .WithHandler<LuaReferencesHandler>()
            .WithHandler<LuaDocumentSymbolHandler>()
            .WithHandler<LuaSignatureHelpHandler>()
            .WithHandler<LuaFoldingRangeHandler>()
            .WithHandler<LuaSemanticTokensHandler>()
            .WithHandler<RevalidateWorkspaceCommandHandler>()
            .WithHandler<RevalidateDocumentCommandHandler>()
            .WithHandler<ReloadProjectCommandHandler>()
            .WithHandler<NewModProjectCommandHandler>()
            .WithHandler<AdoptModProjectHandler>()
            .WithHandler<InitLocalisationProjectCommandHandler>()
            .WithHandler<ImportLocalisationProjectCommandHandler>()
            .WithHandler<CreateLocalisationKeyCommandHandler>()
            .WithHandler<SuppressDiagnosticGloballyCommandHandler>()
            .WithHandler<GetLocalisationProjectsHandler>()
            .WithHandler<GetRootLocalisationConfigHandler>()
            .WithHandler<GetBaselineEntriesHandler>()
            .WithHandler<GetLanguagesHandler>()
            .WithHandler<ExportLocalisationToDatHandler>()
            .WithHandler<ConvertLocalisationFormatHandler>()
            .WithHandler<SetLocalisationProjectFormatHandler>()
            .WithHandler<CreateLocalisationLanguageFileHandler>()
            .WithHandler<GetLocalisationRowsHandler>()
            .WithHandler<GetEffectiveObjectHandler>()
            // Lua debugger: the layers a debug session maps game paths with and launches the game
            // from. The adapter itself runs as a separate process of this exe (--debug-adapter),
            // never in here.
            .WithHandler<GetLaunchLayersHandler>()
            .WithHandler<GetWatchDirectoriesHandler>()
            .WithHandler<GetEncyclopediaEntryHandler>()
            .WithHandler<GetPreviewSceneHandler>()
            .WithHandler<ListModelsHandler>()
            .WithHandler<GetAnimationSetsHandler>()
            .WithHandler<GetSymbolOutlineHandler>()
            .WithHandler<GetSymbolPageHandler>()
            .WithHandler<GetSymbolNodeHandler>()
            .WithHandler<GetSymbolPreviewHandler>()
            .WithHandler<SetTileLayoutHandler>()
            .WithHandler<GetServerStatusHandler>()
            .WithHandler<GetModelGlbHandler>()
            .WithHandler<CancelPreviewCacheBuildHandler>()
            .WithHandler<ClearPreviewCacheHandler>()
            .WithHandler<GetModelDetailHandler>()
            .WithHandler<GetSubMeshGeometryHandler>()
            .WithHandler<GetModelTextureHandler>()
            .WithHandler<GetSoundHandler>()
            .WithHandler<GetSfxEventHandler>()
            .WithHandler<GetParticleSystemHandler>()
            .WithHandler<GetProjectileHandler>()
            .WithHandler<GetShaderSourceHandler>()
            .WithHandler<GetStoryPlotsHandler>()
            .WithHandler<GetStoryGraphHandler>()
            .WithHandler<GetStorySchemaHandler>()
            .WithHandler<GetStoryParamOptionsHandler>()
            .WithHandler<ResolveStoryReferenceHandler>()
            .WithHandler<ResolveReferenceHandler>()
            .WithHandler<ExecuteStoryCommandHandler>()
            .WithHandler<ValidateEditBatchHandler>()
            .WithHandler<ApplyEditBatchHandler>()
            .WithHandler<PreviewStoryGraphHandler>()
            .WithHandler<GetWorkspaceSettingsHandler>()
            .WithHandler<SetWorkspaceSettingsHandler>()
            .WithHandler<GetViewStateHandler>()
            .WithHandler<SetViewPinHandler>()
            .WithHandler<SetViewEntryHandler>()
            .WithHandler<GetUserStateHandler>()
            .WithHandler<SetUserEntryHandler>()
            .WithHandler<GetStoryLayoutHandler>()
            .WithHandler<SetStoryLayoutHandler>()
            .WithHandler<StorySimHandler<StorySimStartParams>>()
            .WithHandler<StorySimHandler<StorySimStopParams>>()
            .WithHandler<StorySimHandler<StorySimGetStateParams>>()
            .WithHandler<StorySimHandler<StorySimSatisfyTriggerParams>>()
            .WithHandler<StorySimHandler<StorySimSetFlagParams>>()
            .WithHandler<StorySimHandler<StorySimAdvanceClockParams>>()
            .WithHandler<StorySimHandler<StorySimLuaNotifyParams>>()
            .WithHandler<StorySimHandler<StorySimRuleOutParams>>()
            .WithHandler<StorySimHandler<StorySimTickParams>>()
            .WithHandler<StorySimHandler<StorySimRunToDecisionParams>>()
            .WithHandler<StorySimHandler<StorySimSeekParams>>()
            .WithHandler<StorySimHandler<StorySimBreakpointsParams>>()
            .WithHandler<StorySimHandler<StorySimOptionsParams>>()
            .WithHandler<StorySimHandler<StorySimWorldParams>>()
            .WithHandler<StorySimHandler<StorySimResolveBattleParams>>()
            .WithHandler<StorySimHandler<StorySimRetryBattleParams>>()
            .WithServices(services =>
            {
                services.AddSingleton(serverOptions ?? CoreServerOptions.Default);
                // Game paths the editor leaves unset are the detected installs'.
                services.AddSingleton<IGameInstallLocator, GameInstallLocator>();
                services.AddSingleton<ILspConfigurationProvider, LspConfigurationProvider>();
                // The server's own texts outside a diagnostics run, in the configured locale.
                services.AddSingleton<IMessageCatalog, ConfiguredMessageCatalog>();
                services.AddSingleton<IFileSystem, FileSystem>();
                services.AddSingleton<IFileHelper, FileHelper>();
                services.AddSingleton<SchemaHttpCache>();
                // One release lookup per start; the client is taken from the factory then, so
                // holding it in a singleton costs no handler rotation that matters.
                services.AddSingleton(sp => new SchemaReleaseResolver(
                    sp.GetRequiredService<IHttpClientFactory>().CreateClient(nameof(SchemaReleaseResolver)),
                    sp.GetRequiredService<ILogger<SchemaReleaseResolver>>()));
                services.AddSingleton<SchemaLocationResolver>();

                // Late-binding proxy: OmniSharp resolves ISchemaProvider at handler-registration time
                // (before OnInitialize). The proxy starts empty; Configure() is called in OnInitialize
                // once the schema source is known from initializationOptions.
                services.AddSingleton<SchemaProviderProxy>();
                services.AddSingleton<ISchemaProvider>(sp => sp.GetRequiredService<SchemaProviderProxy>());

                services.AddSingleton<EaWXmlContext>();
                services.AddSingleton<IEaWXmlContext>(sp => sp.GetRequiredService<EaWXmlContext>());
                services.AddSingleton<IProjectLayerMap, ProjectLayerMap>();

                services.AddSingleton<IGameWorkspaceHost, GameWorkspaceHost>();
                services.AddSingleton<IDocumentTextSource, DocumentTextSource>();
                // Where every diagnostics publisher sends: the editor. The one seam a test replaces.
                services.AddSingleton<IDiagnosticsSink, LanguageServerDiagnosticsSink>();
                services.AddSingleton<IGameDocumentParser, XmlGameDocumentParser>();
                services.AddSingleton<IGameIndexService, GameIndexService>();
                services.AddSingleton<IFileTypeRegistry, FileTypeRegistry>();
                services.AddSingleton<IRegistryWalkStore, RegistryWalkStore>();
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
                // The visual editors' one way to write: a composer per editor behind one pair.
                services.AddSingleton<IEditBatchComposer, StoryEditBatchComposer>();
                services.AddSingleton<LocalisationBatchDocuments>();
                services.AddSingleton<IEditBatchComposer, TranslationEditBatchComposer>();
                services.AddSingleton<IEditBatchComposer, CreditsEditBatchComposer>();
                services.AddSingleton<EditBatchComposers>();
                services.AddSingleton<EditBatchLayerGuard>();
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

                // Story editor mutations reach the client via workspace/applyEdit (undo/redo and
                // open-editor sync come free); the facade is resolved lazily per call.
                services.AddSingleton<IWorkspaceEditApplier>(sp =>
                    new FacadeWorkspaceEditApplier(sp.GetRequiredService<ILanguageServerFacade>));
                services.AddSingleton<IStoryLayoutStore, StoryLayoutStore>();
                services
                    .AddSingleton<IGlobalSuppressionStore,
                        GlobalSuppressionStore>();
                services.AddSingleton<IWorkspaceSettingsStore, WorkspaceSettingsStore>();
                services.AddSingleton<IViewStateStore, ViewStateStore>();
                // In the user's home, beside the baseline caches: what follows the person across projects.
                // A test run names another home (UserHome), so no spec starts from another's state.
                services.AddSingleton<IUserStateStore>(sp => new UserStateStore(
                    UserHome.Directory(),
                    sp.GetRequiredService<IFileHelper>(), sp.GetRequiredService<ICrossProcessLock>(),
                    sp.GetRequiredService<ILogger<UserStateStore>>(), sp.GetRequiredService<IMessageCatalog>()));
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

                // Particle files into the Problems view, on "Re-validate Workspace" only.
                services.AddSingleton<ParticleFileDiagnosticsPublisher>();
                services.AddSingleton<IDiagnosticsRepublisher>(sp =>
                    sp.GetRequiredService<ParticleFileDiagnosticsPublisher>());

                // The inbound event gate: buffers client notifications while the linear startup
                // pipeline runs, then drains them in order. Replaces the old PreOpenBuffer race.
                services.AddSingleton<IStartupGate, StartupGate>();

                // One server runs per open project, so several processes write the same cache
                // files at once: ~/.aetswg and a shared dependency's .aetswg/. The named mutex is
                // what serializes them; registered before anything that writes a cache.
                services.AddSingleton<ICrossProcessLock, NamedMutexLock>();
                services.AddSingleton<IProjectIndexCache, ProjectIndexCache>();
                services.AddSingleton<IModelBoneCatalogCache, ModelBoneCatalogCache>();
                services.AddSingleton<MetafileRegistrar>();
                services.AddSingleton<ParseableFiles>();
                services.AddSingleton<IndexFingerprints>();
                services.AddSingleton<DocumentIndexer>();
                services.AddSingleton<AssetCatalogBuilder>();
                services.AddSingleton<ModelCatalogBuilder>();
                services.AddSingleton<DynamicEnumCatalogBuilder>();
                services.AddSingleton<WorkspaceIndexer>();
                services.AddSingleton<IWorkspaceIndexer>(sp => sp.GetRequiredService<WorkspaceIndexer>());

                // A factory only for the type migrations, which are a value and not a service; the
                // loader has one constructor, so the sink and the steps cannot be skipped.
                services.AddSingleton<ModProjectLoader>(sp => new ModProjectLoader(
                    sp.GetRequiredService<IFileHelper>(),
                    sp.GetRequiredService<ILogger<ModProjectLoader>>(),
                    sp.GetRequiredService<IPgprojMigrationSink>(),
                    PgprojMigrations.All,
                    sp.GetRequiredService<IMessageCatalog>()));
                services.AddSingleton<ProjectDependencyGraph>();
                services.AddSingleton<ModProjectResolver>();
                services.AddSingleton<IModProjectDetector, ModProjectDetector>();
                services.AddSingleton<IProjectConfigurationResolver, ProjectConfigurationResolver>();
                services.AddSingleton<ITargetGameProbe, TargetGameProbe>();
                // One reading of what a folder is to the game, shared by New Mod Project and Adopt
                // Project, so the two refuse the same folders (#317).
                services.AddSingleton<ModLayout>();
                services.AddSingleton<IModProjectReloadService, ModProjectReloadService>();

                // The Lua analyzer sidecar (emmylua_ls): one process per open script, holding that
                // script's instance - itself and its require tree, as the game gives every script a
                // Lua state of its own - and one whole-project process that answers renames and where
                // a library is used, nothing else. Started once the project load knows the layers,
                // each with its configuration in a directory of its own. Absent executable: never
                // started, every call a no-op.
                services.AddSingleton<LuaStubLocation>();
                // The annotations this server knows - stub types, state handler messages, a plan's
                // task forces - inserted into the text the analyzer reads: an open script's and
                // every file of a script's require tree.
                services.AddSingleton<ILuaAnnotationSource, StubOverrideAnnotations>();
                services.AddSingleton<ILuaAnnotationSource, StateHandlerAnnotations>();
                services.AddSingleton<ILuaAnnotationSource, TaskForceAnnotations>();
                services.AddSingleton<LuaGeneratedTexts>();
                services.AddSingleton(sp =>
                {
                    var command = ResolveLuaAnalyzer(sp) ?? "";
                    var logger = sp.GetRequiredService<ILogger<LuaAnalyzerHost>>();
                    return new LuaAnalyzerInstances(
                        directory => new LuaAnalyzerHost(
                            new LuaAnalyzerOptions { Command = command, ConfigDirectory = directory }, logger),
                        sp.GetRequiredService<IGameIndexService>(),
                        sp.GetRequiredService<IFileHelper>(),
                        sp.GetRequiredService<LuaStubLocation>(),
                        sp.GetRequiredService<LuaGeneratedTexts>(),
                        LuaAnalyzerDirectory,
                        sp.GetRequiredService<ILogger<LuaAnalyzerInstances>>(),
                        timing: LuaAnalyzerInstanceTiming.Editor);
                });
                services.AddSingleton(sp => new LuaAnalyzerHost(new LuaAnalyzerOptions
                {
                    Command = ResolveLuaAnalyzer(sp) ?? "",
                    ConfigDirectory = Path.Combine(LuaAnalyzerDirectory, "project")
                }, sp.GetRequiredService<ILogger<LuaAnalyzerHost>>()));
                // Every handler talks to the analyzers through generated documents, each request
                // routed to the one whose states hold the file it is about.
                services.AddSingleton<ILuaAnalyzer>(sp => new GeneratedAnalyzerDocuments(
                    new LuaAnalyzerRoutes(sp.GetRequiredService<LuaAnalyzerInstances>(),
                        sp.GetRequiredService<LuaAnalyzerHost>(),
                        uri => sp.GetRequiredService<ILuaSandboxProvider>().Current.IsShared(uri)),
                    sp.GetRequiredService<LuaGeneratedTexts>()));
                services.AddSingleton<ILuaAnalyzerStarter>(sp => new LuaAnalyzerStarter(
                    sp.GetRequiredService<LuaAnalyzerInstances>(),
                    sp.GetRequiredService<LuaAnalyzerHost>(),
                    sp.GetRequiredService<LuaStubLocation>(),
                    ResolveLuaAnalyzer(sp) is not null,
                    sp.GetRequiredService<ILogger<LuaAnalyzerStarter>>()));
                // One compacting collection after each workspace load: the parallel bulk parse
                // leaves the heap fragmented (MEASURED about 200 MB on a two-layer workspace) and
                // nothing else ever compacts it.
                services.AddSingleton<IHeapTrimmer, GcHeapTrimmer>();
                services.AddSingleton<IModProjectFileWriter, ModProjectFileWriter>();
                services.AddSingleton<ILocalisationSeedFileWriter, LocalisationSeedFileWriter>();
                services.AddSingleton<ILocalisationFileImporter, LocalisationFileImporter>();
                services.AddSingleton<ILocalisationFileExporter, LocalisationFileExporter>();
                services.AddSingleton<ILocalisationEntryWriter, LocalisationEntryWriter>();

                // Linear startup pipeline and its stage collaborators.
                services.AddSingleton<ISchemaBootstrapper, SchemaBootstrapper>();
                services.AddSingleton<IBaselineBootstrapper, BaselineBootstrapper>();
                services.AddSingleton<IStartupProgress, StartupProgress>();
                services.AddSingleton<IClientRefreshNotifier, ClientRefreshNotifier>();
                services.AddSingleton<IStartupNotifier, StartupNotifier>();
                services.AddSingleton<IUserNotifier, WindowUserNotifier>();
                services.AddSingleton<StartupPipeline>();

                // One instance behind both roles: the loader reports migrated projects into it as
                // the sink, and the startup pipeline asks it to put the question once the gate is
                // open. Two registrations of the same type would queue into one and ask the other.
                services.AddSingleton<IPgprojMigrationPrompt, WindowPgprojMigrationPrompt>();
                services.AddSingleton<PgprojMigrationOffer>();
                services.AddSingleton<IPgprojMigrationSink>(sp => sp.GetRequiredService<PgprojMigrationOffer>());
                services.AddSingleton<IPgprojMigrationOffer>(sp => sp.GetRequiredService<PgprojMigrationOffer>());


                // What startup learned about itself, for aet/getServerStatus. One instance: every
                // startup step writes into it and the bug report reads it.
                services.AddSingleton<ServerStatusRecorder>();

                // One release lookup per start, shared by the baseline and its icon sidecar; the
                // release listing goes through the schema resolver's client, which already carries
                // the GitHub API headers.
                services.AddSingleton<BaselineLocationResolver>();
                services.AddSingleton<BaselineLoader>(sp =>
                    new BaselineLoader(
                        sp.GetRequiredService<IHttpClientFactory>().CreateClient(nameof(BaselineLoader)),
                        sp.GetRequiredService<BaselineLocationResolver>(),
                        sp.GetRequiredService<IFileHelper>(),
                        sp.GetRequiredService<ILogger<BaselineLoader>>(),
                        sp.GetRequiredService<ServerStatusRecorder>(),
                        sp.GetRequiredService<ICrossProcessLock>()));

                // Icon preview. The MTD reader, the MEG and DAT builders and the localisation key
                // checks all resolve PG.Commons' CRC-32 service, and since PG.Commons 5 no library
                // registers it: the host does. Registration order is irrelevant to resolution.
                services.AddPetroglyphHashing();
                services.SupportMTD();
                services.AddSingleton<IconPackLoader>(sp =>
                    new IconPackLoader(
                        sp.GetRequiredService<IHttpClientFactory>().CreateClient(nameof(IconPackLoader)),
                        sp.GetRequiredService<BaselineLocationResolver>(),
                        sp.GetRequiredService<IFileHelper>(),
                        sp.GetRequiredService<ILogger<IconPackLoader>>(),
                        sp.GetRequiredService<ServerStatusRecorder>(),
                        sp.GetRequiredService<ICrossProcessLock>()));
                services.AddSingleton<IIconCatalogProvider, IconCatalogProvider>();
                services.AddSingleton<ICacheStatisticsSource>(sp =>
                    (ICacheStatisticsSource)sp.GetRequiredService<IIconCatalogProvider>());
                // Same instance behind both contracts: the Xml diagnostics pipeline consumes the
                // Core-side interface, which is how it stays unaware of the server's icon catalog.
                services.AddSingleton<IIconRepackStatusProvider>(sp =>
                    sp.GetRequiredService<IIconCatalogProvider>());

                // One place that answers "the icon catalog for the workspace I have open". Three
                // features wanted it and each had grown its own copy; one of those copies carried
                // a DI bug that made every project-configured icon path fall back silently.
                services.AddSingleton<IWorkspaceIconCatalog, WorkspaceIconCatalog>();

                // "Is this texture packed into a mega texture?", for the XML diagnostics. Same
                // Core-side seam as the two above, and a thin adapter over the catalog itself so the
                // editor and the preview can never disagree about whether a piece of art exists.
                services.AddSingleton<IIconNameIndex, IconCatalogNameIndex>();

                // "Where is this name defined?", for panels that hold a name and nothing else - a
                // webview row has no document and no offset, so textDocument/definition cannot
                // answer it. Ungated: this was the story editor's private lookup until the preview's
                // ability rows needed the same jump.
                services.AddSingleton<IDefinitionLocator, DefinitionLocator>();

                services.AddSingleton<IShipNameCatalogProvider, ShipNameCatalogProvider>();

                // Model preview asset resolution. SupportMEG sits alongside SupportMTD above and
                // resolves the same CRC-32 service registered there.
                // The archive set is lazy, so a workspace with no game directory configured pays
                // nothing for this registration.
                services.SupportMEG();
                services.AddSingleton<IMegArchiveSet, MegArchiveSet>();
                // What the workspace's own archives HOLD, for the asset catalog. Read once at
                // startup, unlike the archive set, which reads bytes on demand.
                services.AddSingleton<IMegEntryReader, MegEntryReader>();
                // The icon names a project's own mega texture lists, for the asset catalog (#498).
                services.AddSingleton<IMegaTextureNames, MtdMegaTextureNames>();
                // Which archives the game loads and in which order, for both of the above.
                services.AddSingleton<MegArchiveLoadOrder>();
                services.AddSingleton<IGameAssetResolver, GameAssetResolver>();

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

                // The textures a model names inside itself, for the XML diagnostics. Registered
                // behind the Core-side contract as well, the same way the icon catalog is: that is
                // how the Xml project consumes it without ever referencing the asset layer it
                // cannot depend on.
                services.AddSingleton<ModelTextureIndex>();
                services.AddSingleton<ICacheStatisticsSource>(sp => sp.GetRequiredService<ModelTextureIndex>());
                services.AddSingleton<IModelTextureIndex>(sp =>
                    sp.GetRequiredService<ModelTextureIndex>());
                services.AddSingleton<IAssetFileCache>(sp => sp.GetRequiredService<ModelTextureIndex>());

                // The bone names an animation clip carries, for the animation override check; behind the
                // Core-side contract for the same reason.
                services.AddSingleton<AnimationTrackIndex>();
                services.AddSingleton<ICacheStatisticsSource>(sp => sp.GetRequiredService<AnimationTrackIndex>());
                services.AddSingleton<IAnimationTrackIndex>(sp => sp.GetRequiredService<AnimationTrackIndex>());
                services.AddSingleton<IAssetFileCache>(sp => sp.GetRequiredService<AnimationTrackIndex>());

                // The game the loaded project targets, for the rules the two executables answer
                // differently. Read through the reload service on each use and resolved lazily: the
                // reload service reaches the indexer, which reaches the diagnostics publisher.
                services.AddSingleton<ITargetGameSource>(sp =>
                    new ProjectTargetGameSource(sp.GetRequiredService<IModProjectReloadService>));

                // Assembles a unit from its XML. Holds no index: every build captures one snapshot
                // and passes it down, so a re-index mid-build cannot mix two into one scene, and a
                // single instance never answers from a stale one.
                services.AddSingleton<PreviewSceneBuilder>();
                services.AddSingleton<ShaderSourceResolver>();

                services.AddHttpClient(nameof(HttpSchemaProvider));
                services.AddHttpClient(nameof(SchemaReleaseResolver));
                services.AddHttpClient(nameof(BaselineLoader));
                services.AddHttpClient(nameof(IconPackLoader));
                services.AddHttpClient("LuaSchema");

                services.AddLuaLanguageServices();
                services.AddXmlLanguageServices();
                services.SupportLocalisationBaseline();
                // The engine's object name hash, which the index keeps game objects by and the XML
                // diagnostics find collisions with. It is PG.Commons' CRC-32, which only the host
                // references; one cache in front of it means each name is hashed once.
                services.AddSingleton<IObjectNameHash>(sp => new CachedObjectNameHash(
                    new EngineObjectNameHash(sp.GetRequiredService<ICrc32HashingService>())));
                services.AddSingleton<LocalisationProjectRegistry>();
                services.AddSingleton<ILocalisationProjectRegistry>(sp =>
                    sp.GetRequiredService<LocalisationProjectRegistry>());
                services.AddSingleton<LocalisationLayerRegistry>();
                services.AddSingleton<ILocalisationLayerRegistry>(sp =>
                    sp.GetRequiredService<LocalisationLayerRegistry>());
                services.AddSingleton<ILocalisationLoader, LocalisationLoader>();
                services.AddSingleton<ILocalisationRowReader, LocalisationRowReader>();
                services.AddSingleton<ILocalisationDocumentEditor, LocalisationDocumentEditor>();
                services.AddSingleton<LocalisationIndexChangedNotifier>(sp =>
                    new LocalisationIndexChangedNotifier(
                        sp.GetRequiredService<IGameIndexService>(),
                        sp.GetRequiredService<IStartupGate>(),
                        method => sp.GetRequiredService<ILanguageServerFacade>().SendNotification(method),
                        sp.GetRequiredService<ILogger<LocalisationIndexChangedNotifier>>()));

                // Tells an open model preview the tree it was built from has moved on. Same shape
                // as the notifier above; see PreviewSceneChangeNotifier for why it is driven by the
                // index rather than off a watcher in the client.
                services.AddSingleton<PreviewSceneChangeNotifier>(sp =>
                    new PreviewSceneChangeNotifier(
                        sp.GetRequiredService<IGameIndexService>(),
                        sp.GetRequiredService<IStartupGate>(),
                        method => sp.GetRequiredService<ILanguageServerFacade>().SendNotification(method),
                        sp.GetRequiredService<ILogger<PreviewSceneChangeNotifier>>()));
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

                // GameHoverHandler hands a request to the first of these that handles the document.
                // Registered as the provider interface only so DryIoc does not see them as competing
                // IHoverHandler registrations - see the router-vs-dual-registration note above
                // .WithHandler<>().
                services.AddSingleton<IHoverProvider, XmlHoverHandler>();
                services.AddSingleton<IHoverProvider, LuaHoverHandler>();

                // GameRenameHandler and GamePrepareRenameHandler route the same way. Same reason.
                services.AddSingleton<IRenameProvider, XmlRenameHandler>();
                services.AddSingleton<IRenameProvider, LuaRenameHandler>();
            })
            .OnInitialize(async (server, request, _) =>
            {
                // Keep this cheap: just load configuration and respond with capabilities so the
                // client sees the server "ready" immediately. All heavy work (schema, baseline,
                // indexing) runs in the StartupPipeline launched from OnInitialized, while the
                // StartupGate buffers any client notifications that arrive in the meantime.
                var logger = server.Services.GetRequiredService<ILogger<LspConfigurationProvider>>();

                // What the client sent is worked out for the log only, so only when it is written.
                if (logger.IsEnabled(LogLevel.Information))
                {
                    logger.LogInformation("[initialize] RootUri={RootUri} RootPath={RootPath}",
                        request.RootUri, request.RootPath);
                    logger.LogInformation("[initialize] WorkspaceFolders={Folders}",
                        request.WorkspaceFolders is null
                            ? "<null>"
                            : string.Join(", ", request.WorkspaceFolders.Select(f => f.Uri.ToString())));
                    logger.LogInformation("[initialize] InitializationOptions={Options}",
                        JsonConvert.SerializeObject(request.InitializationOptions, Formatting.None));
                }

                var configProvider = server.Services.GetRequiredService<ILspConfigurationProvider>();
                configProvider.LoadFrom(request.InitializationOptions);
                if (logger.IsEnabled(LogLevel.Information))
                    logger.LogInformation("Loaded configuration: {@Config}", configProvider.Current);

                // When formatting is registered is the client's choice. Registered here, a handler is
                // in the initialize result - right for a client taking it statically, but one asking for dynamic
                // registration is then sent the registration TWICE under one id (measured), and
                // VS Code offers two formatters. So a dynamic client gets it once the server has
                // started, after the library's own registration batch.
                var textDocument = request.Capabilities?.TextDocument;
                var documentLate = textDocument?.Formatting.Value?.DynamicRegistration == true;
                var rangeLate = textDocument?.RangeFormatting.Value?.DynamicRegistration == true;
                RegisterFormatting(server, !documentLate, !rangeLate);
                formattingAfterStart = (documentLate, rangeLate);

                await Task.CompletedTask;
            })
            .OnInitialized(async (server, request, response, ct) =>
            {
                var initLogger = server.Services.GetRequiredService<ILogger<LspConfigurationProvider>>();
                var config = server.Services.GetRequiredService<ILspConfigurationProvider>();

                // One server per open project: a workspace folder coming or going is the client's
                // business (it starts or stops servers), not a notification this server can act on.
                // The library advertises the capability by default with nothing behind it, and the
                // client then sends notifications that are dropped. Say what is true.
                response.Capabilities.Workspace ??= new WorkspaceServerCapabilities();
                response.Capabilities.Workspace.WorkspaceFolders =
                    new DidChangeWorkspaceFolderRegistrationOptions.StaticOptions
                    {
                        Supported = false,
                        ChangeNotifications = false
                    };

                // One completion capability for XML and Lua: the library puts one handler's options
                // there, a different one per start (#489, see CompletionTriggers). Only the static
                // capability is corrected; a dynamic registration carries each handler's own selector.
                if (response.Capabilities.CompletionProvider is not null)
                    response.Capabilities.CompletionProvider =
                        CompletionTriggers.Merge([XmlCompletionHandler.Options, LuaCompletionHandler.Options]);

                var scanRoots = ComputeScanRoots(request, config.Current);

                // Log whether a .pgproj was found under the scan roots - useful startup breadcrumb only.
                // Not authoritative: the real resolution (with a user-facing notification on failure,
                // e.g. multiple .pgproj files found) happens moments later via
                // ProjectConfigurationResolver inside the Task.Run below, so any exception here
                // (detector.TryFind can throw) must not crash this handler before that ever runs.
                var detector = server.Services.GetRequiredService<IModProjectDetector>();
                var hasPgproj = false;
                string? pgprojPath = null;
                try
                {
                    hasPgproj = detector.TryFind(scanRoots, out pgprojPath);
                }
                catch (Exception ex)
                {
                    initLogger.LogWarning(ex, "Could not determine .pgproj presence for the startup breadcrumb log");
                }

                if (initLogger.IsEnabled(LogLevel.Information))
                    initLogger.LogInformation(
                        "[initialized] scanRoots={Roots} | .pgproj present={Found} path={Path}",
                        string.Join(", ", scanRoots), hasPgproj, pgprojPath ?? "<none>");

                // Heavy startup runs on a background task while the StartupGate buffers any client
                // notifications that arrive in the meantime. The gate is opened (draining the
                // buffer in order) once the pipeline finishes, and the client is told the scan
                // completed. Diagnostics publishers are resolved eagerly so they subscribe to
                // IndexChanged before the index is populated.
                server.Services.GetRequiredService<XmlDiagnosticsPublisher>();
                server.Services.GetRequiredService<LuaDiagnosticsPublisher>();
                server.Services.GetRequiredService<LocalisationIndexChangedNotifier>();
                server.Services.GetRequiredService<StoryGraphChangeNotifier>();
                server.Services.GetRequiredService<PreviewSceneChangeNotifier>();
                server.Services.GetRequiredService<ModBrowserChangeNotifier>();
                // StartupPipeline rather than the same stages written out again here: this copy had
                // already drifted from it - it ran schema and baseline one after the other, skipped
                // progress reporting entirely, and had no place to put the project-migration
                // question, which therefore sat inside the indexing stage and held the gate shut
                // until the user answered it.
                var pipeline = server.Services.GetRequiredService<StartupPipeline>();
                var previewCache = server.Services.GetRequiredService<IPreviewCacheBuilder>();
                _ = Task.Run(async () =>
                    {
                        await pipeline.RunAsync(scanRoots, CancellationToken.None);

                        // Only now: the index is live and the gate is open, so the editor is usable
                        // and nothing the pipeline does is waiting behind this. The build converts
                        // the project's models on a thread of its own, below normal priority, and
                        // does nothing at all for a project it has already built.
                        previewCache.StartUnlessBuilt();
                    },
                    CancellationToken.None);

                await Task.CompletedTask;
            })
            .OnStarted(async (server, _) =>
            {
                // The dynamic half of the formatting registration in OnInitialize.
                RegisterFormatting(server, formattingAfterStart.Document, formattingAfterStart.Range);
                await Task.CompletedTask;
            });
    }

    private static void RegisterFormatting(ILanguageServer server, bool document, bool range)
    {
        if (!document && !range) return;
        server.Register(r =>
        {
            if (document) r.AddHandler<XmlDocumentFormattingHandler>();
            if (range) r.AddHandler<XmlDocumentRangeFormattingHandler>();
        });
    }

    // This process's own directory for the analyzers' configurations and instance folders.
    private static readonly string LuaAnalyzerDirectory = Path.Combine(Path.GetTempPath(), "aetswg-emmylua",
        Environment.ProcessId.ToString(CultureInfo.InvariantCulture));

    private static string? ResolveLuaAnalyzer(IServiceProvider sp)
    {
        var fs = sp.GetRequiredService<IFileSystem>();
        return LuaAnalyzerExecutable.Resolve(AppContext.BaseDirectory, Environment.GetEnvironmentVariable,
            fs.File.Exists);
    }

    // Builds the scan roots: start from protocol-level workspace folders or RootUri, then always
    // add the configured workspaceRoot if not already covered. The extension sends
    // workspaceRoot = the game data directory, which may be a subdirectory of the VS Code
    // workspace root - so it must always be included, not used as a mere fallback.
    private static IReadOnlyList<string> ComputeScanRoots(InitializeParams request, LspConfiguration config)
    {
        var workspaceFolderPaths = request.WorkspaceFolders
            ?.Select(f => f.Uri.GetFileSystemPath())
            .Where(p => !string.IsNullOrEmpty(p))
            .ToList() ?? [];

        return ScanRoots.Compute(
            workspaceFolderPaths,
            request.RootUri?.GetFileSystemPath(),
            config.WorkspaceRoot,
            !string.IsNullOrEmpty(config.ProjectPath));
    }
}
