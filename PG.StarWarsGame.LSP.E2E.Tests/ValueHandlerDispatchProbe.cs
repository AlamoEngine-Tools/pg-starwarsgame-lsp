// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using OmniSharp.Extensions.LanguageServer.Protocol.Server;
using OmniSharp.Extensions.LanguageServer.Protocol.Server.WorkDone;
using OmniSharp.Extensions.LanguageServer.Server;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server;
using PG.StarWarsGame.LSP.Server.Project;
using PG.StarWarsGame.LSP.Server.Startup;
using PG.StarWarsGame.LSP.Xml;
using PG.StarWarsGame.LSP.Xml.Util;
using PG.StarWarsGame.LSP.Xml.Validation;

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     What offering the facts of a workspace to the diagnostics handlers costs, and what comes out:
///     the handlers a fact is offered to, the time the checks of every XML file take, and a digest of
///     every problem found. A measurement rig, not a gate - it runs only with
///     <c>AET_PROBE_DISPATCH=1</c> and prints.
/// </summary>
/// <remarks>
///     The digest is what a change to the dispatch is held to: the same problems, to the character,
///     over every XML file of a shipped workspace.
/// </remarks>
[Trait("Category", "E2E")]
public sealed class ValueHandlerDispatchProbe(ITestOutputHelper output)
{
    private const string ProbeVariable = "AET_PROBE_DISPATCH";

    [Theory]
    [InlineData("foc")]
    [InlineData("eaw")]
    public async Task MeasureDispatch(string corpus)
    {
        if (Environment.GetEnvironmentVariable(ProbeVariable) is not { Length: > 0 })
            throw new Exception($"$XunitDynamicSkip$Set {ProbeVariable}=1 to run this measurement.");
        var root = LspTestEnvironment.RepositoryRoot
                   ?? throw new InvalidOperationException("No solution above the test binaries.");
        var workspace = Path.Combine(root, corpus);
        using var cts = new CancellationTokenSource(TimeSpan.FromMinutes(8));

        var options = ServerConfigurator.Apply(new LanguageServerOptions());
        options.Services.AddSingleton<ILanguageServerFacade>(_ => null!);
        options.Services.AddSingleton<IServerWorkDoneManager>(_ => null!);
        await using var provider = options.Services.BuildServiceProvider();
        provider.GetRequiredService<ILspConfigurationProvider>().LoadFrom(JsonSerializer.SerializeToElement(new
        {
            workspaceRoot = workspace,
            schemaLocalPath = LspTestEnvironment.SchemaLocalPath,
            gamePath = LspTestEnvironment.GamePath,
            baselineLocalPath = LspTestEnvironment.BaselineLocalPath,
            locale = LspTestEnvironment.Locale
        }));
        await Task.WhenAll(
            provider.GetRequiredService<ISchemaBootstrapper>().LoadAsync(cts.Token),
            provider.GetRequiredService<IBaselineBootstrapper>().LoadAsync(
                provider.GetRequiredService<ITargetGameProbe>().Probe([workspace]), cts.Token));
        await provider.GetRequiredService<IModProjectReloadService>().LoadAsync([workspace], cts.Token);

        var index = provider.GetRequiredService<IGameIndexService>().Current;
        var texts = provider.GetRequiredService<IDocumentTextSource>();
        var parses = provider.GetRequiredService<IXmlParseCache>();
        var producers = provider.GetServices<IXmlFactProducer>().ToList();
        var handlers = provider.GetServices<IXmlDiagnosticsHandler>().ToList();
        var registry = (XmlDiagnosticsHandlerRegistry)provider.GetRequiredService<IXmlDiagnosticsHandlerRegistry>();
        var collector = provider.GetRequiredService<IXmlDiagnosticsCollector>();

        var documents = index.Documents.Keys
            .Where(uri => uri.EndsWith(".xml", StringComparison.OrdinalIgnoreCase))
            .Order(StringComparer.Ordinal)
            .Select(uri => (Uri: uri, texts.GetText(uri)?.Text))
            .Where(d => d.Text is not null)
            .Select(d => (d.Uri, Text: d.Text!))
            .ToList();

        // The handlers: how many there are, and how many of those that read a tag's value say which
        // value types they read.
        var forValues = handlers
            .Where(h => h is not IXmlNamedDiagnosticsHandler && h.FactType == typeof(XmlTagValueFact))
            .ToList();
        output.WriteLine(
            $"{corpus}: {handlers.Count} handlers, {handlers.OfType<IXmlNamedDiagnosticsHandler>().Count()} by name, " +
            $"{forValues.Count} for a tag's value, {forValues.Count(h => h.HandledValueTypes.Any())} of them typed");

        // The offers: every fact of every document, and the handlers it is offered to.
        long facts = 0, values = 0, offers = 0, valueOffers = 0;
        foreach (var (uri, text) in documents)
        {
            var parsed = parses.GetOrParse(uri, text);
            foreach (var producer in producers.Where(p => p.AppliesTo(uri)))
            foreach (var fact in producer.Produce(uri, parsed, index))
            {
                var offered = registry.HandlersFor(fact).Count();
                facts++;
                offers += offered;
                if (fact is not XmlTagValueFact) continue;
                values++;
                valueOffers += offered;
            }
        }

        output.WriteLine(
            $"{corpus}: {documents.Count} files, {facts} facts offered {offers} times; " +
            $"{values} tag values offered {valueOffers} times, {(values == 0 ? 0 : (double)valueOffers / values):F1} each");

        // The result: every problem of every file, as one digest.
        var lines = documents
            .SelectMany(document => collector.Collect(document.Uri, document.Text, index).Select(d =>
                $"{document.Uri}|{d.Range.Start.Line}:{d.Range.Start.Character}-{d.Range.End.Line}:" +
                $"{d.Range.End.Character}|{d.Severity}|{d.Code?.String}|{d.Message}"))
            .ToList();
        lines.Sort(StringComparer.Ordinal);
        var digest = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\n', lines))));
        output.WriteLine($"{corpus}: {lines.Count} problems, digest {digest[..16]}");

        // The time: the checks of every file, best of three passes after the pass above warmed them.
        var best = double.MaxValue;
        for (var round = 0; round < 3; round++)
        {
            var watch = Stopwatch.StartNew();
            foreach (var (uri, text) in documents) collector.Collect(uri, text, index);
            watch.Stop();
            best = Math.Min(best, watch.Elapsed.TotalMilliseconds);
        }

        var largest = documents.MaxBy(d => d.Text.Length);
        var bestOne = double.MaxValue;
        for (var round = 0; round < 5; round++)
        {
            var watch = Stopwatch.StartNew();
            collector.Collect(largest.Uri, largest.Text, index);
            watch.Stop();
            bestOne = Math.Min(bestOne, watch.Elapsed.TotalMilliseconds);
        }

        output.WriteLine(
            $"{corpus}: every file checked in {best:F0} ms; the largest, " +
            $"{GamePaths.FileName(largest.Uri)} ({largest.Text.Length / 1024} KB), in {bestOne:F0} ms");
    }
}
