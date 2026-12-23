// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;
using PG.StarWarsGame.LSP.Testing;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

/// <summary>
///     The textures a model names INSIDE itself, which no XML tag mentions.
/// </summary>
/// <remarks>
///     Every other asset-existence handler validates a reference written in the document. A model's
///     own textures are written in the binary, so until this handler the only thing that ever asked
///     whether they resolved was the 3D preview, at draw time, in the webview - which meant a model
///     with a missing skin reported nothing at all unless somebody happened to open it.
/// </remarks>
public sealed class ModelTextureExistenceHandlerTest
{
    private static readonly ModelTextureExistenceHandler Sut = new();

    private static XmlTagDefinition Tag(ReferenceKind kind = ReferenceKind.ModelFile)
    {
        return XmlHandlerTestFixtures.MakeTag("Model_Name", XmlValueType.NameReference,
            referenceKind: kind);
    }

    private static DiagnosticsContext CtxWith(IModelTextureIndex? textures, params string[] paths)
    {
        var index = GameIndex.Empty with { AssetFiles = new MergedAssetFileIndex(paths) };
        return new DiagnosticsContext(new SchemaProviderBuilder().Build(), index, "file:///test.xml", "en",
            Assets: new ListedAssets(index),
            ModelTextures: textures) { Messages = TestCatalogues.English };
    }

    [Fact]
    public void EveryTexturePresent_EmitsNothing()
    {
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "ev_ship.alo");
        var ctx = CtxWith(new FakeModelTextures("hull.tga", "glow.tga"),
            "data/art/models/ev_ship.alo", "data/art/textures/hull.tga",
            "data/art/textures/glow.tga");

        Assert.Empty(Sut.Handle(fact, ctx));
    }

    // The game never loads an animation override's .alo, so its textures are never asked for.
    [Fact]
    public void AnAnimationOverridesTextures_AreNotChecked()
    {
        var tag = XmlHandlerTestFixtures.MakeTag("Land_Model_Anim_Override_Name", XmlValueType.NameReference,
            referenceKind: ReferenceKind.ModelFile);
        var fact = XmlHandlerTestFixtures.MakeFact(tag, "ev_ship.alo");
        var ctx = CtxWith(new FakeModelTextures("gone.tga"), "data/art/models/ev_ship.alo");

        Assert.Empty(Sut.Handle(fact, ctx));
    }

    [Fact]
    public void MissingTexture_WarnsAndNamesBothTheModelAndTheTexture()
    {
        // The tag names the model, so the model alone is not enough to act on - and the texture
        // alone does not say where it is referenced from.
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "ev_ship.alo");
        var ctx = CtxWith(new FakeModelTextures("hull.tga", "gone.tga"),
            "data/art/models/ev_ship.alo", "data/art/textures/hull.tga");

        var d = Assert.Single(Sut.Handle(fact, ctx));

        Assert.Equal(DiagnosticLevel.Warning, d.Severity);
        Assert.Equal(
            "Model 'ev_ship.alo' references texture 'gone.tga', which was not found in the project, its dependencies " +
            "or the game. The name is stored in the model file.", d.Message);
    }

    /// <summary>
    ///     #292: the shipped particle systems name their sprite sheets by the art machine's absolute
    ///     path. The game looks the part after the last backslash up in its texture directories, and
    ///     they render; so does this check. The path itself is still said, as an information: nobody
    ///     wants an art machine's path in their files, and the game keeps the file name.
    /// </summary>
    [Fact]
    public void TextureNamedByAnAbsolutePath_ResolvesByItsFileName_AndIsSaidAsAnInformation()
    {
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "p_engines.alo");
        var ctx = CtxWith(new FakeModelTextures(@"C:\Projects\Starwars\Art\Textures\Game\p_particle_master.tga"),
            "data/art/models/p_engines.alo", "data/art/textures/p_particle_master.tga");

        var d = Assert.Single(Sut.Handle(fact, ctx));

        Assert.Equal(DiagnosticLevel.Information, d.Severity);
        Assert.Equal(DiagnosticIds.ModelTextureNamedByPath, d.Id);
        Assert.Contains(@"C:\Projects\Starwars\Art\Textures\Game\p_particle_master.tga", d.Message);
        Assert.Contains("p_particle_master.tga", d.Message);
        Assert.Contains("p_engines.alo", d.Message);
        Assert.EndsWith("The name is stored in the model file.", d.Message);
    }

    [Fact]
    public void TextureNamedByAnAbsolutePath_IsReportedMissingByItsFileName_BesideTheInformation()
    {
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "p_engines.alo");
        var ctx = CtxWith(new FakeModelTextures(@"C:\Projects\Starwars\Art\Textures\Game\p_gone.tga"),
            "data/art/models/p_engines.alo");

        var results = Sut.Handle(fact, ctx).ToList();

        Assert.Equal(2, results.Count);
        Assert.Contains(results, r => r.Severity == DiagnosticLevel.Warning && r.Message.Contains("p_gone.tga"));
        Assert.Contains(results, r => r.Id == DiagnosticIds.ModelTextureNamedByPath);
    }

    [Fact]
    public void TextureNamedByItsFileName_GetsNoInformation()
    {
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "ev_ship.alo");
        var ctx = CtxWith(new FakeModelTextures("hull.tga"),
            "data/art/models/ev_ship.alo", "data/art/textures/hull.tga");

        Assert.Empty(Sut.Handle(fact, ctx));
    }

    [Fact]
    public void MissingTextures_WarnOncePerTexture()
    {
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "ev_ship.alo");
        var ctx = CtxWith(new FakeModelTextures("one.tga", "two.tga"),
            "data/art/models/ev_ship.alo");

        Assert.Equal(2, Sut.Handle(fact, ctx).Count());
    }

    [Fact]
    public void SameTextureTwice_WarnsOnce()
    {
        // A model binds one skin across many sub-meshes. Reporting it per sub-mesh would bury the
        // one thing the reader has to fix under a dozen copies of itself.
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "ev_ship.alo");
        var ctx = CtxWith(new FakeModelTextures("gone.tga", "gone.tga", "GONE.TGA"),
            "data/art/models/ev_ship.alo");

        Assert.Single(Sut.Handle(fact, ctx));
    }

    [Fact]
    public void TgaReferenceSatisfiedByDds_EmitsNothing()
    {
        // The engine resolves a texture by basename across both formats, exactly as
        // TextureFileExistenceHandler already allows for a reference written in the XML.
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "ev_ship.alo");
        var ctx = CtxWith(new FakeModelTextures("hull.tga"),
            "data/art/models/ev_ship.alo", "data/art/textures/hull.dds");

        Assert.Empty(Sut.Handle(fact, ctx));
    }

    // #420: the model's own textures follow the game's lookup, shared with the XML check and the resolver.
    public static IEnumerable<object?[]> TextureCases => TextureLookupCases.All;

    [Theory]
    [MemberData(nameof(TextureCases))]
    public void Texture_FollowsTheGamesLookup(string named, string[] onDisk, string? expected)
    {
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "ev_ship.alo");
        var ctx = CtxWith(new FakeModelTextures(named),
            ["data/art/models/ev_ship.alo", .. onDisk.Select(f => "data/art/textures/" + f.ToLowerInvariant())]);

        Assert.Equal(expected is null,
            Sut.Handle(fact, ctx).Any(d => d.Severity == DiagnosticLevel.Warning));
    }

    [Fact]
    public void DdsReference_WithOnlyATga_WarnsThatTheGameDoesNotLookForTheTga()
    {
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "ev_ship.alo");
        var ctx = CtxWith(new FakeModelTextures("hull.dds"),
            "data/art/models/ev_ship.alo", "data/art/textures/hull.tga");

        var d = Assert.Single(Sut.Handle(fact, ctx));

        Assert.Equal(DiagnosticLevel.Warning, d.Severity);
        Assert.Contains("'hull.dds'", d.Message);
        Assert.Contains("'hull.tga' exists, but the game does not look for it", d.Message);
    }

    [Fact]
    public void PngTexture_IsInformationRecommendingDds()
    {
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "ev_ship.alo");
        var ctx = CtxWith(new FakeModelTextures("hull.png"),
            "data/art/models/ev_ship.alo", "data/art/textures/hull.png");

        var d = Assert.Single(Sut.Handle(fact, ctx));

        Assert.Equal(DiagnosticLevel.Information, d.Severity);
        Assert.Equal(DiagnosticIds.TextureIsPng, d.Id);
        Assert.Contains("ev_ship.alo", d.Message);
        Assert.Contains("'hull.png'", d.Message);
        Assert.EndsWith("The game loads it; DDS is recommended. The name is stored in the model file.", d.Message);
    }

    [Fact]
    public void NotAModelReference_EmitsNothing()
    {
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(ReferenceKind.TextureFile), "hull.tga");
        var ctx = CtxWith(new FakeModelTextures("gone.tga"), "data/art/textures/hull.tga");

        Assert.Empty(Sut.Handle(fact, ctx));
    }

    [Fact]
    public void NoReader_EmitsNothing()
    {
        // The Xml layer cannot open an .alo on its own, so a host that supplies no reader gets no
        // diagnostics rather than a wrong one - the same shape as the icon repack provider.
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "ev_ship.alo");

        Assert.Empty(Sut.Handle(fact, CtxWith(null, "data/art/models/ev_ship.alo")));
    }

    [Fact]
    public void TextureAsWrittenInTheGame_DdsInTheProject_WarnsThatTheDdsIsNotOpened()
    {
        // The game opens the name as written wherever it finds it before it tries the .dds (#420), so
        // the project's hull.dds does not replace the game's hull.tga for a model naming hull.tga.
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "ev_ship.alo");
        var index = GameIndex.Empty with
        {
            AssetFiles = MergedAssetFileIndex.MergeLayered(
                ["data/art/models/ev_ship.alo", "data/art/textures/hull.tga"],
                [("data/art/textures/hull.dds", 0)])
        };
        var ctx = new DiagnosticsContext(new SchemaProviderBuilder().Build(), index, "file:///test.xml", "en",
            Assets: new ListedAssets(index),
            ModelTextures: new FakeModelTextures("hull.tga")) { Messages = TestCatalogues.English };

        var d = Assert.Single(Sut.Handle(fact, ctx));

        Assert.Equal(DiagnosticLevel.Warning, d.Severity);
        Assert.Equal(DiagnosticIds.TextureDdsNotReached, d.Id);
        Assert.Contains("ev_ship.alo", d.Message);
        Assert.Contains("'hull.tga'", d.Message);
        Assert.Contains("'data/art/textures/hull.dds'", d.Message);
    }

    [Fact]
    public void AsksAboutTheModelTheTagNames()
    {
        var reader = new FakeModelTextures();
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "ev_ship.alo");

        _ = Sut.Handle(fact, CtxWith(reader, "data/art/models/ev_ship.alo")).ToList();

        Assert.Equal("ev_ship.alo", reader.Asked);
    }

    [Fact]
    public void ModelThatDoesNotResolve_EmitsNothing()
    {
        // ModelFileExistence already reports that, and saying "this model is missing" followed by
        // "and so are all of its textures" is noise on top of the one useful line.
        var reader = new FakeModelTextures("gone.tga");
        var fact = XmlHandlerTestFixtures.MakeFact(Tag(), "absent.alo");

        Assert.Empty(Sut.Handle(fact, CtxWith(reader, "data/art/textures/hull.tga")));
    }

    /// <summary>Stands in for the reader that parses an .alo; the Xml layer cannot open one.</summary>
    private sealed class FakeModelTextures(params string[] textures) : IModelTextureIndex
    {
        public string? Asked { get; private set; }

        public IReadOnlyList<string> TexturesOf(string modelReference)
        {
            Asked = modelReference;
            return textures;
        }
    }
}