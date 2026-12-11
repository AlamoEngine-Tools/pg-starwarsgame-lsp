// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;
using PG.StarWarsGame.LSP.Xml.Validation;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation;

/// <summary>
///     A result's level is its id's declared default unless the call site promotes or demotes it,
///     and a call site that restates the default is refused in debug builds.
/// </summary>
public sealed class XmlDiagnosticsHandlerLevelTest
{
    private static readonly XmlTagDefinition Tag = XmlHandlerTestFixtures.MakeTag("X", XmlValueType.Float);

    [Fact]
    public void AResultWithoutALevel_IsReportedAtItsDefaultIdsLevel()
    {
        var handler = new Returning(DiagnosticIds.UnresolvedReference, new XmlDiagnosticResult("m"));

        var result = Assert.Single(Run(handler));

        Assert.Equal(DiagnosticIds.UnresolvedReference, result.Id);
        Assert.Equal(DiagnosticIds.UnresolvedReference.DefaultLevel, result.Severity);
    }

    [Fact]
    public void ALevelSetAtTheCallSite_WinsOverTheIdsDefault()
    {
        var handler = new Returning(DiagnosticIds.UnresolvedReference,
            new XmlDiagnosticResult("m", Level: DiagnosticLevel.Hint));

        Assert.Equal(DiagnosticLevel.Hint, Assert.Single(Run(handler)).Severity);
    }

    // The check exists so a written level always means a promotion or demotion: one equal to the
    // default would silently stop following the id when the default changes.
    [Fact]
    public void ALevelEqualToTheNamedIdsDefault_IsRefused()
    {
#if !DEBUG
        Assert.Skip("The check is [Conditional(\"DEBUG\")]: a Release build carries none.");
#endif
        var id = DiagnosticIds.UnresolvedReference;
        var handler = new Returning(id, new XmlDiagnosticResult("m", Id: id, Level: id.DefaultLevel));

        var thrown = Assert.Throws<InvalidOperationException>(() => Run(handler));
        Assert.Contains(id.ToString(), thrown.Message);
    }

    [Fact]
    public void AResultWithNeitherIdNorLevel_SaysSoWhenItsLevelIsRead()
    {
        var result = new XmlDiagnosticResult("m");

        Assert.Throws<InvalidOperationException>(() => result.Severity);
    }

    private static List<XmlDiagnosticResult> Run(IXmlDiagnosticsHandler handler)
    {
        return handler.Handle(XmlHandlerTestFixtures.MakeFact(Tag, "1"), XmlHandlerTestFixtures.EmptyCtx).ToList();
    }

    private sealed class Returning(DiagnosticId defaultId, XmlDiagnosticResult result)
        : XmlDiagnosticsHandler<XmlTagValueFact>
    {
        public override DiagnosticId? DefaultId => defaultId;

        protected override IEnumerable<XmlDiagnosticResult> Handle(XmlTagValueFact fact, DiagnosticsContext ctx)
        {
            return [result];
        }
    }
}