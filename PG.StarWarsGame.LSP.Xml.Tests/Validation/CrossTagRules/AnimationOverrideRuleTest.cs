// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;
using PG.StarWarsGame.LSP.Xml.Validation;
using PG.StarWarsGame.LSP.Xml.Validation.CrossTagRules;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.CrossTagRules;

/// <summary>
///     The rule notices an object writing an animation override and names it with the tag. Whether the clips
///     exist and fit is the handler's call, on the effective object.
/// </summary>
public sealed class AnimationOverrideRuleTest
{
    private const string Uri = "file:///xml/Groundinfantry.xml";

    private static IReadOnlyList<AnimationOverrideFact> Produce(string xml)
    {
        var producer = new XmlDocumentFactProducer(
            new FileHelper(new MockFileSystem()),
            new SchemaProviderBuilder().Build(),
            new EmptyFileTypeRegistry(),
            new XmlStructuralValidator(),
            [new AnimationOverrideRule()]);
        return producer.Produce(xml, Uri).OfType<AnimationOverrideFact>().ToList();
    }

    [Fact]
    public void AnOverride_IsAnchoredOnItsValue_WithItsTag()
    {
        const string xml =
            "<Units>\n" +
            "<Infantry Name=\"Rebel_Pilot\">\n" +
            "    <Land_Model_Name>RI_PILOT.ALO</Land_Model_Name>\n" +
            "    <Land_Model_Anim_Override_Name>RI_INFANTRY.ALO</Land_Model_Anim_Override_Name>\n" +
            "</Infantry>\n" +
            "</Units>";

        var fact = Assert.Single(Produce(xml));

        Assert.Equal("Rebel_Pilot", fact.ObjectId);
        Assert.Equal("Land_Model_Anim_Override_Name", fact.OverrideTag);
        Assert.Equal(3, fact.Line);
        Assert.Equal(35, fact.Column);
        Assert.Equal("RI_INFANTRY.ALO".Length, fact.Length);
    }

    [Fact]
    public void BothOverrides_AreNoticed()
    {
        const string xml =
            "<X><Unit Name=\"A\"><Land_Model_Anim_Override_Name>a</Land_Model_Anim_Override_Name>" +
            "<Space_Model_Anim_Override_Name>b</Space_Model_Anim_Override_Name></Unit></X>";

        Assert.Equal(["Land_Model_Anim_Override_Name", "Space_Model_Anim_Override_Name"],
            Produce(xml).Select(f => f.OverrideTag));
    }

    [Fact]
    public void AnEmptyOverride_EmitsNothing()
    {
        Assert.Empty(Produce("<X><Unit Name=\"A\"><Land_Model_Anim_Override_Name /></Unit></X>"));
    }
}

file sealed class EmptyFileTypeRegistry : IFileTypeRegistry
{
    public IReadOnlyDictionary<string, ImmutableArray<string>> All =>
        new Dictionary<string, ImmutableArray<string>>();

    public ImmutableArray<string> GetTypesForFile(string _)
    {
        return ImmutableArray<string>.Empty;
    }

    public void RegisterFile(string fileUri, ImmutableArray<string> typeNames)
    {
    }

    public void UnregisterFile(string fileUri)
    {
    }
}
