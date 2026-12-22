// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>
///     Offers each fact to the handlers that read it, in the order they were registered.
/// </summary>
/// <remarks>
///     A tag's value goes to the handlers that name its value type and to those that name none.
///     Offered to every handler of the fact type instead, each value went to all 85 of them, where a
///     handful read its type: 16.9 million calls for the 199,338 values of the expansion's XML
///     (measured 2026-12-22). What a handler names in
///     <see cref="IXmlDiagnosticsHandler.HandledValueTypes" /> is therefore a contract, held by a test
///     over the registered handlers: it has nothing to say about a value of any other type.
/// </remarks>
public sealed class XmlDiagnosticsHandlerRegistry : IXmlDiagnosticsHandlerRegistry
{
    private static readonly Offer[] None = [];

    // The handlers of each fact type that no tag asks for by name.
    private readonly Dictionary<Type, Offer[]> _byFactType;
    private readonly Dictionary<string, Offer[]> _byValidationId;

    // For a tag's value, by its type: the handlers that name the type and those that name none. A
    // type no handler names is not in here; its values go to _forAnyValue.
    private readonly Dictionary<XmlValueType, Offer[]> _byValueType;
    private readonly Offer[] _forAnyValue;

    public XmlDiagnosticsHandlerRegistry(IEnumerable<IXmlDiagnosticsHandler> handlers)
    {
        var handlerList = handlers.ToList();
        _byFactType = handlerList
            .Where(h => h is not IXmlNamedDiagnosticsHandler)
            .GroupBy(h => h.FactType)
            .ToDictionary(g => g.Key, g => g.Select(h => new Offer(h)).ToArray());

        // Read once: a handler builds the list of its types on every read.
        var forValues = _byFactType.GetValueOrDefault(typeof(XmlTagValueFact), None)
            .Select(offer => (Offer: offer, Types: offer.Handler.HandledValueTypes.ToHashSet()))
            .ToList();
        _forAnyValue = [.. forValues.Where(h => h.Types.Count == 0).Select(h => h.Offer)];
        _byValueType = forValues.SelectMany(h => h.Types).Distinct().ToDictionary(
            type => type,
            type => forValues.Where(h => h.Types.Count == 0 || h.Types.Contains(type)).Select(h => h.Offer)
                .ToArray());

        _byValidationId = handlerList.OfType<IXmlNamedDiagnosticsHandler>()
            .GroupBy(named => named.ValidationId, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.Select(named => new Offer(named)).ToArray(),
                StringComparer.OrdinalIgnoreCase);
    }

    public IEnumerable<XmlDiagnosticResult> Dispatch(XmlFact fact, DiagnosticsContext ctx)
    {
        foreach (var offer in OffersFor(fact))
        {
            // A result gets its id once. A handler built on XmlDiagnosticsHandler<TFact> has given
            // it; an implementation of the bare interface, which a test may register, gets it here.
            if (offer.StampsItsOwn)
            {
                foreach (var result in offer.Handler.Handle(fact, ctx))
                    yield return result;
                continue;
            }

            foreach (var result in offer.Handler.Handle(fact, ctx))
            {
                XmlResultChecks.ThrowIfIdless(offer.Handler, result);
                yield return result.Id is null && offer.Handler.DefaultId is { } id ? result with { Id = id } : result;
            }
        }
    }

    /// <summary>The handlers <paramref name="fact" /> is offered to, in the order they run.</summary>
    public IEnumerable<IXmlDiagnosticsHandler> HandlersFor(XmlFact fact)
    {
        return OffersFor(fact).Select(offer => offer.Handler);
    }

    private Offer[] OffersFor(XmlFact fact)
    {
        var defaults = fact is XmlTagValueFact value
            ? _byValueType.GetValueOrDefault(value.Tag.ValueType, _forAnyValue)
            : _byFactType.GetValueOrDefault(fact.GetType(), None);
        if (fact is not XmlTagValueFact { Tag.ValidationOverride: { } ov })
            return defaults;

        // A tag that asks for a handler by name gets it whatever the value's type.
        var asked = _byValidationId.GetValueOrDefault(ov.ValidationId, None)
            .Where(offer => offer.Handler.FactType == fact.GetType());

        return ov.Mode switch
        {
            ValidationOverrideMode.Replace => [.. asked],
            ValidationOverrideMode.Additive when ov.Order == ValidationOverrideOrder.Prepend =>
                [.. asked, .. defaults],
            _ => [.. defaults, .. asked]
        };
    }

    /// <summary>A handler, and whether it gives its results their id itself.</summary>
    private readonly record struct Offer(IXmlDiagnosticsHandler Handler)
    {
        public bool StampsItsOwn { get; } = DerivesFromTheTypedBase(Handler.GetType());

        private static bool DerivesFromTheTypedBase(Type? type)
        {
            for (; type is not null; type = type.BaseType)
                if (type.IsGenericType && type.GetGenericTypeDefinition() == typeof(XmlDiagnosticsHandler<>))
                    return true;
            return false;
        }
    }
}
