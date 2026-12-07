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

    [Fact]
    public void DispatchAll_EmptyFacts_ReturnsEmpty()
    {
        var registry = new XmlDiagnosticsHandlerRegistry([]);

        Assert.Empty(registry.DispatchAll([], EmptyCtx));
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

        registry.Dispatch(fact, EmptyCtx);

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

    [Fact]
    public void DispatchAll_MultipleFacts_AggregatesAllResults()
    {
        var registry = new XmlDiagnosticsHandlerRegistry(
        [
            new LambdaHandler<XmlTagValueFact>((f, _) =>
                [new XmlDiagnosticResult($"warn:{f.RawValue}", Level: DiagnosticLevel.Warning)])
        ]);

        var facts = new XmlFact[]
        {
            new XmlTagValueFact("file:///test.xml", 0, 0, 1, FloatTag, "x"),
            new XmlTagValueFact("file:///test.xml", 1, 0, 1, FloatTag, "y")
        };

        var results = registry.DispatchAll(facts, EmptyCtx).ToList();

        Assert.Equal(2, results.Count);
        Assert.Contains(results, r => r.Message == "warn:x");
        Assert.Contains(results, r => r.Message == "warn:y");
    }

    // ── dispatch ignores HandledValueType ─────────────────────────────────────

    [Fact]
    public void Dispatch_KeysOnFactTypeOnly_IgnoresHandledValueType()
    {
        // Two handlers for the same fact type but with different HandledValueType overrides.
        // Dispatch must invoke BOTH - it keys on FactType, never on HandledValueType.
        var calledBoolean = false;
        var calledFloat = false;
        var registry = new XmlDiagnosticsHandlerRegistry(
        [
            new TypedLambdaHandler(XmlValueType.Boolean, (_, _) =>
            {
                calledBoolean = true;
                return [];
            }),
            new TypedLambdaHandler(XmlValueType.Float, (_, _) =>
            {
                calledFloat = true;
                return [];
            })
        ]);

        // Fact value type matches neither handler's HandledValueType.
        var rgbaTag = new XmlTagDefinition { Tag = "Color", ValueType = XmlValueType.RGBA };
        var fact = new XmlTagValueFact("file:///test.xml", 0, 0, 3, rgbaTag, "x");

        _ = registry.Dispatch(fact, EmptyCtx).ToList();

        Assert.True(calledBoolean, "Boolean-typed handler should still be dispatched.");
        Assert.True(calledFloat, "Float-typed handler should still be dispatched.");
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