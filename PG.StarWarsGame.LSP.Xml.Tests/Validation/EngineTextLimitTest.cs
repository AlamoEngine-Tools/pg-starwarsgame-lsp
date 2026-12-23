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
///     Text the engine copies into a fixed buffer with no length check.
/// </summary>
/// <remarks>
///     <para>
///         Two limits, both the same shape: an assert, then an unbounded <c>strcpy</c> into a fixed
///         buffer. Measured on the 64-bit build the game ships with (2024 release).
///     </para>
///     <list type="bullet">
///         <item>
///             A tag's VALUE goes into a 65,536-byte buffer when the engine maps it. The 2018 build's
///             buffer was 8,192 bytes, and a value between the two loads in the shipped game.
///         </item>
///         <item>
///             An object's NAME goes into a 128-byte buffer to be uppercased and hashed.
///         </item>
///     </list>
///     <para>
///         The assert is what a debug build gives you. Without it nothing checks the length, so
///         overlong text runs off the end of the buffer - which is why this is an Error.
///     </para>
///     <para>
///         Measured on the shipped corpus: longest tag value 2,535 characters (an AI equation in
///         <c>Basiclandequations.xml</c>), longest object name 76. Vanilla is clear of both, but the
///         value limit is the one a mod can plausibly reach.
///     </para>
/// </remarks>
public sealed class EngineTextLimitTest
{
    private const string Uri = "file:///units/Units.xml";

    [Fact]
    public void A_value_at_the_limit_is_reported()
    {
        var fact = Assert.Single(Fact(new string('9', 65536)));

        Assert.Equal(65536, fact.Limit);
        Assert.Equal(65536, fact.ByteCount);
        // 65,536 bytes against a last-legal 65,535: exactly one character too many.
        Assert.Equal(1, fact.CharactersOver);
        Assert.Equal(DiagnosticLevel.Error, Report(fact).Severity);
    }

    /// <summary>The check is <c>size() &lt; 0x10000</c>, so 65,535 is the last legal length.</summary>
    [Fact]
    public void A_value_one_short_of_the_limit_is_not_an_error()
    {
        Assert.Equal(DiagnosticLevel.Warning,
            Report(Assert.Single(Fact(new string('9', 65535)))).Severity);
    }

    /// <summary>
    ///     The 2018 build's buffer was 8,192 bytes. The shipped game takes a value well past that, so
    ///     reporting it would tell the author the game will not load when it does.
    /// </summary>
    [Fact]
    public void A_value_over_the_2018_limit_is_silent()
    {
        Assert.Empty(Fact(new string('9', 9000)));
    }

    [Fact]
    public void An_ordinary_value_is_silent()
    {
        Assert.Empty(Fact("5.0"));
    }

    /// <summary>
    ///     The engine tests <c>std::string::size()</c> and copies BYTES. A value can sit well under
    ///     the limit in characters and still overflow - measuring characters would wave it through.
    /// </summary>
    [Fact]
    public void Multi_byte_text_is_measured_in_bytes()
    {
        // Each of these is three bytes in UTF-8, so 22,000 characters is 66,000 bytes - comfortably
        // under the limit by the wrong ruler and over it by the right one.
        var fact = Assert.Single(Fact(new string('\u20ac', 22000)));

        Assert.Equal(66000, fact.ByteCount);
        Assert.Equal(DiagnosticLevel.Error, Report(fact).Severity);
    }

    /// <summary>
    ///     The overage is CONVERTED, not relabelled. 22,000 three-byte characters is 66,000 bytes,
    ///     which is 465 bytes over - but only 155 characters need deleting to fix it, and telling
    ///     someone to remove 465 would have them delete three times what they need to.
    /// </summary>
    [Fact]
    public void The_overage_is_in_characters_not_bytes()
    {
        var fact = Assert.Single(Fact(new string('\u20ac', 22000)));

        Assert.Equal(155, fact.CharactersOver);
        Assert.Equal(66000, fact.ByteCount);
        Assert.Contains("155 characters too long", Report(fact).Message, StringComparison.Ordinal);
    }

    /// <summary>Bytes are the engine's unit and have no business in the message.</summary>
    [Theory]
    [InlineData(70000)]
    [InlineData(60000)]
    public void The_message_never_mentions_bytes(int length)
    {
        var message = Report(Assert.Single(Fact(new string('9', length)))).Message;

        Assert.DoesNotContain("byte", message, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("characters", message, StringComparison.Ordinal);
    }

    /// <summary>
    ///     These limits are reached by accumulation, so the warning arrives while there is still
    ///     room to act - and says how much room.
    /// </summary>
    [Fact]
    public void Approaching_the_limit_warns_with_the_headroom()
    {
        var d = Report(Assert.Single(Fact(new string('9', 60000))));

        Assert.Equal(DiagnosticLevel.Warning, d.Severity);
        Assert.Equal(DiagnosticIds.EngineTextLimitApproaching, d.Id);
        Assert.Contains("room for 5,535 more characters", d.Message, StringComparison.Ordinal);
    }

    /// <summary>Below the warning threshold nothing is said at all.</summary>
    [Fact]
    public void Comfortably_inside_the_limit_is_silent()
    {
        Assert.Empty(Fact(new string('9', 58000)));
    }

    /// <summary>How far over, in the unit the author can act on.</summary>
    [Fact]
    public void The_error_says_how_much_too_long_it_is()
    {
        Assert.Contains("4,465 characters too long", Report(Assert.Single(Fact(new string('9', 70000)))).Message,
            StringComparison.Ordinal);
    }

    [Fact]
    public void The_report_names_the_tag()
    {
        Assert.Contains("HardPoints", Assert.Single(Fact(new string('9', 70000))).Subject,
            StringComparison.Ordinal);
    }

    private static XmlDiagnosticResult Report(EngineTextLimitFact fact)
    {
        return Assert.Single(new EngineTextLimitHandler().Handle(fact, XmlHandlerTestFixtures.EmptyCtx));
    }

    /// <summary>
    ///     The limit binds the tag's TYPE, not just its text - so a scalar never reports, however
    ///     long it is.
    /// </summary>
    /// <remarks>
    ///     The engine's tag-value mapper is one switch on the type code, so the copy into the buffer
    ///     belongs to individual cases, every one of them a composite. A <c>Float</c> is read straight
    ///     out of the node and never copied, so reporting the limit on it would be wider than the
    ///     engine. Nothing reachable turns on this - vanilla's longest value is 2,535 and no scalar
    ///     approaches 65,536 - but the claim has to be true.
    /// </remarks>
    [Fact]
    public void A_scalar_is_never_reported_however_long_it_is()
    {
        var facts = Produce($"<Root><Max_Speed>{new string('9', 70000)}</Max_Speed></Root>")
            .OfType<EngineTextLimitFact>()
            .ToList();

        Assert.Empty(facts);
    }

    /// <summary>The composite alongside it, same length, so the contrast is the TYPE and nothing else.</summary>
    [Fact]
    public void The_same_text_in_a_composite_tag_is_reported()
    {
        Assert.NotEmpty(Fact(new string('9', 70000)));
    }

    private static IReadOnlyList<EngineTextLimitFact> Fact(string value)
    {
        return Produce($"<Root><HardPoints>{value}</HardPoints></Root>")
            .OfType<EngineTextLimitFact>()
            .ToList();
    }

    private static IReadOnlyList<XmlFact> Produce(string xml)
    {
        var producer = new XmlDocumentFactProducer(
            new FileHelper(new MockFileSystem()),
            LimitSchema.Build(),
            new EmptyFileTypeRegistry(),
            new XmlStructuralValidator(),
            []);

        return producer.Produce(xml, Uri);
    }

    private static class LimitSchema
    {
        private static readonly XmlTagDefinition HardPoints = new()
        {
            Tag = "HardPoints", ValueType = XmlValueType.NameReferenceList
        };

        // A scalar, for the narrowing: its case in the engine's tag-value mapper never copies into the buffer.
        private static readonly XmlTagDefinition MaxSpeed = new()
        {
            Tag = "Max_Speed", ValueType = XmlValueType.Float
        };

        public static FakeSchemaProvider Build()
        {
            return new SchemaProviderBuilder()
                .WithTag(HardPoints)
                .WithTag(MaxSpeed)
                .Build();
        }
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