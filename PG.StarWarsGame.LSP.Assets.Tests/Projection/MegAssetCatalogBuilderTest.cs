// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Assets.Models;
using PG.StarWarsGame.LSP.Assets.Projection;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Assets.Tests.Projection;

public sealed class MegAssetCatalogBuilderTest
{
    // ── NormalizeMegPath ──────────────────────────────────────────────────────

    [Theory]
    [InlineData(@"DATA\ART\TEXTURES\FOO.TGA", "data/art/textures/foo.tga")]
    [InlineData("data/art/textures/foo.tga", "data/art/textures/foo.tga")]
    [InlineData(@"\DATA\ART\FOO.TGA", "data/art/foo.tga")]
    [InlineData("/data/art/foo.tga", "data/art/foo.tga")]
    [InlineData(@"DATA\AUDIO\MUSIC.MP3", "data/audio/music.mp3")]
    public void NormalizeMegPath_ConvertsToLowercaseForwardSlashNoLeadingSlash(string input, string expected)
    {
        Assert.Equal(expected, MegAssetCatalogBuilder.NormalizeMegPath(input));
    }

    // ── Extension filtering ───────────────────────────────────────────────────

    [Theory]
    [InlineData(".tga", true)]
    [InlineData(".TGA", true)]
    [InlineData(".dds", true)]
    // #420: the game loads a PNG wherever it loads a texture.
    [InlineData(".png", true)]
    [InlineData(".PNG", true)]
    [InlineData(".alo", true)]
    [InlineData(".wav", true)]
    [InlineData(".mp3", true)]
    [InlineData(".ted", true)]
    // Animations. Catalogued so a model can be asked which clips exist for it: previewing a MODEL
    // offered no animations at all, because nothing could enumerate the 19 `.ala` files sitting
    // beside `Ei_bobafett.alo` under the very prefix the reverse lookup already relies on.
    [InlineData(".ala", true)]
    [InlineData(".ALA", true)]
    // Scripts. Catalogued so a game object's Lua_Script can be resolved the way the game loads it:
    // vanilla ships its scripts packed, so a mod's reference to one has nothing loose to find.
    [InlineData(".lua", true)]
    [InlineData(".LC", true)]
    [InlineData(".xml", false)]
    [InlineData(".exe", false)]
    public void IsAssetExtension_ReturnsCorrectResult(string ext, bool expected)
    {
        Assert.Equal(expected, MegAssetCatalogBuilder.IsAssetExtension(ext));
    }

    // ── Build - asset file collection ────────────────────────────────────────

    [Fact]
    public void Build_EmptyMegsAndNoLooseFiles_ReturnsEmpty()
    {
        var fs = new MockFileSystem();
        var (assets, bones, _, _, _, _) = MegAssetCatalogBuilder.Build(
            [], fs, "C:/game", _ => null, _ => [], null, NullLogger.Instance);

        Assert.Empty(assets);
        Assert.Empty(bones);
    }

    [Fact]
    public void Build_MegEntryWithAssetExtension_IncludedInAssetFiles()
    {
        var megs = OneMeg("test.meg", [@"DATA\ART\TEXTURES\UNIT.TGA", @"DATA\ART\MODELS\UNIT.ALO"]);
        var fs = new MockFileSystem();

        var (assets, _) = Build(megs, fs);

        Assert.Contains("data/art/textures/unit.tga", assets);
        Assert.Contains("data/art/models/unit.alo", assets);
    }

    [Fact]
    public void Build_MegEntryWithNonAssetExtension_Excluded()
    {
        var megs = OneMeg("test.meg", [@"DATA\XML\UNITS.XML", @"DATA\ART\TEXTURES\UNIT.TGA"]);
        var fs = new MockFileSystem();

        var (assets, _) = Build(megs, fs);

        Assert.DoesNotContain("data/xml/units.xml", assets);
        Assert.Contains("data/art/textures/unit.tga", assets);
    }

    [Fact]
    public void Build_LooseFilesAdded_MergedWithMegAssets()
    {
        var megs = OneMeg("test.meg", [@"DATA\ART\TEXTURES\MEG_TEX.TGA"]);
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            ["C:/game/data/art/textures/loose_tex.tga"] = new("")
        });

        var (assets, _) = Build(megs, fs);

        Assert.Contains("data/art/textures/meg_tex.tga", assets);
        Assert.Contains("data/art/textures/loose_tex.tga", assets);
    }

    [Fact]
    public void Build_SameNormalizedPathInTwoMegs_LastWins_BothPathsInAssetSet()
    {
        // Collision: same path in two different MEG archives.
        // Last-seen entry wins (engine VFS semantics). The path is still in the set.
        (string, IEnumerable<string>)[] megs =
        [
            ("first.meg", [@"DATA\ART\TEXTURES\SHARED.TGA"]),
            ("second.meg", [@"DATA\ART\TEXTURES\SHARED.TGA"])
        ];
        var fs = new MockFileSystem();

        var (assets, _) = Build(megs, fs);

        Assert.Contains("data/art/textures/shared.tga", assets);
        Assert.Single(assets, a => a == "data/art/textures/shared.tga");
    }

    // ── Build - model bone extraction ─────────────────────────────────────────

    [Fact]
    public void Build_AloEntryWithBones_ExtractsBonesKeyedByFilename()
    {
        var megs = OneMeg("test.meg", [@"DATA\ART\MODELS\UNIT_AT_AT.ALO"]);
        var fs = new MockFileSystem();
        var bones = new[] { "Bone_Root", "Bone_Head" };

        var (_, modelBones, _, _, _, _) = MegAssetCatalogBuilder.Build(
            megs, fs, "C:/game",
            path => path == "data/art/models/unit_at_at.alo" ? new MemoryStream() : null,
            _ => bones,
            null,
            NullLogger.Instance);

        // Bones are keyed by bare filename: XML references models by name, never by path, and the
        // engine resolves them the same way. See ModelBoneKey.
        Assert.True(modelBones.ContainsKey("unit_at_at.alo"));
        Assert.Equal<IEnumerable<string>>(bones, modelBones["unit_at_at.alo"]);
    }

    [Fact]
    public void Build_AloEntryOpenReturnsNull_SkippedInBones()
    {
        var megs = OneMeg("test.meg", [@"DATA\ART\MODELS\UNIT.ALO"]);
        var fs = new MockFileSystem();

        var (_, modelBones) = Build(megs, fs, openEntry: _ => null);

        Assert.Empty(modelBones);
    }

    [Fact]
    public void Build_AloEntryBonesEmpty_NotIncludedInModelBones()
    {
        var megs = OneMeg("test.meg", [@"DATA\ART\MODELS\UNIT.ALO"]);
        var fs = new MockFileSystem();

        var (_, modelBones, _, _, _, _) = MegAssetCatalogBuilder.Build(
            megs, fs, "C:/game",
            _ => new MemoryStream(),
            _ => [],
            null,
            NullLogger.Instance);

        Assert.Empty(modelBones);
    }

    // The shipped .alo files that are particle systems, from the scan that reads their textures (#270).
    [Fact]
    public void Build_RecordsWhichAloEntriesAreParticleSystems()
    {
        var megs = OneMeg("models.meg", [@"DATA\ART\MODELS\P_SMOKE.ALO", @"DATA\ART\MODELS\EV_TIE.ALO"]);
        var bytes = new Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase)
        {
            ["data/art/models/p_smoke.alo"] = [0x00, 0x09, 0x00, 0x00],
            ["data/art/models/ev_tie.alo"] = [0x00, 0x02, 0x00, 0x00]
        };

        var (_, _, _, particleSystems, _, _) = MegAssetCatalogBuilder.Build(
            megs, new MockFileSystem(), "C:/game",
            path => new MemoryStream(bytes[path]),
            _ => [],
            null,
            NullLogger.Instance,
            stream =>
            {
                using var buffer = new MemoryStream();
                stream.CopyTo(buffer);
                return ModelTextureNames.Scan(buffer.ToArray());
            });

        Assert.Equal(["p_smoke.alo"], particleSystems);
    }

    // A shipped model's proxy names, from the same scan (#270): what lets a particle system name the
    // models that carry it. A model with none is recorded as none.
    [Fact]
    public void Build_RecordsEachModelsProxies()
    {
        var megs = OneMeg("models.meg", [@"DATA\ART\MODELS\EV_TIE.ALO", @"DATA\ART\MODELS\EV_XWING.ALO"]);
        var scans = new Dictionary<string, AloScan>(StringComparer.OrdinalIgnoreCase)
        {
            ["data/art/models/ev_tie.alo"] = new(AloFileKind.Model, []) { Proxies = ["P_Engine_ALT2"] },
            ["data/art/models/ev_xwing.alo"] = new(AloFileKind.Model, [])
        };

        var (_, _, _, _, proxies, _) = MegAssetCatalogBuilder.Build(
            megs, new MockFileSystem(), "C:/game",
            path => new MemoryStream(System.Text.Encoding.UTF8.GetBytes(path)),
            _ => [],
            null,
            NullLogger.Instance,
            stream => scans[new StreamReader(stream).ReadToEnd()]);

        Assert.Equal(["P_Engine_ALT2"], proxies["EV_TIE.ALO"]);
        Assert.Empty(proxies["ev_xwing.alo"]);
    }

    // A shipped model's parts with their file flags, from the same scan (#449). A model whose parts
    // could not be read is left out - unknown - rather than recorded as having none.
    [Fact]
    public void Build_RecordsEachModelsParts()
    {
        var megs = OneMeg("models.meg",
            [@"DATA\ART\MODELS\EV_TIE.ALO", @"DATA\ART\MODELS\EV_XWING.ALO", @"DATA\ART\MODELS\P_SMOKE.ALO"]);
        var scans = new Dictionary<string, AloScan>(StringComparer.OrdinalIgnoreCase)
        {
            ["data/art/models/ev_tie.alo"] = new(AloFileKind.Model, [])
            {
                Parts = [new ModelPart("Hull", false, true, true), new ModelPart("p_glow", true, false, false)]
            },
            ["data/art/models/ev_xwing.alo"] = new(AloFileKind.Model, []),
            ["data/art/models/p_smoke.alo"] = new(AloFileKind.Particle, [])
        };

        var (_, _, _, _, _, parts) = MegAssetCatalogBuilder.Build(
            megs, new MockFileSystem(), "C:/game",
            path => new MemoryStream(System.Text.Encoding.UTF8.GetBytes(path)),
            _ => [],
            null,
            NullLogger.Instance,
            stream => scans[new StreamReader(stream).ReadToEnd()]);

        Assert.Equal([new ModelPart("Hull", false, true, true), new ModelPart("p_glow", true, false, false)],
            parts["EV_TIE.ALO"]);
        Assert.False(parts.ContainsKey("ev_xwing.alo"));
        Assert.False(parts.ContainsKey("p_smoke.alo"));
    }

    // ── SFX path conventions ──────────────────────────────────────────────────

    [Theory]
    [InlineData("SFX2D_NON_LOCALIZED.MEG", "UNIT_ATTACK.WAV", "data/audio/sfx/unit_attack.wav")]
    [InlineData("SFX3D_NON_LOCALIZED.MEG", "AMBIENT_WIND.WAV", "data/audio/sfx/ambient_wind.wav")]
    [InlineData("SFX2D_ENGLISH.MEG", "UNIT_MOVE_ENG.WAV", "data/audio/sfx/unit_move_eng.wav")]
    [InlineData("SFX2D_ENGLISH.MEG", "NO_SUFFIX.WAV", "data/audio/sfx/no_suffix.wav")]
    public void ApplySfxConventions_FlatSfxEntry_PrefixedAndSuffixKept(string megName, string rawPath, string expected)
    {
        Assert.Equal(expected, MegAssetCatalogBuilder.ApplySfxConventions(
            MegAssetCatalogBuilder.NormalizeMegPath(rawPath), megName));
    }

    [Theory]
    [InlineData(@"DATA\AUDIO\SFX\UNIT_ATTACK.WAV")]
    [InlineData("data/audio/sfx/unit_attack.wav")]
    public void ApplySfxConventions_FullPathSfxEntry_NotPrefixedAgain(string rawPath)
    {
        const string megName = "SFX2D_NON_LOCALIZED.MEG";
        var normalized = MegAssetCatalogBuilder.NormalizeMegPath(rawPath);
        Assert.Equal(normalized, MegAssetCatalogBuilder.ApplySfxConventions(normalized, megName));
    }

    [Fact]
    public void ApplySfxConventions_FlatPathFromNonSfxMeg_NotPrefixed()
    {
        const string rawPath = "UNIT.TGA";
        var normalized = MegAssetCatalogBuilder.NormalizeMegPath(rawPath);
        Assert.Equal("unit.tga", MegAssetCatalogBuilder.ApplySfxConventions(normalized, "FoC_Art.meg"));
    }

    /// <summary>
    ///     The language suffix is part of the file's NAME, and the catalog keeps it.
    /// </summary>
    /// <remarks>
    ///     Measured on the shipped corpus, on all three sides at once: <c>sfx2d_english.meg</c> spells
    ///     6825 of its 6835 audio entries <c>I000_EHD0101_ENG.WAV</c>; the loose install spells the
    ///     same line <c>Data/Audio/Speech/English/C000_emp0101_eng.mp3</c>; and the XML asks for
    ///     <c>U000_SPD0101_ENG.wav</c>. The ten entries without a suffix are droid lines, which have
    ///     no language, and <c>sfx2d_non_localized.meg</c> carries none at all - so both spellings
    ///     exist and each side agrees with the others.
    ///     <para>
    ///         Stripping it here on the premise that "XML references sounds without the language
    ///         suffix" made every localised reference in the game miss the catalog: 7480 warnings
    ///         over one message, the largest single item in the workspace.
    ///     </para>
    /// </remarks>
    [Theory]
    [InlineData("SFX2D_ENGLISH.MEG", @"DATA\AUDIO\SFX\SOUND_ENG.WAV", "data/audio/sfx/sound_eng.wav")]
    [InlineData("englishspeech.meg", @"DATA\AUDIO\SPEECH\ENGLISH\C000_EMP0101_ENG.MP3",
        "data/audio/speech/english/c000_emp0101_eng.mp3")]
    [InlineData("FoC_Art.meg", @"DATA\ART\UNIT_ENG.ALO", "data/art/unit_eng.alo")]
    public void ApplySfxConventions_LanguageSuffix_IsKept(string megName, string rawPath, string expected)
    {
        Assert.Equal(expected, MegAssetCatalogBuilder.ApplySfxConventions(
            MegAssetCatalogBuilder.NormalizeMegPath(rawPath), megName));
    }

    [Fact]
    public void Build_FlatSfxEntry_StoredWithSfxPrefix()
    {
        var megs = OneMeg("SFX2D_NON_LOCALIZED.MEG", ["UNIT_ATTACK.WAV"]);
        var (assets, _) = Build(megs, new MockFileSystem());
        Assert.Contains("data/audio/sfx/unit_attack.wav", assets);
        Assert.DoesNotContain("unit_attack.wav", assets);
    }

    /// <summary>
    ///     The catalog spells a localised sound the way the archive and the XML both spell it.
    /// </summary>
    [Fact]
    public void Build_LocalisedAudio_StoredUnderItsRealName()
    {
        var megs = OneMeg("SFX2D_ENGLISH.MEG", ["UNIT_MOVE_ENG.WAV"]);
        var (assets, _) = Build(megs, new MockFileSystem());
        Assert.Contains("data/audio/sfx/unit_move_eng.wav", assets);
        Assert.DoesNotContain("data/audio/sfx/unit_move.wav", assets);
    }

    // ── MTD icon extraction ───────────────────────────────────────────────────

    [Fact]
    public void Build_MtdMegEntry_IconNamesAddedToAssetSet()
    {
        var mtdStream = new MemoryStream();
        var megs = OneMeg("FoC_Art.meg", [@"DATA\ART\TEXTURES\MT_COMMANDBAR.MTD"]);

        var (assets, _) = Build(megs, new MockFileSystem(),
            openEntry: OpenEntry, extractMtdIcons: ExtractIcons);

        Assert.Contains("icon_a.tga", assets);
        Assert.Contains("icon_b.tga", assets);
        Assert.DoesNotContain("data/art/textures/mt_commandbar.mtd", assets);
        return;

        Stream? OpenEntry(string path)
        {
            return path == "data/art/textures/mt_commandbar.mtd" ? mtdStream : null;
        }

        IEnumerable<string> ExtractIcons(Stream _)
        {
            return ["ICON_A.TGA", "ICON_B.TGA"];
        }
    }

    [Fact]
    public void Build_MtdMegEntry_NullExtractMtdIcons_EntryIgnored()
    {
        var megs = OneMeg("FoC_Art.meg", [@"DATA\ART\TEXTURES\MT_COMMANDBAR.MTD"]);

        var (assets, _) = Build(megs, new MockFileSystem());

        Assert.DoesNotContain("data/art/textures/mt_commandbar.mtd", assets);
        Assert.Empty(assets);
    }

    [Fact]
    public void Build_MtdIconNames_NormalisedToLowercase()
    {
        var mtdStream = new MemoryStream();
        var megs = OneMeg("FoC_Art.meg", [@"DATA\ART\TEXTURES\MT_ICONS.MTD"]);

        var (assets, _) = Build(megs, new MockFileSystem(),
            openEntry: OpenEntry, extractMtdIcons: ExtractIcons);

        // Asset set is case-insensitive; verify the stored value is the normalised lowercase form.
        Assert.Contains("button_icon_attack.tga", assets);
        Assert.True(assets.TryGetValue("button_icon_attack.tga", out var stored) &&
                    stored == "button_icon_attack.tga");
        return;

        Stream? OpenEntry(string path)
        {
            return path == "data/art/textures/mt_icons.mtd" ? mtdStream : null;
        }

        IEnumerable<string> ExtractIcons(Stream _)
        {
            return ["BUTTON_ICON_ATTACK.TGA"];
        }
    }

    [Fact]
    public void Build_LooseMtdFile_IconNamesAddedToAssetSet()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"C:\game\data\art\textures\mt_commandbar.mtd"] = new([0x01, 0x02])
        });

        var (assets, _) = Build([], fs, extractMtdIcons: ExtractIcons);

        Assert.Contains("icon_loose.tga", assets);
        return;

        IEnumerable<string> ExtractIcons(Stream _)
        {
            return ["ICON_LOOSE.TGA"];
        }
    }

    [Fact]
    public void Build_LooseMtdFile_OutsideDataDir_Ignored()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"C:\game\tools\mt_commandbar.mtd"] = new([0x01])
        });

        var (assets, _) = Build([], fs, extractMtdIcons: ExtractIcons);

        Assert.DoesNotContain("should_not_appear.tga", assets);
        return;

        IEnumerable<string> ExtractIcons(Stream _)
        {
            return ["SHOULD_NOT_APPEAR.TGA"];
        }
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private static (
        ImmutableHashSet<string> assetFiles,
        ImmutableDictionary<string, ImmutableArray<string>> modelBones)
        Build(
            IEnumerable<(string megName, IEnumerable<string> entryPaths)> megs,
            MockFileSystem fs,
            string gameRoot = "C:/game",
            Func<string, Stream?>? openEntry = null,
            Func<Stream, IReadOnlyList<string>>? extractBones = null,
            Func<Stream, IEnumerable<string>>? extractMtdIcons = null,
            Func<Stream, AloScan>? extractTextures = null)
    {
        var (assetFiles, modelBones, _, _, _, _) = MegAssetCatalogBuilder.Build(
            megs, fs, gameRoot,
            openEntry ?? (_ => null),
            extractBones ?? (_ => []),
            extractMtdIcons,
            NullLogger.Instance,
            extractTextures);
        return (assetFiles, modelBones);
    }

    // ── an entry that cannot be read is skipped, and the log says which ─────────

    /// <summary>The one Debug line of a build, which has to carry the skipped entry's path and its cause.</summary>
    private static void AssertSkipLogged(RecordingLogger<MegAssetCatalogBuilderTest> logger, string path)
    {
        var line = Assert.Single(logger.Lines, logged => logged.Level == LogLevel.Debug);
        Assert.Contains(path, line.Message);
        Assert.IsType<InvalidDataException>(line.Exception);
    }

    [Fact]
    public void Build_AnArchivedMegaTextureThatCannotBeRead_IsSkipped_AndLoggedWithItsPath()
    {
        var logger = new RecordingLogger<MegAssetCatalogBuilderTest>();

        var (assets, _, _, _, _, _) = MegAssetCatalogBuilder.Build(
            OneMeg("textures.meg", [@"DATA\ART\TEXTURES\MT_COMMANDBAR.MTD"]), new MockFileSystem(), "C:/game",
            _ => new MemoryStream(),
            _ => [],
            _ => throw new InvalidDataException("no header"),
            logger);

        Assert.Empty(assets);
        AssertSkipLogged(logger, "data/art/textures/mt_commandbar.mtd");
    }

    [Fact]
    public void Build_ALooseMegaTextureThatCannotBeRead_IsSkipped_AndLoggedWithItsPath()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"C:\game\data\art\textures\mt_loose.mtd"] = new([0x00])
        });
        var logger = new RecordingLogger<MegAssetCatalogBuilderTest>();

        MegAssetCatalogBuilder.Build(
            [], fs, "C:/game",
            _ => null,
            _ => [],
            _ => throw new InvalidDataException("no header"),
            logger);

        AssertSkipLogged(logger, "mt_loose.mtd");
    }

    [Fact]
    public void Build_AModelWhoseTexturesCannotBeRead_IsSkipped_AndLoggedWithItsPath()
    {
        var logger = new RecordingLogger<MegAssetCatalogBuilderTest>();

        var (_, _, modelTextures, _, _, _) = MegAssetCatalogBuilder.Build(
            OneMeg("models.meg", [@"DATA\ART\MODELS\BROKEN.ALO"]), new MockFileSystem(), "C:/game",
            _ => new MemoryStream(),
            _ => [],
            null,
            logger,
            _ => throw new InvalidDataException("truncated chunk"));

        Assert.Empty(modelTextures);
        AssertSkipLogged(logger, "data/art/models/broken.alo");
    }

    [Fact]
    public void Build_AModelWhoseBonesCannotBeRead_IsSkipped_AndLoggedWithItsPath()
    {
        var logger = new RecordingLogger<MegAssetCatalogBuilderTest>();

        var (_, modelBones, _, _, _, _) = MegAssetCatalogBuilder.Build(
            OneMeg("models.meg", [@"DATA\ART\MODELS\BROKEN.ALO"]), new MockFileSystem(), "C:/game",
            _ => new MemoryStream(),
            _ => throw new InvalidDataException("truncated chunk"),
            null,
            logger);

        Assert.Empty(modelBones);
        AssertSkipLogged(logger, "data/art/models/broken.alo");
    }

    private static IEnumerable<(string, IEnumerable<string>)> OneMeg(string name, IEnumerable<string> entries)
    {
        return [(name, entries)];
    }
}