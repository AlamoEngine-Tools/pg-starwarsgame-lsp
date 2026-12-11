// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.DependencyInjection;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;
using PG.StarWarsGame.LSP.Xml.Validation;

namespace PG.StarWarsGame.LSP.Xml.Tests.Diagnostics;

/// <summary>
///     The rule that makes suppression-by-id complete (#68): no diagnostic reaches the client
///     without a code. A result names its id, or its handler's
///     <see cref="IXmlDiagnosticsHandler.DefaultId" /> stamps one; a handler whose every result
///     names its own has no default, because there is no single kind it reports.
/// </summary>
public sealed class DiagnosticIdCoverageTest
{
    private static readonly XmlTagDefinition Tag = XmlHandlerTestFixtures.MakeTag("X", XmlValueType.Float);

    private static IReadOnlyList<IXmlDiagnosticsHandler> RegisteredHandlers()
    {
        var services = new ServiceCollection();
        services.AddXmlLanguageServices();
        // The one handler dependency the server supplies rather than the Xml project.
        services.AddSingleton<IStoryDialogScope>(new FakeStoryDialogScope());
        return services.BuildServiceProvider().GetServices<IXmlDiagnosticsHandler>().ToList();
    }

    [Fact]
    public void AResultWithoutAnId_FromAHandlerWithoutADefault_IsRefused()
    {
#if !DEBUG
        Assert.Skip("The check is [Conditional(\"DEBUG\")]: a Release build carries none.");
#endif
        var handler = new NoDefault(new XmlDiagnosticResult("m", Level: DiagnosticLevel.Warning));

        var thrown = Assert.Throws<InvalidOperationException>(() => Run(handler));
        Assert.Contains(nameof(NoDefault), thrown.Message);
    }

    [Fact]
    public void AHandlerWithoutADefault_ReportsTheIdsItsResultsName()
    {
        var handler = new NoDefault(new XmlDiagnosticResult("m", Id: DiagnosticIds.ListMapItemNamesAKey));

        Assert.Equal(DiagnosticIds.ListMapItemNamesAKey, Assert.Single(Run(handler)).Id);
    }

    private static List<XmlDiagnosticResult> Run(IXmlDiagnosticsHandler handler)
    {
        return handler.Handle(XmlHandlerTestFixtures.MakeFact(Tag, "1"), XmlHandlerTestFixtures.EmptyCtx).ToList();
    }

    private sealed class NoDefault(XmlDiagnosticResult result) : XmlDiagnosticsHandler<XmlTagValueFact>
    {
        protected override IEnumerable<XmlDiagnosticResult> Handle(XmlTagValueFact fact, DiagnosticsContext ctx)
        {
            return [result];
        }
    }

    // Two diagnostics are built directly by XmlDiagnosticsPublisher instead of by a handler - the
    // story chain's and the story graph's, which arrive as problems rather than facts - so the
    // reflection check above cannot see them, and they are exactly the ones that would quietly ship
    // without a code. Source-level, because there is no runtime seam that enumerates them.
    [Fact]
    public void EveryPublisherBuiltDiagnostic_SetsACode()
    {
        // Each `new Diagnostic { ... }` object initialiser must assign Code.
        var blocks = ObjectInitialisers.Bodies(File.ReadAllText(PublisherSourcePath()), "Diagnostic");
        var uncoded = blocks
            .Select((body, i) => (Index: i + 1, Body: body))
            .Where(b => !b.Body.Contains("Code =", StringComparison.Ordinal))
            .Select(b => $"#{b.Index}")
            .ToList();

        // A source-scanning check that matches nothing passes for the wrong reason. The publisher
        // has always built several of these by hand; if that ever reaches zero, this test has
        // stopped looking rather than started being satisfied.
        Assert.NotEmpty(blocks);
        Assert.Empty(uncoded);
    }

    private static string PublisherSourcePath()
    {
        var dir = AppContext.BaseDirectory;
        while (dir is not null && !Directory.Exists(Path.Combine(dir, "PG.StarWarsGame.LSP.Xml")))
            dir = Path.GetDirectoryName(dir);

        Assert.NotNull(dir);
        return Path.Combine(dir, "PG.StarWarsGame.LSP.Xml", "XmlDiagnosticsPublisher.cs");
    }

    // Two handlers sharing a default id would make them indistinguishable to a suppression, and
    // the user could not silence one without the other.
    [Fact]
    public void DefaultIds_AreNotSharedBetweenHandlers()
    {
        var shared = RegisteredHandlers()
            .Where(h => h.DefaultId is not null)
            .GroupBy(h => h.DefaultId!.Value)
            .Where(g => g.Select(h => h.GetType()).Distinct().Count() > 1)
            .Select(g => $"{g.Key} <- {string.Join(", ", g.Select(h => h.GetType().Name).Distinct())}")
            .ToList();

        Assert.Empty(shared);
    }
}