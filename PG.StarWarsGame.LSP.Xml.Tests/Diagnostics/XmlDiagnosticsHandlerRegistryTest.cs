// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Xml.Validation;

namespace PG.StarWarsGame.LSP.Xml.Tests.Diagnostics;

public sealed class XmlDiagnosticsHandlerRegistryTest
{
    private static readonly XmlTagDefinition FloatTag =
        new() { Tag = "Speed", ValueType = XmlValueType.Float };

    private static readonly DiagnosticsContext EmptyCtx = new(
        new SchemaProviderBuilder().Build(),
        GameIndex.Empty,
        "file:///test.xml",
        "en") { Messages = TestCatalogues.English };

    // ── empty registry ───────────────────────────────────────────────────────

    [Fact]
    public void Dispatch_NoHandlers_ReturnsEmpty()
    {
        var registry = new XmlDiagnosticsHandlerRegistry([]);
        var fact = new XmlTagValueFact("file:///test.xml", 0, 0, 5, FloatTag, "bad");

        Assert.Empty(registry.Dispatch(fact, EmptyCtx));
    }

    // ── routing ──────────────────────────────────────────────────────────────

    [Fact]
    public void Dispatch_HandlerForWrongFactType_NotCalled()
    {
        var called = false;
        var registry = new XmlDiagnosticsHandlerRegistry(
        [
            new LambdaHandler<XmlNotesFact>((_, _) =>
            {
                called = true;
                return [];
            })
        ]);
        var fact = new XmlTagValueFact("file:///test.xml", 0, 0, 5, FloatTag, "bad");

        // Read to the end: the results are made as they are read, so an unread answer calls nobody.
        _ = registry.Dispatch(fact, EmptyCtx).ToList();

        Assert.False(called);
    }

    [Fact]
    public void Dispatch_HandlerForCorrectFactType_ReturnsResult()
    {
        var result = new XmlDiagnosticResult("bad value", Level: DiagnosticLevel.Error);
        var registry = new XmlDiagnosticsHandlerRegistry(
            [new LambdaHandler<XmlTagValueFact>((_, _) => [result])]);
        var fact = new XmlTagValueFact("file:///test.xml", 0, 0, 3, FloatTag, "bad");

        var results = registry.Dispatch(fact, EmptyCtx).ToList();

        var single = Assert.Single(results);
        Assert.Equal("bad value", single.Message);
        Assert.Equal(DiagnosticLevel.Error, single.Severity);
    }

    [Fact]
    public void Dispatch_MultipleHandlersSameFactType_AllCalled()
    {
        var registry = new XmlDiagnosticsHandlerRegistry(
        [
            new LambdaHandler<XmlTagValueFact>((_, _) => [new XmlDiagnosticResult("h1", Level: DiagnosticLevel.Error)]),
            new LambdaHandler<XmlTagValueFact>((_, _) =>
                [new XmlDiagnosticResult("h2", Level: DiagnosticLevel.Warning)])
        ]);
        var fact = new XmlTagValueFact("file:///test.xml", 0, 0, 3, FloatTag, "bad");

        var results = registry.Dispatch(fact, EmptyCtx).ToList();

        Assert.Equal(2, results.Count);
        Assert.Contains(results, r => r.Message == "h1");
        Assert.Contains(results, r => r.Message == "h2");
    }

    // ── a result gets its id once ────────────────────────────────────────────

    [Fact]
    public void AResultOfAHandlerOnTheTypedBase_CarriesTheIdTheHandlerGaveIt()
    {
        var registry = new XmlDiagnosticsHandlerRegistry(
        [
            new LambdaHandler<XmlTagValueFact>((_, _) => [new XmlDiagnosticResult("m", Level: DiagnosticLevel.Error)])
        ]);

        var result = Assert.Single(registry.Dispatch(ValueOf(XmlValueType.Float), EmptyCtx));

        Assert.Equal(FakeDiagnosticIds.Unlisted, result.Id);
    }

    [Fact]
    public void AResultOfAHandlerOfTheBareInterface_GetsItsIdFromTheRegistry()
    {
        var registry = new XmlDiagnosticsHandlerRegistry([new BareHandler()]);

        var result = Assert.Single(registry.Dispatch(ValueOf(XmlValueType.Float), EmptyCtx));

        Assert.Equal(FakeDiagnosticIds.Unlisted, result.Id);
    }

    // ── context forwarded ────────────────────────────────────────────────────

    [Fact]
    public void Dispatch_ContextPassedToHandler()
    {
        DiagnosticsContext? received = null;
        var registry = new XmlDiagnosticsHandlerRegistry(
        [
            new LambdaHandler<XmlTagValueFact>((_, c) =>
            {
                received = c;
                return [];
            })
        ]);
        var fact = new XmlTagValueFact("file:///test.xml", 0, 0, 3, FloatTag, "bad");

        _ = registry.Dispatch(fact, EmptyCtx).ToList();

        Assert.Same(EmptyCtx, received);
    }

    // ── validationOverride routing ────────────────────────────────────────────────

    private static XmlTagDefinition TagWithOverride(
        string validationId,
        ValidationOverrideMode mode = ValidationOverrideMode.Additive,
        ValidationOverrideOrder order = ValidationOverrideOrder.Append)
    {
        return new XmlTagDefinition
        {
            Tag = "Damage",
            ValueType = XmlValueType.Float,
            ValidationOverride = new TagValidationOverride { ValidationId = validationId, Mode = mode, Order = order }
        };
    }

    // ── a value goes to the handlers of its type ────────────────────────────
    //
    // Every value was offered to every handler that reads a tag's value: 85 calls for each of the
    // 199,338 values in the expansion's XML (measured 2026-12-22), where a handful read its type.

    private static XmlTagValueFact ValueOf(XmlValueType type)
    {
        return new XmlTagValueFact("file:///test.xml", 0, 0, 3, new XmlTagDefinition { Tag = "T", ValueType = type },
            "1.0");
    }

    /// <summary>Three handlers that write their name when called: one for floats, one for any value, one for booleans.</summary>
    private static XmlDiagnosticsHandlerRegistry FloatAnyBoolean(List<string> called)
    {
        return new XmlDiagnosticsHandlerRegistry(
        [
            new TypedLambdaHandler(XmlValueType.Float, (_, _) =>
            {
                called.Add("float");
                return [];
            }),
            new LambdaHandler<XmlTagValueFact>((_, _) =>
            {
                called.Add("any");
                return [];
            }),
            new TypedLambdaHandler(XmlValueType.Boolean, (_, _) =>
            {
                called.Add("boolean");
                return [];
            })
        ]);
    }

    [Theory]
    [InlineData(XmlValueType.Float, new[] { "float", "any" })]
    [InlineData(XmlValueType.Boolean, new[] { "any", "boolean" })]
    // No handler names this type: the value goes to those that name none.
    [InlineData(XmlValueType.AudioParamInt, new[] { "any" })]
    public void AValue_IsOfferedToTheHandlersOfItsTypeAndToThoseThatNameNone_InTheirOrder(XmlValueType type,
        string[] expected)
    {
        var called = new List<string>();
        var registry = FloatAnyBoolean(called);

        _ = registry.Dispatch(ValueOf(type), EmptyCtx).ToList();

        Assert.Equal(expected, called);
        Assert.Equal(expected.Length, registry.HandlersFor(ValueOf(type)).Count());
    }

    [Fact]
    public void AHandlerThatNamesSeveralTypes_IsOfferedAValueOfEach()
    {
        var registry = new XmlDiagnosticsHandlerRegistry(
            [new SeveralTypesHandler(XmlValueType.Float, XmlValueType.Boolean)]);

        Assert.Single(registry.HandlersFor(ValueOf(XmlValueType.Float)));
        Assert.Single(registry.HandlersFor(ValueOf(XmlValueType.Boolean)));
        Assert.Empty(registry.HandlersFor(ValueOf(XmlValueType.AudioParamInt)));
    }

    // A tag that asks for a handler by name gets it whatever the value's type, and beside it only the
    // handlers of that type.
    [Fact]
    public void AValueWithANamedCheck_KeepsItsOrderOverTheHandlersOfItsType()
    {
        var called = new List<string>();
        var registry = new XmlDiagnosticsHandlerRegistry(
        [
            new TypedLambdaHandler(XmlValueType.Boolean, (_, _) =>
            {
                called.Add("boolean");
                return [];
            }),
            new TypedLambdaHandler(XmlValueType.Float, (_, _) =>
            {
                called.Add("float");
                return [];
            }),
            new NamedLambdaHandler<XmlTagValueFact>("by-name", (_, _) =>
            {
                called.Add("named");
                return [];
            })
        ]);
        var fact = new XmlTagValueFact("file:///test.xml", 0, 0, 3,
            TagWithOverride("by-name", ValidationOverrideMode.Additive, ValidationOverrideOrder.Prepend), "1.0");

        _ = registry.Dispatch(fact, EmptyCtx).ToList();

        Assert.Equal(["named", "float"], called);
    }

    [Fact]
    public void NoOverride_AllDefaultHandlersRun()
    {
        var registry = new XmlDiagnosticsHandlerRegistry(
        [
            new LambdaHandler<XmlTagValueFact>((_, _) => [new XmlDiagnosticResult("d1", Level: DiagnosticLevel.Error)]),
            new LambdaHandler<XmlTagValueFact>((_, _) =>
                [new XmlDiagnosticResult("d2", Level: DiagnosticLevel.Warning)])
        ]);
        var fact = new XmlTagValueFact("file:///test.xml", 0, 0, 3, FloatTag, "1.0");

        var results = registry.Dispatch(fact, EmptyCtx).ToList();

        Assert.Equal(2, results.Count);
        Assert.Contains(results, r => r.Message == "d1");
        Assert.Contains(results, r => r.Message == "d2");
    }

    [Fact]
    public void Replace_OnlyNamedHandlerRuns()
    {
        var tag = TagWithOverride("custom-id", ValidationOverrideMode.Replace);
        var registry = new XmlDiagnosticsHandlerRegistry(
        [
            new LambdaHandler<XmlTagValueFact>((_, _) =>
                [new XmlDiagnosticResult("default", Level: DiagnosticLevel.Error)]),
            new NamedLambdaHandler<XmlTagValueFact>("custom-id", (_, _) =>
                [new XmlDiagnosticResult("named", Level: DiagnosticLevel.Warning)])
        ]);
        var fact = new XmlTagValueFact("file:///test.xml", 0, 0, 3, tag, "0");

        var results = registry.Dispatch(fact, EmptyCtx).ToList();

        var single = Assert.Single(results);
        Assert.Equal("named", single.Message);
    }

    [Fact]
    public void Additive_Prepend_NamedRunsFirst()
    {
        var tag = TagWithOverride("custom-id", ValidationOverrideMode.Additive, ValidationOverrideOrder.Prepend);
        var invocationOrder = new List<string>();
        var registry = new XmlDiagnosticsHandlerRegistry(
        [
            new LambdaHandler<XmlTagValueFact>((_, _) =>
            {
                invocationOrder.Add("default");
                return [];
            }),
            new NamedLambdaHandler<XmlTagValueFact>("custom-id", (_, _) =>
            {
                invocationOrder.Add("named");
                return [];
            })
        ]);
        var fact = new XmlTagValueFact("file:///test.xml", 0, 0, 3, tag, "0");

        _ = registry.Dispatch(fact, EmptyCtx).ToList();

        Assert.Equal(["named", "default"], invocationOrder);
    }

    [Fact]
    public void Additive_Append_DefaultRunsFirst()
    {
        var tag = TagWithOverride("custom-id");
        var invocationOrder = new List<string>();
        var registry = new XmlDiagnosticsHandlerRegistry(
        [
            new LambdaHandler<XmlTagValueFact>((_, _) =>
            {
                invocationOrder.Add("default");
                return [];
            }),
            new NamedLambdaHandler<XmlTagValueFact>("custom-id", (_, _) =>
            {
                invocationOrder.Add("named");
                return [];
            })
        ]);
        var fact = new XmlTagValueFact("file:///test.xml", 0, 0, 3, tag, "0");

        _ = registry.Dispatch(fact, EmptyCtx).ToList();

        Assert.Equal(["default", "named"], invocationOrder);
    }

    [Fact]
    public void UnknownValidationId_Replace_NoResults()
    {
        var tag = TagWithOverride("missing-id", ValidationOverrideMode.Replace);
        var registry = new XmlDiagnosticsHandlerRegistry(
        [
            new LambdaHandler<XmlTagValueFact>((_, _) =>
                [new XmlDiagnosticResult("default", Level: DiagnosticLevel.Error)])
        ]);
        var fact = new XmlTagValueFact("file:///test.xml", 0, 0, 3, tag, "0");

        Assert.Empty(registry.Dispatch(fact, EmptyCtx));
    }

    [Fact]
    public void UnknownValidationId_Additive_OnlyDefaultRuns()
    {
        var tag = TagWithOverride("missing-id");
        var registry = new XmlDiagnosticsHandlerRegistry(
        [
            new LambdaHandler<XmlTagValueFact>((_, _) =>
                [new XmlDiagnosticResult("default", Level: DiagnosticLevel.Error)])
        ]);
        var fact = new XmlTagValueFact("file:///test.xml", 0, 0, 3, tag, "0");

        var results = registry.Dispatch(fact, EmptyCtx).ToList();

        var single = Assert.Single(results);
        Assert.Equal("default", single.Message);
    }
}

// ── fakes ────────────────────────────────────────────────────────────────────

file sealed class LambdaHandler<TFact> : XmlDiagnosticsHandler<TFact>
    where TFact : XmlFact
{
    public override DiagnosticId? DefaultId => FakeDiagnosticIds.Unlisted;

    private readonly Func<TFact, DiagnosticsContext, IEnumerable<XmlDiagnosticResult>> _fn;

    public LambdaHandler(Func<TFact, DiagnosticsContext, IEnumerable<XmlDiagnosticResult>> fn)
    {
        _fn = fn;
    }

    protected override IEnumerable<XmlDiagnosticResult> Handle(TFact fact, DiagnosticsContext ctx)
    {
        return _fn(fact, ctx);
    }
}

file sealed class TypedLambdaHandler : XmlDiagnosticsHandler<XmlTagValueFact>
{
    public override DiagnosticId? DefaultId => FakeDiagnosticIds.Unlisted;

    private readonly Func<XmlTagValueFact, DiagnosticsContext, IEnumerable<XmlDiagnosticResult>> _fn;

    public TypedLambdaHandler(XmlValueType handledValueType,
        Func<XmlTagValueFact, DiagnosticsContext, IEnumerable<XmlDiagnosticResult>> fn)
    {
        HandledValueType = handledValueType;
        _fn = fn;
    }

    public override XmlValueType? HandledValueType { get; }

    protected override IEnumerable<XmlDiagnosticResult> Handle(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        return _fn(fact, ctx);
    }
}

file sealed class SeveralTypesHandler(params XmlValueType[] types) : XmlDiagnosticsHandler<XmlTagValueFact>
{
    public override DiagnosticId? DefaultId => FakeDiagnosticIds.Unlisted;

    public override IEnumerable<XmlValueType> HandledValueTypes => types;

    protected override IEnumerable<XmlDiagnosticResult> Handle(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        return [];
    }
}

file sealed class BareHandler : IXmlDiagnosticsHandler
{
    public Type FactType => typeof(XmlTagValueFact);

    public DiagnosticId? DefaultId => FakeDiagnosticIds.Unlisted;

    public IEnumerable<XmlDiagnosticResult> Handle(XmlFact fact, DiagnosticsContext ctx)
    {
        return [new XmlDiagnosticResult("m", Level: DiagnosticLevel.Error)];
    }
}

file sealed class NamedLambdaHandler<TFact> : XmlDiagnosticsHandler<TFact>, IXmlNamedDiagnosticsHandler
    where TFact : XmlFact
{
    public override DiagnosticId? DefaultId => FakeDiagnosticIds.Unlisted;

    private readonly Func<TFact, DiagnosticsContext, IEnumerable<XmlDiagnosticResult>> _fn;

    public NamedLambdaHandler(string validationId,
        Func<TFact, DiagnosticsContext, IEnumerable<XmlDiagnosticResult>> fn)
    {
        ValidationId = validationId;
        _fn = fn;
    }

    public string ValidationId { get; }

    protected override IEnumerable<XmlDiagnosticResult> Handle(TFact fact, DiagnosticsContext ctx)
    {
        return _fn(fact, ctx);
    }
}
