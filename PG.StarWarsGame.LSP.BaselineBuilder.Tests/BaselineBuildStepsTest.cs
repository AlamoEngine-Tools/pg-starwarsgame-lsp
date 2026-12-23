// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.BaselineBuilder.Tests;

/// <summary>
///     The steps of the baseline build that read a text or a folder and need no game: what each makes of
///     its input, against a result written down here. The file a build writes is what every installed
///     client downloads, and until now nothing but a full build on a game's files ran any of this.
/// </summary>
public sealed class BaselineBuildStepsTest
{
    private const string MusicEvents = """
                                       <?xml version="1.0"?>
                                       <MusicEvents>
                                           <MusicEvent Name="Main_Menu_Music_Event">
                                               <Files>Music_Menu.mp3</Files>
                                           </MusicEvent>
                                           <MusicEvent>
                                               <Files>No_Name.mp3</Files>
                                           </MusicEvent>
                                           <Comment Name="Not_An_Event"/>
                                           <MusicEvent Name="Space_Battle_Music_Event"/>
                                       </MusicEvents>
                                       """;

    private const string ShadowBlobMaterials = """
                                               <Shadow_Blob_Materials>
                                                   <Material name="Generic_Shadow">
                                                       <Texture>W_Shadow.tga</Texture>
                                                   </Material>
                                                   <Material Name="Walker_Shadow"/>
                                                   <Material/>
                                                   <Other name="Not_A_Material"/>
                                               </Shadow_Blob_Materials>
                                               """;

    private static string Folder()
    {
        var folder = Path.Combine(Path.GetTempPath(), "aet-baseline-steps-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        return folder;
    }

    [Fact]
    public void TheMusicEventsOfAFile_AreItsNamedMusicEvents_EachWithItsLine()
    {
        var events = BaselineBuild.ParseMusicEvents(MusicEvents);

        Assert.Equal(
            [("Main_Menu_Music_Event", "MUSIC_EVENT", 3), ("Space_Battle_Music_Event", "MUSIC_EVENT", 10)],
            events.Select(e => (e.Name, e.ClassificationName, e.Location.Line ?? -1)));
        Assert.All(events, e => Assert.Equal("Data\\XML\\MusicEvents.xml", e.Location.XmlFile));
    }

    [Fact]
    public void TheShadowBlobMaterialsOfAFile_AreItsNamedMaterials_TheNameInAnyCase()
    {
        var materials = BaselineBuild.ParseShadowBlobMaterials(ShadowBlobMaterials);

        Assert.Equal(
            [("Generic_Shadow", "SHADOW_BLOB_MATERIAL", 2), ("Walker_Shadow", "SHADOW_BLOB_MATERIAL", 5)],
            materials.Select(e => (e.Name, e.ClassificationName, e.Location.Line ?? -1)));
    }

    [Fact]
    public void AFileThatIsNoXml_DeclaresNothing_AndStopsNoBuild()
    {
        Assert.Empty(BaselineBuild.ParseMusicEvents("<MusicEvents><MusicEvent Name=\"Cut"));
        Assert.Empty(BaselineBuild.ParseShadowBlobMaterials("not xml at all"));
        Assert.Empty(BaselineBuild.ReadSingletons("<GameConstants><Unclosed></GameConstants>"));
    }

    // The constants are one object without a name: its type is its id, and its tags are the whole point,
    // each with its value, its element as written and its line.
    [Fact]
    public void TheConstantsFile_BecomesOneSingleton_CarryingEveryTagOfIt()
    {
        var xml = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "TestData", "GameConstants.xml"));

        var singleton = Assert.Single(BaselineBuild.ReadSingletons(xml));

        Assert.Equal(("GameConstants", "GameConstants"), (singleton.Name, singleton.ClassificationName));
        Assert.Equal("Data\\XML\\GameConstants.xml", singleton.Location.XmlFile);
        Assert.Equal(2, singleton.Location.Line);
        Assert.Equal(
        [
            ("Good_Side_Name", "Republic", "<Good_Side_Name>Republic</Good_Side_Name>", 3),
            ("Evil_Side_Name", "CIS", "<Evil_Side_Name>CIS</Evil_Side_Name>", 4),
            ("Corrupt_Side_Name", "UNDERWORLD", "<Corrupt_Side_Name>UNDERWORLD</Corrupt_Side_Name>", 5)
        ], singleton.Tags!.Select(t => (t.TagName, t.Value, t.Fragment, t.StartLine)));
    }

    [Fact]
    public void NoConstantsFile_OrOneOfAnotherRoot_GivesNoSingleton()
    {
        Assert.Empty(BaselineBuild.ReadSingletons(null));
        Assert.Empty(BaselineBuild.ReadSingletons("<AudioConstants><Volume>1</Volume></AudioConstants>"));
    }

    [Fact]
    public void AStoryChainPath_IsKeyedAsTheFileRegistryKeysItsEntries()
    {
        Assert.Equal("story/story_plots_rebel.xml", BaselineBuild.NormalizeChainPath("Story\\Story_Plots_Rebel.XML"));
    }

    // The hash names the game the baseline was built from: its two executables, in a fixed order.
    [Fact]
    public void TheManifestHash_IsOfTheGamesTwoExecutables_AndOfNothingElseInTheFolder()
    {
        var game = Folder();
        try
        {
            var empty = BaselineBuild.ComputeManifestHash(game);
            File.WriteAllBytes(Path.Combine(game, "StarWarsG.exe"), [1, 2, 3]);
            var one = BaselineBuild.ComputeManifestHash(game);
            File.WriteAllBytes(Path.Combine(game, "PerceptionFunctionG.dll"), [4, 5]);
            var both = BaselineBuild.ComputeManifestHash(game);
            File.WriteAllBytes(Path.Combine(game, "Other.dll"), [9]);

            Assert.Equal("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", empty);
            Assert.Equal("039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81", one);
            Assert.Equal("74f81fe167d99b4cb41d6d0ccda82278caee9f3e2f25d5e5a3936ff3dcec60d0", both);
            Assert.Equal(both, BaselineBuild.ComputeManifestHash(game));
        }
        finally
        {
            Directory.Delete(game, true);
        }
    }

    // The EaW layer's archives come before the engine layer's, so the engine layer's entries win.
    [Fact]
    public void TheArchivesOfTwoLayers_AreOrderedLayerByLayer_ThePatchArchivesLastInEach()
    {
        var eaw = Folder();
        var foc = Folder();
        try
        {
            foreach (var name in new[] { "patch.meg", "Config.meg", "patch2.meg", "Art.meg" })
                File.WriteAllBytes(Path.Combine(eaw, name), []);
            foreach (var name in new[] { "64patch.meg", "Maps.meg" })
                File.WriteAllBytes(Path.Combine(foc, name), []);

            var ordered = BaselineBuild.BuildOrderedMegPaths(eaw, foc);

            Assert.Equal(["Art.meg", "Config.meg", "patch.meg", "patch2.meg", "Maps.meg", "64patch.meg"],
                ordered.Select(Path.GetFileName));
            Assert.Equal(["Maps.meg", "64patch.meg"],
                BaselineBuild.BuildOrderedMegPaths(null, foc).Select(Path.GetFileName));
        }
        finally
        {
            Directory.Delete(eaw, true);
            Directory.Delete(foc, true);
        }
    }

    [Fact]
    public void AGameFolder_ComesFromItsOption_AndAMissingOneGivesNone()
    {
        var folder = Folder();
        try
        {
            Assert.Equal(folder, BaselineBuild.Folder(new DirectoryInfo(folder), "--eaw", "AET_EAW_PATH"));
            Assert.Null(BaselineBuild.Folder(new DirectoryInfo(Path.Combine(folder, "missing")), "--eaw",
                "AET_EAW_PATH"));
            Assert.Null(BaselineBuild.Folder(null, "--eaw", "AET_EAW_PATH"));
        }
        finally
        {
            Directory.Delete(folder, true);
        }
    }

    [Fact]
    public void TheOutputFile_IsTheOneNamed()
    {
        var named = Path.Combine(Path.GetTempPath(), "out", "eaw.aet");

        Assert.Equal(named, BaselineBuild.Output(new FileInfo(named), "eaw"));
    }
}
