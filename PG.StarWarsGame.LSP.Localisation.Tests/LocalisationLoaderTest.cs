// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.Files.DAT.Services;
using PG.StarWarsGame.Localisation.Baseline;
using PG.StarWarsGame.Localisation.Data;
using PG.StarWarsGame.Localisation.IO.Dat;
using PG.StarWarsGame.Localisation.Languages;
using PG.StarWarsGame.Localisation.Services;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Project;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Localisation.Tests;

public sealed class LocalisationLoaderTest
{
    // ── helpers ──────────────────────────────────────────────────────────────

    private const string BilingualCsvPath = "/mod/text/my_text.csv";

    public static TheoryData<string> Setups => new(ProjectSetup.Names);
    // ── LocalisationConfig defaults ──────────────────────────────────────────

    [Fact]
    public void LocalisationConfig_Default_ResourceTypeIsCsv()
    {
        Assert.Equal("Csv", new LocalisationConfig().ResourceType);
    }

    [Fact]
    public void LocalisationConfig_Default_SourcePathsIsEmpty()
    {
        Assert.Empty(new LocalisationConfig().SourcePaths);
    }

    [Fact]
    public void LspConfiguration_Default_HasLocalisationConfig()
    {
        Assert.NotNull(new LspConfiguration().Localisation);
    }

    [Fact]
    public void LocalisationConfig_Default_LanguageIsEnglish()
    {
        Assert.Equal("ENGLISH", new LocalisationConfig().Language);
    }

    // ── game language vs. the LSP's own locale ───────────────────────────────

    /// <summary>
    ///     The game translation language comes from <see cref="LocalisationConfig.Language" />.
    /// </summary>
    [Fact]
    public async Task LoadAsync_ConfiguredLanguageIsGerman_IndexResolvesTheGermanValue()
    {
        var (loader, indexService) = BuildBilingualLoader(
            new LspConfiguration
            {
                Localisation = new LocalisationConfig
                {
                    ResourceType = "Csv",
                    Language = "GERMAN",
                    SourcePaths = [BilingualCsvPath]
                }
            });

        await loader.LoadAsync(WorkspaceConfiguration.Empty, CancellationToken.None);

        Assert.Equal("X-Fluegler", indexService.Current.Localisation.GetValue("TEXT_MY_UNIT_NAME"));
    }

    /// <summary>
    ///     Regression guard for the category error this replaced: <c>LspConfiguration.Locale</c> is the
    ///     language the LSP writes its OWN hover text and diagnostics in (ISO 639-1, keyed against the
    ///     schema's per-locale Notes). It must never decide which game translation resolves - wiring the
    ///     two together would make switching the documentation language silently change the string table.
    /// </summary>
    [Fact]
    public async Task LoadAsync_LocaleIsGermanButLanguageIsNot_IndexStillResolvesEnglish()
    {
        var (loader, indexService) = BuildBilingualLoader(
            new LspConfiguration
            {
                Locale = "de",
                Localisation = new LocalisationConfig
                {
                    ResourceType = "Csv",
                    SourcePaths = [BilingualCsvPath]
                }
            });

        await loader.LoadAsync(WorkspaceConfiguration.Empty, CancellationToken.None);

        Assert.Equal("X-Wing Fighter", indexService.Current.Localisation.GetValue("TEXT_MY_UNIT_NAME"));
    }

    /// <summary>An identifier the language service cannot resolve falls back to the default language.</summary>
    [Fact]
    public async Task LoadAsync_LanguageIsUnresolvable_FallsBackToTheDefaultLanguage()
    {
        var (loader, indexService) = BuildBilingualLoader(
            new LspConfiguration
            {
                Localisation = new LocalisationConfig
                {
                    ResourceType = "Csv",
                    Language = "KLINGON",
                    SourcePaths = [BilingualCsvPath]
                }
            });

        await loader.LoadAsync(WorkspaceConfiguration.Empty, CancellationToken.None);

        Assert.Equal("X-Wing Fighter", indexService.Current.Localisation.GetValue("TEXT_MY_UNIT_NAME"));
    }

    // ── LocalisationLoader ───────────────────────────────────────────────────

    // ── the project's game ───────────────────────────────────────────────────

    // The base game ships no expansion text: a key only the expansion's master text holds is
    // unknown to an EaW project.
    [Fact]
    public async Task LoadAsync_EawProject_DoesNotResolveAnExpansionOnlyKey()
    {
        var expansionOnly = ExpansionOnlyKey();
        var (loader, indexService, _, _) = BuildLoader(new MockFileSystem(),
            new LspConfiguration { Localisation = new LocalisationConfig { ResourceType = "Csv" } });

        await loader.LoadAsync(WorkspaceConfiguration.Empty with { Game = TargetGame.EAW }, CancellationToken.None);

        Assert.False(indexService.Current.Localisation.ContainsKey(expansionOnly));
    }

    [Fact]
    public async Task LoadAsync_FocProject_ResolvesAnExpansionOnlyKey()
    {
        var expansionOnly = ExpansionOnlyKey();
        var (loader, indexService, _, _) = BuildLoader(new MockFileSystem(),
            new LspConfiguration { Localisation = new LocalisationConfig { ResourceType = "Csv" } });

        await loader.LoadAsync(WorkspaceConfiguration.Empty with { Game = TargetGame.FOC }, CancellationToken.None);

        Assert.True(indexService.Current.Localisation.ContainsKey(expansionOnly));
    }

    /// <summary>A key the shipped expansion's master text holds and the base game's does not.</summary>
    private static string ExpansionOnlyKey()
    {
        var sp = BuildDatFixtureServiceProvider(new MockFileSystem());
        var provider = sp.GetRequiredService<IBaselineTranslationProvider>();
        var language = sp.GetRequiredService<ILanguageService>().Default;
        var baseGame = provider.GetMasterText(GameContext.EaW, language).Select(e => e.Key)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        return provider.GetMasterText(GameContext.FoC, language).Select(e => e.Key).First(k => !baseGame.Contains(k));
    }

    [Fact]
    public async Task LoadAsync_CsvFileAtExplicitSourcePath_WorkspaceKeyAppearsInIndex()
    {
        const string csvPath = "/mod/text/my_text.csv";
        const string csvContent = "key,ENGLISH\nTEXT_MY_UNIT_NAME,X-Wing Fighter";

        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [csvPath] = new(csvContent)
        });

        var config = new LspConfiguration
        {
            Localisation = new LocalisationConfig
            {
                ResourceType = "Csv",
                SourcePaths = [csvPath]
            }
        };

        var (loader, indexService, _, _) = BuildLoader(fs, config);
        await loader.LoadAsync(WorkspaceConfiguration.Empty, CancellationToken.None);

        Assert.True(indexService.Current.Localisation.ContainsKey("TEXT_MY_UNIT_NAME"));
    }

    [Fact]
    public async Task LoadAsync_NoLocalisationFilesFound_DoesNotThrowAndIndexIsNonNull()
    {
        var config = new LspConfiguration
        {
            Localisation = new LocalisationConfig { ResourceType = "Csv" }
        };

        var (loader, indexService, _, _) = BuildLoader(new MockFileSystem(), config);
        await loader.LoadAsync(WorkspaceConfiguration.Empty, CancellationToken.None);

        Assert.NotNull(indexService.Current.Localisation);
    }

    [Fact]
    public async Task LoadAsync_MalformedCsvFile_DoesNotThrow()
    {
        const string csvPath = "/mod/text/bad.csv";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [csvPath] = new("this is not valid csv at all\x00\x01\x02")
        });

        var config = new LspConfiguration
        {
            Localisation = new LocalisationConfig
            {
                ResourceType = "Csv",
                SourcePaths = [csvPath]
            }
        };

        var (loader, _, _, _) = BuildLoader(fs, config);
        var ex = await Record.ExceptionAsync(() =>
            loader.LoadAsync(WorkspaceConfiguration.Empty, CancellationToken.None));

        Assert.Null(ex);
    }

    [Fact]
    public async Task LoadAsync_MultipleCsvFiles_AllKeysAppearInIndex()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            ["/mod/text/a.csv"] = new("key,ENGLISH\nKEY_A,Value A"),
            ["/mod/text/b.csv"] = new("key,ENGLISH\nKEY_B,Value B")
        });

        var config = new LspConfiguration
        {
            Localisation = new LocalisationConfig
            {
                ResourceType = "Csv",
                SourcePaths = ["/mod/text/a.csv", "/mod/text/b.csv"]
            }
        };

        var (loader, indexService, _, _) = BuildLoader(fs, config);
        await loader.LoadAsync(WorkspaceConfiguration.Empty, CancellationToken.None);

        Assert.True(indexService.Current.Localisation.ContainsKey("KEY_A"));
        Assert.True(indexService.Current.Localisation.ContainsKey("KEY_B"));
    }

    [Fact]
    public async Task LoadAsync_TextRootsPopulated_UsesTextRootsAndResourceType()
    {
        // pgproj mode: TextRoots + TextResourceType replace SourcePaths / locConfig.ResourceType.
        const string csvPath = "/mod/text/localisation.csv";
        const string csvContent = "key,ENGLISH\nTEXT_PGPROJ_KEY,Hello";

        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [csvPath] = new(csvContent)
        });

        var config = new LspConfiguration
        {
            // User config has no source paths and a different resource type - both must be ignored.
            Localisation = new LocalisationConfig { ResourceType = "Dat", SourcePaths = [] }
        };

        var workspaceConfig = new WorkspaceConfiguration([], [], ["/mod/text"], [], "Csv");

        var (loader, indexService, _, _) = BuildLoader(fs, config);
        await loader.LoadAsync(workspaceConfig, CancellationToken.None);

        Assert.True(indexService.Current.Localisation.ContainsKey("TEXT_PGPROJ_KEY"));
    }

    [Fact]
    public async Task LoadAsync_TextRootsPopulated_NoTextResourceType_FallsBackToUserResourceType()
    {
        // TextRoots set but no TextResourceType -> use locConfig.ResourceType for the extension filter.
        const string csvPath = "/mod/text/localisation.csv";
        const string csvContent = "key,ENGLISH\nTEXT_FALLBACK_TYPE,Hello";

        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [csvPath] = new(csvContent)
        });

        var config = new LspConfiguration
        {
            Localisation = new LocalisationConfig { ResourceType = "Csv" }
        };

        var workspaceConfig = new WorkspaceConfiguration([], [], ["/mod/text"], [], null);

        var (loader, indexService, _, _) = BuildLoader(fs, config);
        await loader.LoadAsync(workspaceConfig, CancellationToken.None);

        Assert.True(indexService.Current.Localisation.ContainsKey("TEXT_FALLBACK_TYPE"));
    }

    [Fact]
    public async Task LoadAsync_TextRootsEmpty_IgnoresTextResourceType_UsesUserConfig()
    {
        // Heuristic mode: TextRoots empty -> user's SourcePaths and ResourceType apply unchanged.
        const string csvPath = "/mod/text/localisation.csv";
        const string csvContent = "key,ENGLISH\nTEXT_HEURISTIC_KEY,Hello";

        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [csvPath] = new(csvContent)
        });

        var config = new LspConfiguration
        {
            Localisation = new LocalisationConfig
            {
                ResourceType = "Csv",
                SourcePaths = [csvPath]
            }
        };

        // TextRoots empty - workspace TextResourceType should be ignored.
        var workspaceConfig = new WorkspaceConfiguration([], [], [], [], "Dat");

        var (loader, indexService, _, _) = BuildLoader(fs, config);
        await loader.LoadAsync(workspaceConfig, CancellationToken.None);

        Assert.True(indexService.Current.Localisation.ContainsKey("TEXT_HEURISTIC_KEY"));
    }

    // A format the loader does not know used to fall back to CSV: the layer's .csv files were listed
    // under the unknown name and read by nothing.
    [Fact]
    public async Task LoadAsync_UnknownResourceType_ListsAndReadsNothingOfThatLayer()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            ["/rev/text/mastertextfile.csv"] = new("key,ENGLISH\nTEXT_UNIT,X-Wing")
        });
        var config = new LspConfiguration { Localisation = new LocalisationConfig { ResourceType = "Csv" } };
        var workspaceConfig = WorkspaceConfiguration.Empty with
        {
            Layers = [new ProjectLayer(1, "Root", [], [], ["/rev/text"], [], "Json")]
        };
        var (loader, indexService, registry, layerRegistry) = BuildLoader(fs, config);

        await loader.LoadAsync(workspaceConfig, CancellationToken.None);

        Assert.Empty(registry.Projects);
        Assert.Empty(layerRegistry.Layers);
        Assert.False(indexService.Current.Localisation.ContainsKey("TEXT_UNIT"));
    }

    // ── layered (project-reference) localisation ─────────────────────────────

    [Fact]
    public async Task LoadAsync_LayeredProjects_DependencyCsvLoaded_EvenWhenRootResourceTypeDiffers()
    {
        // The "missing texts" bug: the dependency ships CSV, the root uses a different type.
        // The dependency's CSV must still be imported (as CSV), not skipped.
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            ["/dep/text/core.csv"] = new("key,ENGLISH\nTEXT_DEP_KEY,From Core")
        });

        var config = new LspConfiguration
        {
            Localisation = new LocalisationConfig { ResourceType = "Csv" }
        };

        var workspaceConfig = WorkspaceConfiguration.Empty with
        {
            Layers =
            [
                new ProjectLayer(0, "Core", [], [], ["/dep/text"], [], "Csv"),
                new ProjectLayer(1, "Root", [], [], ["/rev/text"], [], "Xml")
            ]
        };

        var (loader, indexService, _, _) = BuildLoader(fs, config);
        await loader.LoadAsync(workspaceConfig, CancellationToken.None);

        Assert.True(indexService.Current.Localisation.ContainsKey("TEXT_DEP_KEY"));
    }

    // ── XML resource type ─────────────────────────────────────────────────────

    // The format the EaW text editor writes, and the one its schema describes: no namespace, a
    // capital Key, every translation of a key in one TranslationData.
    [Fact]
    public async Task LoadAsync_XmlResourceType_TheTextEditorsFile_Loads()
    {
        const string xml = """
                           <?xml version="1.0"?>
                           <LocalisationData xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
                             <Localisation Key="TEXT_HOTH">
                               <TranslationData>
                                 <Translation Language="GERMAN"><![CDATA[Angriff auf Hoth]]></Translation>
                                 <Translation Language="ENGLISH"><![CDATA[Assault on Hoth]]></Translation>
                               </TranslationData>
                             </Localisation>
                           </LocalisationData>
                           """;
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            ["/mod/data/text/TranslationManifest.xml"] = new(xml)
        });
        var config = new LspConfiguration { Localisation = new LocalisationConfig { ResourceType = "Xml" } };

        var (loader, indexService, _, _) = BuildLoader(fs, config);
        await loader.LoadAsync(new WorkspaceConfiguration([], [], ["/mod/data/text"], [], "Xml"),
            CancellationToken.None);

        Assert.Equal("Assault on Hoth", indexService.Current.Localisation.GetValue("TEXT_HOTH"));
    }

    // The shape earlier builds wrote: a namespace, a lower-case key, one TranslationData per language.
    [Fact]
    public async Task LoadAsync_XmlResourceType_TheNamespacedFile_Loads()
    {
        const string xml = """
                           <LocalisationData xmlns="urn:alamoenginetools:localisation:v1">
                             <Localisation key="TEXT_HOTH">
                               <TranslationData><Translation Language="ENGLISH">Assault on Hoth</Translation></TranslationData>
                             </Localisation>
                           </LocalisationData>
                           """;
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            ["/mod/data/text/TranslationManifest.xml"] = new(xml)
        });
        var config = new LspConfiguration { Localisation = new LocalisationConfig { ResourceType = "Xml" } };

        var (loader, indexService, _, _) = BuildLoader(fs, config);
        await loader.LoadAsync(new WorkspaceConfiguration([], [], ["/mod/data/text"], [], "Xml"),
            CancellationToken.None);

        Assert.Equal("Assault on Hoth", indexService.Current.Localisation.GetValue("TEXT_HOTH"));
    }

    // Every shape (#280): every layer's text is loaded through its lower-cased text root, and the
    // highest layer's translation of a shared key wins.
    [Theory]
    [MemberData(nameof(Setups))]
    public async Task LoadAsync_InEveryShape_EveryLayersTextLoads_TheHighestLayerWins(string name)
    {
        var setup = ProjectSetup.Named(name);
        var fs = setup.Disk();
        foreach (var layer in setup.Layers)
            fs.AddFile(setup.PathOf(layer.Rank, "Text/MasterTextFile_English.csv"), new MockFileData(
                $"key,ENGLISH\nTEXT_SHARED,{layer.Name}\nTEXT_OF_{layer.Name.ToUpperInvariant()},{layer.Name}"));
        var config = new LspConfiguration { Localisation = new LocalisationConfig { ResourceType = "Csv" } };

        var (loader, indexService, _, _) = BuildLoader(fs, config);
        await loader.LoadAsync(setup.Configuration(), CancellationToken.None);

        Assert.Equal("Mod", indexService.Current.Localisation.GetValue("TEXT_SHARED"));
        foreach (var layer in setup.Layers)
            Assert.True(indexService.Current.Localisation.ContainsKey("TEXT_OF_" + layer.Name.ToUpperInvariant()));
    }

    // ── DAT resource type ─────────────────────────────────────────────────────

    [Fact]
    public async Task LoadAsync_DatResourceType_ImportsRealDatContent()
    {
        var fs = new MockFileSystem();
        var fixtureSp = BuildDatFixtureServiceProvider(fs);
        var english = fixtureSp.GetRequiredService<ILanguageService>().Default;
        WriteDatFixture(fs, fixtureSp, "/mod/text/MasterTextFile_ENGLISH.dat", english,
            "TEXT_DAT_KEY", "Dat Value");

        var config = new LspConfiguration
        {
            Localisation = new LocalisationConfig { ResourceType = "Csv" }
        };
        var workspaceConfig = new WorkspaceConfiguration([], [], ["/mod/text"], [], "Dat");

        var (loader, indexService, _, _) = BuildLoader(fs, config);
        await loader.LoadAsync(workspaceConfig, CancellationToken.None);

        Assert.Equal("Dat Value", indexService.Current.Localisation.GetValue("TEXT_DAT_KEY"));
    }

    [Fact]
    public async Task LoadAsync_DatResourceType_UnresolvableLanguageFileName_SkippedNotFatal()
    {
        var fs = new MockFileSystem();
        var fixtureSp = BuildDatFixtureServiceProvider(fs);
        var english = fixtureSp.GetRequiredService<ILanguageService>().Default;
        WriteDatFixture(fs, fixtureSp, "/mod/text/MasterTextFile_ENGLISH.dat", english,
            "TEXT_GOOD", "Good Value");
        fs.AddFile("/mod/text/MasterTextFile_NOTALANGUAGE.dat", new MockFileData(new byte[] { 9, 9, 9 }));

        var config = new LspConfiguration
        {
            Localisation = new LocalisationConfig { ResourceType = "Csv" }
        };
        var workspaceConfig = new WorkspaceConfiguration([], [], ["/mod/text"], [], "Dat");

        var (loader, indexService, _, _) = BuildLoader(fs, config);
        var ex = await Record.ExceptionAsync(() => loader.LoadAsync(workspaceConfig, CancellationToken.None));

        Assert.Null(ex);
        Assert.Equal("Good Value", indexService.Current.Localisation.GetValue("TEXT_GOOD"));
    }

    // ── registry-population tests ────────────────────────────────────────────

    [Fact]
    public async Task LoadAsync_CsvFileAtExplicitSourcePath_RegistryContainsProject()
    {
        const string csvPath = "/mod/text/my_text.csv";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [csvPath] = new("key,ENGLISH\nTEXT_X,X")
        });
        var config = new LspConfiguration
        {
            Localisation = new LocalisationConfig { ResourceType = "Csv", SourcePaths = [csvPath] }
        };

        var (loader, _, registry, _) = BuildLoader(fs, config);
        await loader.LoadAsync(WorkspaceConfiguration.Empty, CancellationToken.None);

        Assert.Single(registry.Projects);
        Assert.Equal(csvPath, registry.Projects[0].FilePath);
        Assert.Equal("Csv", registry.Projects[0].ResourceType);
    }

    [Fact]
    public async Task LoadAsync_MultipleSourcePaths_RegistryContainsAllProjects()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            ["/mod/text/a.csv"] = new("key,ENGLISH\nKEY_A,A"),
            ["/mod/text/b.csv"] = new("key,ENGLISH\nKEY_B,B")
        });
        var config = new LspConfiguration
        {
            Localisation = new LocalisationConfig
            {
                ResourceType = "Csv",
                SourcePaths = ["/mod/text/a.csv", "/mod/text/b.csv"]
            }
        };

        var (loader, _, registry, _) = BuildLoader(fs, config);
        await loader.LoadAsync(WorkspaceConfiguration.Empty, CancellationToken.None);

        Assert.Equal(2, registry.Projects.Count);
    }

    [Fact]
    public async Task LoadAsync_NoLocalisationFilesFound_RegistryIsEmpty()
    {
        var config = new LspConfiguration
        {
            Localisation = new LocalisationConfig { ResourceType = "Csv" }
        };

        var (loader, _, registry, _) = BuildLoader(new MockFileSystem(), config);
        await loader.LoadAsync(WorkspaceConfiguration.Empty, CancellationToken.None);

        Assert.Empty(registry.Projects);
    }

    [Fact]
    public async Task LoadAsync_TextRootsMode_RegistryContainsDiscoveredFile()
    {
        const string csvPath = "/mod/text/localisation.csv";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [csvPath] = new("key,ENGLISH\nTEXT_PGPROJ_KEY,Hello")
        });
        var config = new LspConfiguration
        {
            Localisation = new LocalisationConfig { ResourceType = "Dat", SourcePaths = [] }
        };
        var workspaceConfig = new WorkspaceConfiguration([], [], ["/mod/text"], [], "Csv");

        var (loader, _, registry, _) = BuildLoader(fs, config);
        await loader.LoadAsync(workspaceConfig, CancellationToken.None);

        Assert.Single(registry.Projects);
        Assert.Equal("localisation.csv", Path.GetFileName(registry.Projects[0].FilePath));
    }

    [Fact]
    public async Task LoadAsync_LayeredProjects_ProjectRegistryEntriesCarryProjectNameAndRank()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            ["/dep/text/core.csv"] = new("key,ENGLISH\nTEXT_DEP_KEY,From Core"),
            ["/rev/text/rev.csv"] = new("key,ENGLISH\nTEXT_ROOT_KEY,From Root")
        });
        var config = new LspConfiguration { Localisation = new LocalisationConfig { ResourceType = "Csv" } };
        var workspaceConfig = WorkspaceConfiguration.Empty with
        {
            Layers =
            [
                new ProjectLayer(0, "Core", [], [], ["/dep/text"], [], "Csv"),
                new ProjectLayer(1, "Root", [], [], ["/rev/text"], [], "Csv")
            ]
        };

        var (loader, _, registry, _) = BuildLoader(fs, config);
        await loader.LoadAsync(workspaceConfig, CancellationToken.None);

        var depProject = Assert.Single(registry.Projects, p => p.ProjectName == "Core");
        Assert.Equal(0, depProject.Rank);
        var rootProject = Assert.Single(registry.Projects, p => p.ProjectName == "Root");
        Assert.Equal(1, rootProject.Rank);
    }

    [Fact]
    public async Task LoadAsync_LayeredProjects_LayerRegistryPopulatedWithOneEntryPerLayer()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            ["/dep/text/core.csv"] = new("key,ENGLISH\nTEXT_DEP_KEY,From Core"),
            ["/rev/text/rev.csv"] = new("key,ENGLISH\nTEXT_ROOT_KEY,From Root")
        });
        var config = new LspConfiguration { Localisation = new LocalisationConfig { ResourceType = "Csv" } };
        var workspaceConfig = WorkspaceConfiguration.Empty with
        {
            Layers =
            [
                new ProjectLayer(0, "Core", [], [], ["/dep/text"], [], "Csv"),
                new ProjectLayer(1, "Root", [], [], ["/rev/text"], [], "Csv")
            ]
        };

        var (loader, _, _, layerRegistry) = BuildLoader(fs, config);
        await loader.LoadAsync(workspaceConfig, CancellationToken.None);

        Assert.Equal(2, layerRegistry.Layers.Count);
        var depEntry = Assert.Single(layerRegistry.Layers, e => e.Layer.Name == "Core");
        Assert.True(depEntry.Database.ContainsKey("TEXT_DEP_KEY"));
        var rootEntry = Assert.Single(layerRegistry.Layers, e => e.Layer.Name == "Root");
        Assert.True(rootEntry.Database.ContainsKey("TEXT_ROOT_KEY"));
    }

    // ── credits classification ───────────────────────────────────────────────

    private static (MockFileSystem Fs, LspConfiguration Config) CreditsFixture()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            ["/rev/text/MasterTextFile.csv"] = new("key,ENGLISH\nTEXT_UNIT,X-Wing"),
            ["/rev/text/creditstext.csv"] = new("key,ENGLISH\nCREDIT_LEAD,Lead Designer")
        });
        return (fs, new LspConfiguration { Localisation = new LocalisationConfig { ResourceType = "Csv" } });
    }

    private static WorkspaceConfiguration CreditsWorkspace(LocalisationCreditsSettings? credits = null)
    {
        return WorkspaceConfiguration.Empty with
        {
            Layers = [new ProjectLayer(1, "Root", [], [], ["/rev/text"], [], "Csv") { Credits = credits }]
        };
    }

    [Fact]
    public async Task LoadAsync_ClassifiesEachFileIntoTheRegistry()
    {
        var (fs, config) = CreditsFixture();
        var (loader, _, registry, _) = BuildLoader(fs, config);

        await loader.LoadAsync(CreditsWorkspace(), CancellationToken.None);

        Assert.Equal(LocCategory.Text,
            Assert.Single(registry.Projects, p => p.Label == "MasterTextFile.csv").Category);
        Assert.Equal(LocCategory.Credits,
            Assert.Single(registry.Projects, p => p.Label == "creditstext.csv").Category);
    }

    // The layer's own settings decide, not the root's - a dependency that opts out must not have
    // its naming reinterpreted by whatever the consuming project declares.
    [Fact]
    public async Task LoadAsync_HonoursThePerLayerCreditsSettings()
    {
        var (fs, config) = CreditsFixture();
        var (loader, _, registry, _) = BuildLoader(fs, config);
        var optedOut = new LocalisationCreditsSettings(LocalisationCreditsSettings.None, []);

        await loader.LoadAsync(CreditsWorkspace(optedOut), CancellationToken.None);

        Assert.Equal(LocCategory.Text,
            Assert.Single(registry.Projects, p => p.Label == "creditstext.csv").Category);
    }

    // The failure this prevents: credits keys reaching the translation index would make the
    // "unknown localisation key" diagnostic accept a typo that happens to collide with a credits
    // line, and pollute key completion with hundreds of crawl strings.
    [Fact]
    public async Task LoadAsync_CreditsKeys_DoNotEnterTheTranslationIndex()
    {
        var (fs, config) = CreditsFixture();
        var (loader, indexService, _, _) = BuildLoader(fs, config);

        await loader.LoadAsync(CreditsWorkspace(), CancellationToken.None);

        Assert.True(indexService.Current.Localisation.ContainsKey("TEXT_UNIT"));
        Assert.False(indexService.Current.Localisation.ContainsKey("CREDIT_LEAD"));
    }

    [Fact]
    public async Task LoadAsync_CreditsKeys_EnterTheIndexWhenTheProjectOptsOut()
    {
        var (fs, config) = CreditsFixture();
        var (loader, indexService, _, _) = BuildLoader(fs, config);
        var optedOut = new LocalisationCreditsSettings(LocalisationCreditsSettings.None, []);

        await loader.LoadAsync(CreditsWorkspace(optedOut), CancellationToken.None);

        Assert.True(indexService.Current.Localisation.ContainsKey("CREDIT_LEAD"));
    }

    // A layer holding nothing but credits still contributes no database, but its file must still be
    // listed - otherwise the tree could not show it.
    [Fact]
    public async Task LoadAsync_CreditsOnlyLayer_IsListedButContributesNoDatabase()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            ["/rev/text/creditstext.csv"] = new("key,ENGLISH\nCREDIT_LEAD,Lead Designer")
        });
        var config = new LspConfiguration { Localisation = new LocalisationConfig { ResourceType = "Csv" } };
        var (loader, _, registry, layerRegistry) = BuildLoader(fs, config);

        await loader.LoadAsync(CreditsWorkspace(), CancellationToken.None);

        Assert.Single(registry.Projects, p => p.Label == "creditstext.csv");
        Assert.DoesNotContain(layerRegistry.Layers, e => e.Database.ContainsKey("CREDIT_LEAD"));
    }

    /// <summary>
    ///     Files are recognised whatever case their extension is written in.
    ///     <para>
    ///         Enumeration used to glob <c>"*.csv"</c>, and .NET's glob matching is case-insensitive on
    ///         Windows but case-sensitive on Linux and macOS - so an uppercase extension was silently
    ///         invisible there, and MockFileSystem does not reproduce the difference.
    ///     </para>
    /// </summary>
    [Theory]
    [InlineData("MY_TEXT.CSV")]
    [InlineData("My_Text.Csv")]
    [InlineData("my_text.csv")]
    public async Task LoadAsync_ExtensionCaseVaries_TheFileIsStillEnumerated(string fileName)
    {
        const string dir = "/mod/text";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [$"{dir}/{fileName}"] = new("key,ENGLISH\nTEXT_CASE_PROBE,Probed")
        });

        var config = new LspConfiguration { Localisation = new LocalisationConfig { ResourceType = "Csv" } };
        var (loader, indexService, _, _) = BuildLoader(fs, config);

        await loader.LoadAsync(
            WorkspaceConfiguration.Empty with { TextRoots = [dir], TextResourceType = "Csv" },
            CancellationToken.None);

        Assert.True(indexService.Current.Localisation.ContainsKey("TEXT_CASE_PROBE"));
    }

    /// <summary>
    ///     A single-language file reports the language its name declares, so the navigator can present
    ///     a set of siblings as one entry instead of as unrelated files.
    /// </summary>
    [Fact]
    public async Task LoadAsync_SingleLanguageFormat_RegistryCarriesTheFileNameLanguage()
    {
        const string dir = "/mod/text";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [$"{dir}/mastertextfile_english.properties"] = new("TEXT_A=Hello\n"),
            [$"{dir}/mastertextfile_german.properties"] = new("TEXT_A=Hallo\n")
        });

        var config = new LspConfiguration { Localisation = new LocalisationConfig { ResourceType = "Nls" } };
        var (loader, _, registry, _) = BuildLoader(fs, config);

        await loader.LoadAsync(
            WorkspaceConfiguration.Empty with { TextRoots = [dir], TextResourceType = "Nls" },
            CancellationToken.None);

        Assert.Equal(
            ["ENGLISH", "GERMAN"],
            registry.Projects.Select(p => p.Language).OrderBy(l => l, StringComparer.Ordinal));
    }

    /// <summary>
    ///     A multi-language format names its languages inside the file, so the registry reports none -
    ///     a language here would let the navigator group files that are not siblings at all.
    /// </summary>
    [Fact]
    public async Task LoadAsync_MultiLanguageFormat_RegistryCarriesNoLanguage()
    {
        const string dir = "/mod/text";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [$"{dir}/mastertextfile_english.csv"] = new("key,ENGLISH\nTEXT_A,Hello")
        });

        var config = new LspConfiguration { Localisation = new LocalisationConfig { ResourceType = "Csv" } };
        var (loader, _, registry, _) = BuildLoader(fs, config);

        await loader.LoadAsync(
            WorkspaceConfiguration.Empty with { TextRoots = [dir], TextResourceType = "Csv" },
            CancellationToken.None);

        Assert.Null(Assert.Single(registry.Projects).Language);
    }

    /// <summary>
    ///     A loader over one CSV carrying the same key in two languages, so a test can tell which
    ///     language the index actually resolved rather than only that the key exists.
    /// </summary>
    private static (LocalisationLoader loader, IGameIndexService indexService) BuildBilingualLoader(
        LspConfiguration config)
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [BilingualCsvPath] = new("key,ENGLISH,GERMAN\nTEXT_MY_UNIT_NAME,X-Wing Fighter,X-Fluegler")
        });

        var (loader, indexService, _, _) = BuildLoader(fs, config);
        return (loader, indexService);
    }

    private static (LocalisationLoader loader, IGameIndexService indexService,
        LocalisationProjectRegistry registry, LocalisationLayerRegistry layerRegistry) BuildLoader(
            IFileSystem fs, LspConfiguration config)
    {
        var services = new ServiceCollection();

        // Register mock file system BEFORE SupportLocalisationBaseline so TryAddSingleton skips it.
        services.AddSingleton(fs);
        services.SupportPetroglyphHashing();
        services.SupportLocalisationBaseline();

        services.AddSingleton<IFileHelper>(sp => new FileHelper(sp.GetRequiredService<IFileSystem>()));
        services.AddSingleton<ILspConfigurationProvider>(new StubConfigProvider(config));
        services.AddSingleton<IGameIndexService>(sp =>
            new GameIndexService(sp.GetRequiredService<IFileHelper>(), [],
                NullLogger<GameIndexService>.Instance, new ProjectLayerMap(new FileHelper(new MockFileSystem())),
                DistinctObjectNameHash.Instance));
        services.AddSingleton<ILogger<LocalisationLoader>>(NullLogger<LocalisationLoader>.Instance);
        services.AddSingleton<ILocalisationFileImporter, LocalisationFileImporter>();
        services.AddSingleton<LocalisationProjectRegistry>();
        services.AddSingleton<ILocalisationProjectRegistry>(sp => sp.GetRequiredService<LocalisationProjectRegistry>());
        services.AddSingleton<LocalisationLayerRegistry>();

        var sp = services.BuildServiceProvider();
        var loader = ActivatorUtilities.CreateInstance<LocalisationLoader>(sp);
        return (loader, sp.GetRequiredService<IGameIndexService>(),
            sp.GetRequiredService<LocalisationProjectRegistry>(),
            sp.GetRequiredService<LocalisationLayerRegistry>());
    }

    private static IServiceProvider BuildDatFixtureServiceProvider(MockFileSystem fs)
    {
        var services = new ServiceCollection();
        services.AddSingleton<IFileSystem>(fs);
        services.SupportPetroglyphHashing();
        services.SupportLocalisationBaseline();
        return services.BuildServiceProvider();
    }

    private static void WriteDatFixture(
        MockFileSystem fs, IServiceProvider sp, string path,
        IAlamoLanguageDefinition language, string key, string value)
    {
        var factory = sp.GetRequiredService<ITranslationDatabaseFactory>();
        var exporter = sp.GetRequiredService<IDatTranslationExporter>();
        var datFileService = sp.GetRequiredService<IDatService>();

        var db = factory.CreateKeyed([language]);
        db.SetTranslation(key, language, value);
        var model = exporter.Export(db, language);

        fs.Directory.CreateDirectory(fs.Path.GetDirectoryName(path)!);
        using var stream = fs.File.Create(path);
        datFileService.CreateDatBinary(stream, model, model.Layout);
    }
}

file sealed class StubConfigProvider : ILspConfigurationProvider
{
    public StubConfigProvider(LspConfiguration config)
    {
        Current = config;
    }

    public LspConfiguration Current { get; }

    public void LoadFrom(object? options)
    {
    }
}