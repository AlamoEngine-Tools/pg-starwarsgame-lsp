// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.DependencyInjection;
using OmniSharp.Extensions.LanguageServer.Protocol.Server;
using OmniSharp.Extensions.LanguageServer.Protocol.Server.WorkDone;
using OmniSharp.Extensions.LanguageServer.Server;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Xml.Validation;

namespace PG.StarWarsGame.LSP.Server.Tests;

/// <summary>
///     A handler that names the value types it reads is offered the values of those types and no
///     others. So each registered one must have nothing to say about a value of any other type: a
///     handler that names fewer types than it acts on would lose a problem it reports.
/// </summary>
/// <remarks>
///     Over the handlers the server registers, not over a list kept here, so a handler added later is
///     held to it without anyone remembering to.
///     <para>
///         A handler decides by more than the value type - what the tag references, the enum it names,
///         the values it allows - so each type is tried in every such shape. The first version tried
///         a bare tag only and passed the enum handler, which named one type and checked the tokens
///         of three more.
///     </para>
/// </remarks>
public sealed class ValueHandlerTypesContractTest
{
    /// <summary>Values of the shapes the handlers parse: empty, numbers, words, lists, pairs, a key, a path.</summary>
    private static readonly string[] Samples =
    [
        "", "0", "1", "-1", "1.5", "abc", "A, B", "A | B", "Yes", "True", "TEXT_KEY", "data/art/a.tga",
        "1, 2, 3", "0.5, 0.5", "A, 1.0, B, 2.0", "200%"
    ];

    /// <summary>A tag of <paramref name="type" /> in every shape a handler is known to decide by.</summary>
    private static IEnumerable<XmlTagDefinition> Shapes(XmlValueType type)
    {
        var bare = new XmlTagDefinition { Tag = "Probe", ValueType = type };
        yield return bare with { AllowedValues = ["Known"] };
        foreach (var semantic in Enum.GetValues<TagSemanticType>())
            yield return bare with { SemanticType = semantic };
        foreach (var reference in Enum.GetValues<ReferenceKind>())
        {
            yield return bare with { ReferenceKind = reference };
            foreach (var kind in Enum.GetValues<EnumKind>())
                yield return bare with
                {
                    ReferenceKind = reference,
                    Enum = new EnumDefinition
                    {
                        Name = "ProbeEnum", Kind = kind, Values = [new EnumValueDefinition { Name = "Known" }]
                    }
                };
        }
    }

    [Fact]
    public void AHandlerThatNamesItsValueTypes_SaysNothingAboutAValueOfAnotherType()
    {
        var options = new LanguageServerOptions();
        ServerConfigurator.Apply(options);
        options.Services.AddSingleton<ILanguageServerFacade>(_ => null!);
        options.Services.AddSingleton<IServerWorkDoneManager>(_ => null!);
        using var provider = options.Services.BuildServiceProvider();
        const string uri = "file:///c:/mod/data/xml/probe.xml";
        var ctx = new DiagnosticsContext(new SchemaProviderBuilder().Build(), GameIndex.Empty, uri, "en")
        {
            Messages = ResxMessageCatalog.Server("en")
        };

        // A handler asked for by name is offered a value whatever its type, so only the others are held.
        var typed = provider.GetServices<IXmlDiagnosticsHandler>()
            .Where(h => h is not IXmlNamedDiagnosticsHandler && h.FactType == typeof(XmlTagValueFact))
            .Where(h => h.HandledValueTypes.Any())
            .ToList();
        Assert.NotEmpty(typed);

        var broken = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var handler in typed)
        {
            var named = handler.HandledValueTypes.ToHashSet();
            foreach (var type in Enum.GetValues<XmlValueType>().Where(t => !named.Contains(t)))
            foreach (var tag in Shapes(type))
            foreach (var raw in Samples)
            {
                var fact = new XmlTagValueFact(uri, 0, 0, raw.Length, tag, raw);
                if (handler.Handle(fact, ctx).Any())
                    broken.Add($"{handler.GetType().Name} names {string.Join(", ", named.Order())} " +
                               $"and reports on a value of type {type}");
            }
        }

        Assert.True(broken.Count == 0, string.Join("\n", broken));
    }
}
