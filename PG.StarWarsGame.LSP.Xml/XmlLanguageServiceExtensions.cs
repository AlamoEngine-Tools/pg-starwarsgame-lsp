// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Xml.CodeActions;
using PG.StarWarsGame.LSP.Xml.CodeLens;
using PG.StarWarsGame.LSP.Xml.Commands;
using PG.StarWarsGame.LSP.Xml.Completion.Strategies;
using PG.StarWarsGame.LSP.Xml.Completion;
using PG.StarWarsGame.LSP.Xml.Completion.Providers;
using PG.StarWarsGame.LSP.Xml.HoverStrategies;
using PG.StarWarsGame.LSP.Xml.InlayHints;
using PG.StarWarsGame.LSP.Xml.Util;
using PG.StarWarsGame.LSP.Xml.Validation;
using PG.StarWarsGame.LSP.Xml.Validation.CrossTagRules;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;
using PG.StarWarsGame.LSP.Xml.Variants;

namespace PG.StarWarsGame.LSP.Xml;

public static class XmlLanguageServiceExtensions
{
    public static IServiceCollection AddXmlLanguageServices(this IServiceCollection services)
    {
        services.AddSingleton<XmlDiagnosticsPublisher>();
        services.AddSingleton<IXmlDiagnosticsRevalidator>(sp => sp.GetRequiredService<XmlDiagnosticsPublisher>());
        services.AddSingleton<IXmlFixCache>(sp => sp.GetRequiredService<XmlDiagnosticsPublisher>());
        services.AddSingleton<IXmlDiagnosticsCollector>(sp => sp.GetRequiredService<XmlDiagnosticsPublisher>());
        services.AddSingleton<IDiagnosticsRepublisher>(sp => sp.GetRequiredService<XmlDiagnosticsPublisher>());
        services.AddSingleton<ICacheStatisticsSource>(sp => sp.GetRequiredService<XmlDiagnosticsPublisher>());
        services.AddSingleton<RevalidateWorkspaceCommandHandler>();
        services.AddSingleton<RevalidateDocumentCommandHandler>();

        // Handler registry
        services.AddSingleton<IXmlDiagnosticsHandlerRegistry, XmlDiagnosticsHandlerRegistry>();

        // XmlTagValueFact handlers (format validators)
        services.AddSingleton<IXmlDiagnosticsHandler, DeprecatedTagHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, ContextNameListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, DamageNonzeroHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, NonNegativeValueHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, PositiveValueHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, BonusPercentageHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AngleDegreesHalfTurnHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AngleDegreesFullTurnHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, NegativeFractionHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, FractionBelowOneHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, BelowOneHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, MissingRequiredTagHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, ControlPointCurveHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, TagComparisonHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, Audio3dProviderNameHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AudioParamIntHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AudioFileFormatHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, BooleanValueHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, MapFileFormatHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, ModelFileFormatHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, TextureFileFormatHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, CableRenderModeHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, DynamicEnumValueHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, FloatListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, FloatValueHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, FloatVector2Handler>();
        services.AddSingleton<IXmlDiagnosticsHandler, FloatVector3Handler>();
        services.AddSingleton<IXmlDiagnosticsHandler, FloatVector3ListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, FloatVector4Handler>();
        services.AddSingleton<IXmlDiagnosticsHandler, UintHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, IntListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, IntValueHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, NormalizedFloatHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, PositionLabelHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, PrerequisiteExpressionHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, DisallowedOrOperatorHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, ProjectileCategoryHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, NameReferenceHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, TypeReferenceHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, FactionReferenceHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, SFXEventReferenceHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, SpeechEventReferenceHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, MusicEventReferenceHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, SfxEventHudReferenceHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, WeatherSfxEventLoopHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, WeatherSfxEventIntermittentHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, SfxEventPerWeatherMapHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AmbientSfxEventIntermittentHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AbilityDefinitionSubObjectListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, GuiActivatedAbilityDefinitionSubObjectListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, NameReferenceListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, TypeReferenceListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, ConditionalSfxEventHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, DeathCloneSpecHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, HardPointTypeToTextureMapHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, LocalisationToTextureMapHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AbilitySfxMapHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, HardPointSfxMapHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AbilityModMultiplierHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AbilityModFlagHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, MovieFrameTriggerHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, CommandBarPropertyHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, PerFactionValueHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, PerFactionPlanetHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, PerFactionIntMapHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, ForceDeploymentListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, VictoryConditionListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, UnitSpawnTableHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, UnitSpawnProbabilityTableHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, TupleListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, TupleSlotEnumHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, TupleSlotAssetHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, ListMapHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, ConditionalSpeechEventHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, FloatTupleListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, IntFloatTupleListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, InaccuracyMapHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, PlanetModeExclusionListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, DamageToArmorModHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, RgbaValueHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, ShaderVersionHexHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, SfxCountHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, SfxPercentageHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, ShipClassTypeHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, UvSlotIndexHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, VendorIdHexHandler>();

        // XmlStructureFact handler (well-formedness)
        services.AddSingleton<IXmlDiagnosticsHandler, XmlStructureHandler>();

        // XmlUnregisteredFileFact handler (nothing reaches this file)
        services.AddSingleton<IXmlDiagnosticsHandler, UnregisteredXmlFileHandler>();

        // XmlDuplicateTagFact + XmlEmptyRepeatedTagFact + XmlNotesFact handlers (document-level)
        services.AddSingleton<IXmlDiagnosticsHandler, XmlDuplicateTagHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, XmlEmptyRepeatedTagHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, XmlNotesHandler>();

        // XmlSymbolFact + XmlReferenceFact handlers (index-level)
        services.AddSingleton<IXmlDiagnosticsHandler, DuplicateDefinitionHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, NameCrcCollisionHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, UnnamedObjectHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, UnknownTagHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, CaseSensitiveTagHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, VariantBaseUnresolvedHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, VariantChainTooDeepHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, VariantTagNotSupportedHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AtLeastNegativeOneHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AtLeastOneSecondHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, FireConeDegreesHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, RespawnTimeListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, EngineTextLimitHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, BooleanGatedRequirementHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, EitherOrRequirementHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AutomaticDespawnHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, OwnerIncomeShareHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, IncomeSplitConflictHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, SystemSpyDurationHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, GrenadeProjectileHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AllowedValuesHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, ProjectileCategoryListHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, UnresolvedReferenceHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, TypeMismatchHandler>();

        // Localisation handlers
        services.AddSingleton<IXmlDiagnosticsHandler, LocalisationKeyExistenceHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, LocalisationKeyListExistenceHandler>();

        // Asset-file existence handlers (shared asset-file catalog)
        services.AddSingleton<IXmlDiagnosticsHandler, TextureFileExistenceHandler>();

        // The textures a model names INSIDE itself. Needs an IModelTextureIndex from the host to do
        // anything at all - see the handler.
        services.AddSingleton<IXmlDiagnosticsHandler, ModelTextureExistenceHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, IconAwaitingRepackHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, ModelFileExistenceHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, LuaScriptReferenceHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AudioFileExistenceHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, MapFileExistenceHandler>();

        // Story handlers
        services.AddSingleton<IXmlDiagnosticsHandler, DeprecatedEventTypeHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, EventTypeNotesHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, StoryParamRequiredHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, StoryParamNotesHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, StoryParamValueNotesHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, StoryParamValueHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, StoryParamEnumHandler>();
        // Story param object references (Planet, GameObjectType, ...) are validated by the generic
        // reference pipeline - the story symbol collector emits GameReferences for them.
        services.AddSingleton<IXmlDiagnosticsHandler, StoryParamUnknownSlotHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, StoryDialogReferenceHandler>();

        // Cross-tag validation handler
        services.AddSingleton<IXmlDiagnosticsHandler, DamageAbsorbsNothingHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, SpecialWeaponBehaviorHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, SpecialWeaponIndexHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, VehicleThiefCloneHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, SquadronOffsetsMismatchHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, CampaignStoryAttachmentHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, HardpointMissingAttachmentBoneHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, HardpointBoneNotOnModelHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, HardpointUnhittableHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, HardpointModelBonesUnavailableHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, DamageStageNotOnModelHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, HardpointAbilityNotOnOwnerHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, HardpointModeRowWithoutAbilityHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, HardpointNeverFiresHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, CloakHidesNothingHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, CloakShowsNoShellHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, ForceCloakKeepsAttachedModelHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, CloakKeepsPartsHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, IonEffectsNeverHiddenHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, LandDamageTableMismatchHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, FiresForwardHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AttackDistanceBeyondHardpointRangeHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, HullFiringArcHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, DeathAnimationClipHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, AnimationOverrideHandler>();

        // Shared parse source: one HAP parse per (document, content) reused by indexing,
        // diagnostics, and every request handler. Capacity from ServerOptions.ParseCacheCapacity.
        services.AddSingleton<IXmlParseCache>(sp => new XmlParseCache(
            sp.GetRequiredService<IDocumentTextSource>(),
            sp.GetRequiredService<ServerOptions>().ParseCacheCapacity,
            sp.GetRequiredService<ILogger<XmlParseCache>>()));
        services.AddSingleton<ICacheStatisticsSource>(sp =>
            (ICacheStatisticsSource)sp.GetRequiredService<IXmlParseCache>());

        // Fact producers
        services.AddSingleton<IXmlStructuralValidator, XmlStructuralValidator>();
        services.AddSingleton<IXmlCrossTagRule, DamageAbsorbRule>();
        services.AddSingleton<IXmlCrossTagRule, SquadronOffsetsRule>();
        services.AddSingleton<IXmlCrossTagRule, LandDamageTableRule>();
        services.AddSingleton<IXmlCrossTagRule, FiresForwardRule>();
        services.AddSingleton<IXmlCrossTagRule, AttackDistanceRule>();
        services.AddSingleton<IXmlCrossTagRule, HullFiringArcRule>();
        services.AddSingleton<IXmlCrossTagRule, DeathAnimationClipRule>();
        services.AddSingleton<IXmlCrossTagRule, AnimationOverrideRule>();
        services.AddSingleton<IXmlCrossTagRule, HardpointAttachmentBoneRule>();
        services.AddSingleton<IXmlCrossTagRule, CampaignStoryAttachmentRule>();
        // The engine's "you must specify" asserts, each attributed to its owning class by the xref
        // to the message string rather than by where our schema declares the tag - Bomb_Type is
        // declared on three ability types and demanded by one.
        services.AddSingleton<IXmlCrossTagRule, LeechShieldsRequiredTagsRule>();
        services.AddSingleton<IXmlCrossTagRule, DemolitionBombTypeRule>();
        services.AddSingleton<IXmlCrossTagRule, ArcSweepAttackAnimationRule>();
        services.AddSingleton<IXmlCrossTagRule, GenericAttackAnimationRule>();
        services.AddSingleton<IXmlCrossTagRule, EatAttackAnimationRule>();
        services.AddSingleton<IXmlCrossTagRule, BountyTargetFactionsRule>();
        services.AddSingleton<IXmlCrossTagRule, GarrisonUpgradeUnitsRule>();
        services.AddSingleton<IXmlCrossTagRule, GrenadeTossAnimationRule>();
        services.AddSingleton<IXmlCrossTagRule, RemoteBombTossAnimationRule>();
        // From the assert seam rather than a message - a weapon hardpoint whose fire cone the
        // engine's own default cannot satisfy. Gated on Type, because the asserts sit behind
        // the is-a-weapon test.
        services.AddSingleton<IXmlCrossTagRule, WeaponHardpointFireConeRule>();
        // The engine's three "set either A or B, otherwise this ability won't do anything" pairs.
        services.AddSingleton<IXmlCrossTagRule, HeroAssassinTargetsRule>();
        services.AddSingleton<IXmlCrossTagRule, BaseDestructionTargetsRule>();
        services.AddSingleton<IXmlCrossTagRule, NeutralizeHeroTargetsRule>();
        // The same shape over lists - an ability applicable to no unit at all. Four messages across
        // nine owning classes, so each rule carries the owners that reference its message.
        services.AddSingleton<IXmlCrossTagRule, CombatBonusApplicableUnitsRule>();
        services.AddSingleton<IXmlCrossTagRule, ForceHealingApplicableUnitsRule>();
        services.AddSingleton<IXmlCrossTagRule, AbsorbBlasterApplicableUnitsRule>();
        services.AddSingleton<IXmlCrossTagRule, AttackAbilityApplicableUnitsRule>();
        services.AddSingleton<IXmlCrossTagRule, RedirectBlasterApplicableUnitsRule>();
        // Stated on the ability base class, so it is scoped by its two tags rather than by element.
        services.AddSingleton<IXmlCrossTagRule, AutomaticAbilityDespawnRule>();
        // The three conditional rules in the engine's load-time validation.
        services.AddSingleton<IXmlCrossTagRule, OwnerIncomeShareRule>();
        services.AddSingleton<IXmlCrossTagRule, SplitFavorsOwnerIgnoredRule>();
        services.AddSingleton<IXmlCrossTagRule, SplitFavorsOwnerVsFullAmountRule>();
        // Opposite bounds on one tag depending on another - see SystemSpyDurationRule.
        services.AddSingleton<IXmlCrossTagRule, SystemSpyDurationRule>();
        services.AddSingleton<IXmlCrossTagRule, DamageRadiusWithinChaseRadiusRule>();
        services.AddSingleton<IXmlCrossTagRule, RespawnTimeOrderRule>();
        // The engine's six "if you set A you must also set B" rules - five on System_Spy_Ability,
        // one on Galactic_Sabotage_Ability. Registered individually so each is suppressible and the
        // registration test can count them like every other rule.
        services.AddSingleton<IXmlCrossTagRule, SeeFleetContentsNeedsNumFleetsRule>();
        services.AddSingleton<IXmlCrossTagRule, SeeMostPowerfulShipNeedsNumFleetsRule>();
        services.AddSingleton<IXmlCrossTagRule, SeeGroundCompanyContentsNeedsNumCompaniesRule>();
        services.AddSingleton<IXmlCrossTagRule, SeeCreditIncomeBreakdownNeedsIncomeRule>();
        services.AddSingleton<IXmlCrossTagRule, SeePoliticalControlBreakdownNeedsControlRule>();
        services.AddSingleton<IXmlCrossTagRule, CreditHaltNeedsDurationRule>();

        // The fact producers, in the order the publisher runs them - which is the order their facts
        // and so their diagnostics come out in (#307). The document's own facts first, then what the
        // index says about it, then the two rules that used to build their diagnostics by hand.
        services.AddSingleton<IXmlFactProducer, XmlDocumentFactProducer>();
        services.AddSingleton<IXmlFactProducer, XmlIndexFactProducer>();
        services.AddSingleton<IXmlFactProducer, XmlVariantFactProducer>();
        services.AddSingleton<IXmlFactProducer, XmlHardpointFactProducer>();
        services.AddSingleton<IXmlFactProducer, XmlDamageStageFactProducer>();
        services.AddSingleton<IXmlFactProducer, XmlCloakFactProducer>();
        services.AddSingleton<IXmlFactProducer, XmlIonStunEffectFactProducer>();
        services.AddSingleton<IXmlFactProducer, StoryFactProducer>();
        services.AddSingleton<IXmlFactProducer, DamageListFactProducer>();
        services.AddSingleton<IXmlDiagnosticsHandler, BuiltInDamageTypeMissingHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, DefaultArmorTypeMissingHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, DamageListOverflowHandler>();

        // Proposal system - add IXmlValueProposalProvider implementations here to register new providers
        services.AddSingleton<IXmlValueProposalProvider, BooleanValueProposalProvider>();
        services.AddSingleton<IXmlValueProposalProvider, DynamicEnumValueProposalProvider>();
        services.AddSingleton<IXmlValueProposalProvider, VictoryConditionProposalProvider>();

        services.AddSingleton<StoryParamValueProposalProvider>();

        // Completion providers - add IXmlCompletionProvider implementations here for index-aware completion
        services.AddSingleton<IXmlCompletionProvider, GameObjectReferenceCompletionProvider>();
        services.AddSingleton<IXmlCompletionProvider, EnumTokenCompletionProvider>();
        services.AddSingleton<IXmlCompletionProvider, LocalisationKeyCompletionProvider>();
        services.AddSingleton<IXmlCompletionProvider, AssetFileCompletionProvider>();

        // boneName completion helper (resolved into BoneNameValueCompletionStrategy via DI)
        services.AddSingleton<BoneNameCompletionHelper>();

        // Tag-name completion strategies - add IXmlTagNameCompletionStrategy implementations here
        services.AddSingleton<IXmlTagNameCompletionStrategy, StoryEventTagNameStrategy>();
        services.AddSingleton<IXmlTagNameCompletionStrategy, StandardTagNameStrategy>();

        // Tag-value completion strategies - add IXmlTagValueCompletionStrategy implementations here
        services.AddSingleton<IXmlTagValueCompletionStrategy, StoryParamValueCompletionStrategy>();
        services.AddSingleton<IXmlTagValueCompletionStrategy, BoneNameValueCompletionStrategy>();
        services.AddSingleton<IXmlTagValueCompletionStrategy, StandardValueCompletionStrategy>();
        services.AddSingleton<IXmlTagValueCompletionStrategy, TupleValueCompletionStrategy>();

        // Code action providers - add IXmlCodeActionProvider implementations here to register new providers
        services.AddSingleton<IXmlCodeActionProvider, FixSuggestionCodeActionProvider>();
        // The engine's own correction, where it edits a tag other than the one reported.
        services.AddSingleton<IXmlCodeActionProvider, EngineRepairCodeActionProvider>();
        services.AddSingleton<IXmlCodeActionProvider, CreateLocKeyCodeActionProvider>();
        services.AddSingleton<IXmlCodeActionProvider, SquadronSyncCodeActionProvider>();
        services.AddSingleton<IXmlCodeActionProvider, RemoveRedundantOverrideCodeActionProvider>();
        services.AddSingleton<IXmlCodeActionProvider, RemoveEarlierDuplicatesCodeActionProvider>();
        services.AddSingleton<IXmlCodeActionProvider, XmlStructureRepairCodeActionProvider>();
        services.AddSingleton<IXmlCodeActionProvider, SuppressDiagnosticCodeActionProvider>();
        // Actions on what is under the cursor, with no diagnostic behind them.
        services.AddSingleton<IXmlCursorCodeActionProvider, PreviewModelCodeActionProvider>();

        // Hover strategies - add IXmlHoverStrategy implementations here to register new strategies
        services.AddSingleton<IXmlHoverStrategy, ReferenceHoverStrategy>();
        // After the reference hover, which already answers for object-typed tuple items.
        services.AddSingleton<IXmlHoverStrategy, TupleSlotHoverStrategy>();
        services.AddSingleton<IXmlHoverStrategy, AssetHoverStrategy>();
        services.AddSingleton<IXmlHoverStrategy, TagNameHoverStrategy>();

        // Code lens providers - add IXmlCodeLensProvider implementations here to register new providers
        services.AddSingleton<IXmlCodeLensProvider, ReferencesCodeLensProvider>();
        services.AddSingleton<IXmlCodeLensProvider, VariantCodeLensProvider>();
        services.AddSingleton<IXmlCodeLensProvider, OverrideCodeLensProvider>();
        services.AddSingleton<IXmlCodeLensProvider, EncyclopediaCodeLensProvider>();
        services.AddSingleton<IXmlCodeLensProvider, PreviewUnitCodeLensProvider>();

        // Inlay hint providers - add IXmlInlayHintProvider implementations here to register new providers.
        // THE ORDER IS WHAT THE READER SEES: every provider answers every tag, and the hints of one line
        // reach the editor in this order, which draws them in it and cuts them off past a length
        // (editor.inlayHints.maximumLength, 43 characters by default). The variant markers are short
        // and go first; a localisation key's text is long and goes after them, so it is the text that
        // is cut, never the marker. The other way round, an Encyclopedia_Text that overrode its base
        // showed its texts and no marker (#136).
        services.AddSingleton<IXmlInlayHintProvider, VariantInlayHintProvider>();
        services.AddSingleton<IXmlInlayHintProvider, VariantOverrideInlayHintProvider>();
        services.AddSingleton<IXmlInlayHintProvider, LocalisationKeySingleValueInlayHintProvider>();
        services.AddSingleton<IXmlInlayHintProvider, LocalisationKeyMultiValueInlayHintProvider>();
        services.AddSingleton<IXmlInlayHintProvider, BoneModelInlayHintProvider>();

        // Variant inheritance (Variant_Of_Existing_Type) - workspace tag source feeds the
        // EffectiveObjectResolver; shadows shipped-game baseline tags.
        services.AddSingleton<IVariantTagSource, WorkspaceVariantTagSource>();
        services.AddSingleton<ICacheStatisticsSource>(sp =>
            (ICacheStatisticsSource)sp.GetRequiredService<IVariantTagSource>());
        services.AddSingleton<IXmlDiagnosticsHandler, VariantCycleHandler>();
        // Deprecated but still registered - see the handler for why. Warnings are errors in this
        // project, so the obsolete reference is suppressed here rather than at every call site.
#pragma warning disable CS0618
        services.AddSingleton<IXmlDiagnosticsHandler, VariantIgnoredOverrideHandler>();
#pragma warning restore CS0618
        services.AddSingleton<IXmlDiagnosticsHandler, VariantRedundantOverrideHandler>();
        services.AddSingleton<IXmlDiagnosticsHandler, VariantAdditiveMergeHandler>();

        // Layer-shadow and cross-type shadow warnings

        return services;
    }
}