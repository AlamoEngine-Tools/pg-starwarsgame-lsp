// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;
using PG.StarWarsGame.LSP.Xml.Validation;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation;

/// <summary>
///     The tags whose spelling the engine matches byte for byte: the ones the schema marks
///     <c>caseSensitive</c> (#458).
/// </summary>
/// <remarks>
///     <para>
///         Nearly every tag is case-insensitive: the engine's tag tables upper-case the name before
///         matching. The plot manifest has a parser of its own. Measured in the 2024 x64 build, its
///         child loop compares <c>Lua_Script</c> with <c>_stricmp</c> and <c>Active_Plot</c> byte for
///         byte, and that comparison alone makes the plot active; every other child, whatever its
///         name, loads as a suspended plot. So a mis-cased <c>Active_Plot</c> loads SUSPENDED - a plot
///         that exists and never starts - and <c>Suspended_Plot</c> is a name the engine never reads.
///     </para>
///     <para>
///         Vanilla is uniformly canonical - 216 and 869 occurrences, no variants - so the corpus
///         could never have suggested this rule, and it is silent on shipped data.
///     </para>
/// </remarks>
public sealed class CaseSensitiveTagTest
{
    private const string Uri = "file:///story/Story_Plots.xml";

    private static readonly XmlTagDefinition ActivePlot = new()
    {
        Tag = "Active_Plot", ValueType = XmlValueType.NameReference, CaseSensitive = true
    };

    private static readonly XmlTagDefinition SuspendedPlot = new()
    {
        Tag = "Suspended_Plot", ValueType = XmlValueType.NameReference
    };

    [Theory]
    [InlineData("Active_Plot")]
    [InlineData("Suspended_Plot")]
    public void The_canonical_spelling_is_silent(string tag)
    {
        Assert.Empty(Facts($"<Root><Plot><{tag}>P_01</{tag}></Plot></Root>"));
    }

    /// <summary>
    ///     The damaging one: the plot loads, and never runs. Error, because nothing in the game
    ///     will tell the author - the campaign simply does not happen.
    /// </summary>
    [Theory]
    [InlineData("active_plot")]
    [InlineData("ACTIVE_PLOT")]
    [InlineData("Active_plot")]
    public void A_mis_cased_active_plot_is_an_error(string tag)
    {
        var fact = Assert.Single(Facts($"<Root><Plot><{tag}>P_01</{tag}></Plot></Root>"));

        Assert.Equal(tag, fact.Authored);
        Assert.Equal("Active_Plot", fact.Expected);

        var d = Report(fact);
        Assert.Equal(XmlDiagnosticSeverity.Error, d.Severity);
        Assert.Contains("suspended", d.Message, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    ///     The engine never reads the name <c>Suspended_Plot</c>: any child but <c>Active_Plot</c> and
    ///     <c>Lua_Script</c> loads suspended, so a mis-cased one does exactly what it says.
    /// </summary>
    [Theory]
    [InlineData("suspended_plot")]
    [InlineData("SUSPENDED_PLOT")]
    public void A_mis_cased_suspended_plot_is_silent(string tag)
    {
        Assert.Empty(Facts($"<Root><Plot><{tag}>P_01</{tag}></Plot></Root>"));
    }

    /// <summary>
    ///     The schema decides which tags are matched exactly; the server holds no list of its own.
    /// </summary>
    [Fact]
    public void A_tag_the_schema_does_not_mark_is_not_checked()
    {
        var schema = new SchemaProviderBuilder()
            .WithTags("StoryPlotManifest", ActivePlot with { CaseSensitive = false })
            .Build();

        Assert.Empty(Facts("<Root><Plot><active_plot>P_01</active_plot></Plot></Root>", schema));
    }

    [Fact]
    public void Any_tag_the_schema_marks_is_checked_with_a_general_consequence()
    {
        var schema = new SchemaProviderBuilder()
            .WithTags("StoryPlotManifest", ActivePlot, new XmlTagDefinition
            {
                Tag = "Story_Name", ValueType = XmlValueType.NameReference, CaseSensitive = true
            })
            .Build();

        var fact = Assert.Single(Facts("<Root><Plot><STORY_NAME>X</STORY_NAME></Plot></Root>", schema));

        Assert.Equal("Story_Name", fact.Expected);
        var d = Report(fact);
        Assert.Equal(XmlDiagnosticSeverity.Error, d.Severity);
        Assert.Contains("STORY_NAME", d.Message, StringComparison.Ordinal);
    }

    /// <summary>
    ///     Every other tag in the game IS case-insensitive, and saying otherwise would be a lie
    ///     with 3,000 instances.
    /// </summary>
    [Theory]
    [InlineData("max_speed")]
    [InlineData("MAX_SPEED")]
    public void Other_tags_are_left_alone(string tag)
    {
        Assert.Empty(Facts($"<Root><Unit><{tag}>5.0</{tag}></Unit></Root>"));
    }

    private static XmlDiagnosticResult Report(CaseSensitiveTagFact fact)
    {
        return Assert.Single(new CaseSensitiveTagHandler().Handle(fact, XmlHandlerTestFixtures.EmptyCtx));
    }

    private static IReadOnlyList<CaseSensitiveTagFact> Facts(string xml, ISchemaProvider? schema = null)
    {
        var producer = new XmlDocumentFactProducer(
            new FileHelper(new MockFileSystem()),
            schema ?? new SchemaProviderBuilder().WithTags("StoryPlotManifest", ActivePlot, SuspendedPlot).Build(),
            new EmptyFileTypeRegistry(),
            new XmlStructuralValidator(),
            []);

        return producer.Produce(xml, Uri).OfType<CaseSensitiveTagFact>().ToList();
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